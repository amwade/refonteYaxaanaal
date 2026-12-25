// Contrôle d'accès : terminaux biométriques (Hikvision, Dahua, ZKTeco), base des utilisateurs, journal des passages.
// - La base (fiches + photos de visage + modèles d'empreinte, chiffrés) est la référence : la passerelle envoie à chaque
//   terminal les personnes autorisées sur sa porte, et les retire dès qu'elles ne le sont plus (suspension, fin de validité).
// - Toute modification passe par le back-office (compte et mot de passe, voir lib/auth.js) : server.js vérifie la session
//   avant d'appeler les méthodes de gestion ; « by » désigne alors l'auteur (« Nom · poste … ») pour le journal.
// - Vue publique (front, sans connexion) : aucun nom, matricule, service ni badge.
'use strict';
const { viaFetch, boxName } = require('../../../core/via');
const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { AccessVault, FINGERS, sha } = require('../repository/vault');
const { HikAccess } = require('../adapter/hikvision');
const { DahuaAccess } = require('../adapter/dahua');
const { ZkHub, ZkAccess } = require('../adapter/zkteco');
const { parseAddress, parseChallenge } = require('../../video/adapter/camera');
const { buildWorkbook } = require('../../../core/xlsx');

const BRANDS = { hikvision: 'Hikvision', dahua: 'Dahua', zkteco: 'ZKTeco' };
const DRIVERS = { hikvision: HikAccess, dahua: DahuaAccess };
const METHOD = { face: 'Visage', finger: 'Empreinte', card: 'Badge', pin: 'Code', multi: 'Vérification combinée', palm: 'Paume',
  remote: 'À distance', button: 'Bouton de sortie' };
const POLL_MS = 3000, RESYNC_MS = 60000, IMPORT_MS = 10 * 60000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const httpError = (status, message) => Object.assign(new Error(message), { status });
const hm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const plural = (n, s, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function slug(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'terminal'; }
const isJpeg = (b) => b && b.length > 200 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

class AccessManager {
  // onEvent(terminal, événement) : passages et événements de porte (scénarios : porte forcée, dernier passage)
  constructor({ config, save, logEvent, dataDir, isTaken, port, onEvent = null, onRemoveUser = null }) {
    Object.assign(this, { config, save, logEvent, isTaken, port, onAccessEvent: onEvent, onRemoveUser });
    config.accessTerminals = config.accessTerminals || [];
    this.dir = path.join(dataDir, 'acces');
    this.vault = new AccessVault(this.dir);
    this.syncFile = path.join(this.dir, 'synchro.json');
    try { this.sync = JSON.parse(depot.lire(this.syncFile, 'utf8')); } catch { this.sync = {}; }
    this.journalFile = path.join(this.dir, 'journal.jsonl');
    try { this.journal = depot.lireLignes(this.journalFile).slice(-3000); } catch { this.journal = []; }
    this.terminals = new Map();
    this.importing = new Map(); // terminal ZKTeco → fin de la fenêtre d'import
    this.startedAt = Date.now();
    this.zk = new ZkHub({
      isKnown: (sn) => this.config.accessTerminals.find((c) => c.brand === 'zkteco' && c.serial === sn) || null,
      onEvent: (cfg, ev) => { const t = this.terminals.get(cfg.id); if (t && ev.ts >= (cfg.addedAt || 0) - 60000) this.addEvent(t, ev); },
      onData: (cfg, item) => this.onZkData(cfg, item),
      onSeen: (cfg) => { const t = this.terminals.get(cfg.id); if (t) this.markOnline(t); }
    });
    for (const cfg of config.accessTerminals) this.register(cfg);
    this.purgeJournal();
    setInterval(() => this.tick(), POLL_MS);
    setInterval(() => this.purgeJournal(), 6 * 3600000);
  }

  // ---------- Terminaux ----------
  register(cfg) {
    const driver = cfg.brand === 'zkteco' ? new ZkAccess(cfg, this.zk) : new DRIVERS[cfg.brand](cfg);
    this.terminals.set(cfg.id, { cfg, driver, online: null, lastError: '', lastSeen: null, fails: 0, busy: false, dirty: true,
      lastSync: 0, nextTry: 0, userErr: new Map(), retryAt: new Map(), lastRemote: 0, authLogged: false });
  }
  has(id) { return this.terminals.has(id); }
  term(id) {
    const t = this.terminals.get(id);
    if (!t) throw httpError(404, 'Terminal inconnu');
    return t;
  }
  markDirty() { for (const t of this.terminals.values()) t.dirty = true; }
  saveSync() { try { depot.ecrire(this.syncFile, JSON.stringify(this.sync), { mode: 0o600 }); } catch { /* disque plein */ } }

  markOnline(t) {
    if (t.online === false) this.logEvent(t.cfg.id, 'online', `Terminal ${t.cfg.name} de nouveau joignable`);
    t.online = true; t.fails = 0; t.lastSeen = Date.now(); t.lastError = ''; t.authLogged = false;
  }
  markFailure(t, e) {
    t.fails++;
    t.lastError = e.message;
    t.nextTry = Date.now() + (t.online === false ? 30000 : 0);
    if (e.auth) {
      if (!t.authLogged) this.logEvent(t.cfg.id, 'error', `Terminal ${t.cfg.name} : mot de passe refusé`, e.message);
      t.authLogged = true;
      return;
    }
    if (t.fails >= 2 && t.online !== false) {
      t.online = false;
      t.nextTry = Date.now() + 30000;
      this.logEvent(t.cfg.id, 'offline', `Terminal ${t.cfg.name} injoignable`, e.message);
    }
  }

  async tick() {
    const now = Date.now();
    for (const t of this.terminals.values()) {
      if (t.busy) continue;
      if (t.cfg.brand === 'zkteco') {
        const on = this.zk.isOnline(t.cfg.serial);
        if (!on && t.online !== false && (t.online === true || now - Math.max(this.startedAt, t.cfg.addedAt || 0) > 60000)) {
          t.online = false;
          t.lastError = "le terminal n'appelle plus la passerelle (réseau, alimentation ou réglage ADMS)";
          this.logEvent(t.cfg.id, 'offline', `Terminal ${t.cfg.name} injoignable`, t.lastError);
        }
        if (on && (t.dirty || now - t.lastSync > RESYNC_MS)) this.reconcile(t);
        continue;
      }
      if (t.driver.paused || now < t.nextTry) continue;
      t.busy = true;
      try {
        if (t.online === false) await t.driver.ping();
        const evs = await t.driver.pollEvents();
        this.markOnline(t);
        for (const ev of evs) this.addEvent(t, ev);
        if (t.dirty || now - t.lastSync > RESYNC_MS) await this.reconcileNow(t);
      } catch (e) {
        this.markFailure(t, e);
      } finally { t.busy = false; }
    }
  }

  // ---------- Synchronisation base → terminaux ----------
  allowed(u, terminalId) {
    const d = today();
    return u.status === 'active' && (u.doors === 'all' || (u.doors || []).includes(terminalId)) &&
      (!u.validFrom || u.validFrom <= d) && (!u.validTo || u.validTo >= d);
  }
  signature(u, t) {
    const caps = t.cfg.capabilities || {};
    // 2 : envois vérifiés dans le terminal (tout est renvoyé une fois après la mise à jour)
    return crypto.createHash('sha1').update(JSON.stringify([2, u.name, u.card || '', u.pin || '', u.validFrom, u.validTo,
      caps.face ? u.face?.hash || '' : '', (u.fingers || []).filter((f) => f.brand === t.cfg.brand).map((f) => `${f.finger}:${f.hash}`)]))
      .digest('hex').slice(0, 16);
  }
  payload(u, t) {
    const caps = t.cfg.capabilities || {};
    return { id: u.id, name: u.name, card: u.card || '', pin: this.vault.pin(u), validFrom: u.validFrom || null, validTo: u.validTo || null,
      face: caps.face ? this.vault.face(u) : null, capabilities: caps, dropFace: Boolean(u.faceRemoved), dropFingers: Boolean(u.fingerRemoved),
      fingers: (u.fingers || []).filter((f) => f.brand === t.cfg.brand).map((f) => ({ finger: f.finger, data: this.vault.finger(u, f.finger, f.brand) })).filter((f) => f.data) };
  }

  async reconcile(t) {
    if (t.busy) return;
    t.busy = true;
    try { await this.reconcileNow(t); } catch (e) { t.lastError = e.message; } finally { t.busy = false; }
  }
  async reconcileNow(t) {
    const st = this.sync[t.cfg.id] || (this.sync[t.cfg.id] = {});
    const now = Date.now(), jobs = [];
    const want = new Map(this.vault.users.filter((u) => this.allowed(u, t.cfg.id)).map((u) => [u.id, u]));
    for (const [id, u] of want) {
      const sig = this.signature(u, t);
      if (st[id] === sig || now < (t.retryAt.get(id) || 0)) continue;
      jobs.push([id, async () => { await t.driver.upsertUser(this.payload(u, t)); st[id] = sig; }]);
    }
    for (const id of Object.keys(st)) {
      if (!want.has(id) && now >= (t.retryAt.get(id) || 0)) jobs.push([id, async () => { await t.driver.deleteUser(id); delete st[id]; }]);
    }
    let fatal = null;
    const run = async ([id, fn]) => {
      if (fatal) return;
      try { await fn(); t.userErr.delete(id); t.retryAt.delete(id); }
      catch (e) {
        if ((e.network && t.cfg.brand !== 'zkteco') || e.auth) { fatal = e; return; }
        t.userErr.set(id, e.message);
        t.retryAt.set(id, Date.now() + 120000);
      }
    };
    if (t.cfg.brand === 'zkteco') await Promise.all(jobs.map(run)); // le terminal reçoit tout d'un coup à son prochain appel
    else for (const j of jobs) await run(j);
    if (jobs.length) this.saveSync();
    if (fatal) throw fatal;
    t.dirty = false;
    t.lastSync = Date.now();
  }

  // ---------- Journal des passages ----------
  addEvent(t, ev) {
    if (ev.kind === 'remote' && Date.now() - t.lastRemote < 30000) return; // déjà journalisée par la plateforme
    const u = ev.userId ? this.vault.get(ev.userId) : null;
    const e = { ts: ev.ts, terminal: t.cfg.id, terminalName: t.cfg.name, door: ev.door || 1, userId: ev.userId || null,
      name: u?.name || ev.deviceName || ev.name || '', department: u?.department || '', method: ev.method || null,
      granted: ev.granted ?? null, kind: ev.kind, code: ev.code || null, reason: ev.reason || '', text: ev.text || '', card: ev.card || '', by: ev.by || '' };
    this.journal.push(e);
    if (this.journal.length > 3000) this.journal = this.journal.slice(-3000);
    try { depot.ajouter(this.journalFile, JSON.stringify(e) + '\n', { mode: 0o600 }); } catch { /* disque plein */ }
    if (e.kind === 'door' && (e.code === 'forced' || e.code === 'held')) {
      this.logEvent(t.cfg.id, e.code === 'forced' ? 'alarm' : 'warn', `${e.text} : ${t.cfg.name}`, `porte ${e.door}`);
    }
    try { this.onAccessEvent?.({ id: t.cfg.id, name: t.cfg.name }, e); } catch { /* un scénario ne bloque jamais le journal */ }
  }
  purgeJournal() {
    const keep = Date.now() - (this.config.accessLogDays || 90) * 86400000;
    try {
      const lines = depot.lire(this.journalFile, 'utf8').split('\n').filter(Boolean);
      const kept = lines.filter((l) => { try { return JSON.parse(l).ts >= keep; } catch { return false; } });
      if (kept.length !== lines.length) depot.ecrire(this.journalFile, kept.map((l) => l + '\n').join(''), { mode: 0o600 });
    } catch { /* pas encore de journal */ }
    this.journal = this.journal.filter((e) => e.ts >= keep);
  }
  events({ limit = 100, terminal, user, refused, names = true } = {}) {
    let list = this.journal;
    if (terminal) list = list.filter((e) => e.terminal === terminal);
    if (user && names) list = list.filter((e) => e.userId === user);
    if (refused) list = list.filter((e) => e.granted === false || e.kind === 'door');
    return list.slice(-Math.min(Number(limit) || 100, 500)).reverse()
      .map((e) => ({ ...(names ? e : this.frontEvent(e)), methodLabel: METHOD[e.method] || '' }));
  }

  // ---------- Ajout et retrait de terminaux ----------
  // Marque devinée sans mot de passe (aucun essai perdu) : ISAPI → Hikvision, CGI magicBox → Dahua
  async sniff(host, port, via = '') {
    const base = `http://${host}${port && port !== 80 ? `:${port}` : ''}`;
    const probe = async (p) => {
      try {
        const r = await viaFetch(via, base + p, { signal: AbortSignal.timeout(5000) });
        await r.arrayBuffer();
        return { status: r.status, realm: parseChallenge(r.headers.get('www-authenticate'))?.realm || '' };
      } catch (e) { return { error: e }; }
    };
    const [hik, dah] = await Promise.all([probe('/ISAPI/System/deviceInfo'), probe('/cgi-bin/magicBox.cgi?action=getSystemInfo')]);
    if (hik.error && dah.error) {
      const { netReason } = require('../../video/adapter/camera');
      throw Object.assign(httpError(502, `${host} : ${netReason(hik.error)}`), { network: true });
    }
    const hikOk = [200, 401].includes(hik.status), dahOk = [200, 401].includes(dah.status);
    if (hikOk && dahOk) return /login to/i.test(dah.realm) ? ['dahua', 'hikvision'] : ['hikvision', 'dahua'];
    return [hikOk && 'hikvision', dahOk && 'dahua'].filter(Boolean);
  }

  // b.via : boîtier de site, déjà vérifié par la route
  async addTerminal(b, from) {
    const via = String(b.via || '');
    const brand = String(b.brand || 'auto');
    const location = String(b.location || '').trim().slice(0, 60);
    let cfg;
    if (brand === 'zkteco' && via) throw httpError(400, 'Ce type de terminal appelle lui-même la passerelle : il ne passe pas par un boîtier de site');
    if (brand === 'zkteco') {
      const sn = String(b.serial || '').trim();
      if (this.config.accessTerminals.some((c) => c.serial === sn && c.brand === 'zkteco')) throw httpError(409, 'Ce terminal est déjà enregistré');
      const det = this.zk.detected.get(sn);
      if (!det) throw httpError(400, `Aucun terminal de numéro de série « ${sn || '?'} » n'appelle la passerelle. Réglez d'abord son serveur ADMS (adresse de la passerelle, port ${this.port}), puis attendez qu'il apparaisse dans « Terminaux détectés ».`);
      cfg = { brand: 'zkteco', host: det.ip, port: null, ...ZkAccess.info(det) };
      Object.assign(this.zk.state(sn), { lastSeen: det.lastSeen, ip: det.ip }); // il vient d'appeler : en ligne dès l'ajout
    } else {
      const addr = parseAddress(b.host);
      if (!addr) throw httpError(400, 'Adresse IP du terminal requise (ex. 10.10.130.40)');
      if (addr.scheme === 'https') throw httpError(400, 'HTTPS non pris en charge : indiquez l’adresse HTTP du terminal (port 80 par défaut)');
      const dup = this.config.accessTerminals.find((c) => c.host === addr.host && (c.port || null) === (addr.port || null) && (c.via || '') === via);
      if (dup) throw httpError(409, `Ce terminal est déjà enregistré : ${dup.name}`);
      const username = String(b.username || '').trim() || 'admin', password = String(b.password ?? '');
      if (!password) throw httpError(400, 'Mot de passe du terminal requis');
      const order = brand === 'auto' ? await this.sniff(addr.host, addr.port, via) : DRIVERS[brand] ? [brand] : [];
      if (!order.length) throw httpError(400, `${addr.host} : terminal non reconnu. S'il appelle lui-même la passerelle, choisissez le raccordement « Le terminal appelle la passerelle ».`);
      let info = null, found = null;
      for (const br of order) {
        try { info = await DRIVERS[br].probe({ host: addr.host, port: addr.port, username, password, via }); found = br; break; }
        catch (e) {
          if (e.notThisBrand) continue;
          if (e.network) throw httpError(502, `${addr.host} : ${e.message}`);
          throw httpError(400, e.message);
        }
      }
      if (!found) throw httpError(400, `${addr.host} : terminal non reconnu`);
      cfg = { brand: found, host: addr.host, port: addr.port, ...(via ? { via } : {}), username, password, ...info };
    }
    let name = String(b.name || '').trim().slice(0, 60);
    if (!name) { name = 'Terminal'; for (let n = 2; this.terminals.has(slug(name)) || this.isTaken(slug(name)); n++) name = `Terminal ${n}`; }
    let id = slug(name);
    for (let n = 2; this.terminals.has(id) || this.isTaken(id); n++) id = `${slug(name)}-${n}`;
    cfg = { id, name, location, ...cfg, addedAt: Date.now() };
    this.config.accessTerminals.push(cfg);
    this.save();
    this.register(cfg);
    const t = this.terminals.get(id);
    if (cfg.brand !== 'zkteco' || this.zk.isOnline(cfg.serial)) this.markOnline(t);
    this.logEvent(id, 'added', `Terminal ${name} ajouté au contrôle d'accès`,
      `${cfg.host || cfg.serial}`, from);
    return this.publicTerminal(t);
  }

  removeTerminal(id, from) {
    const t = this.term(id);
    this.terminals.delete(id);
    this.config.accessTerminals = this.config.accessTerminals.filter((c) => c.id !== id);
    if (t.cfg.brand === 'zkteco') this.zk.forget(t.cfg.serial);
    delete this.sync[id];
    this.saveSync();
    for (const u of this.vault.users) if (Array.isArray(u.doors)) u.doors = u.doors.filter((d) => d !== id);
    this.vault.save();
    this.save();
    this.logEvent(id, 'removed', `Terminal ${t.cfg.name} retiré du contrôle d'accès`, '', from);
  }

  // Terminal ZKTeco qui appelle depuis une nouvelle adresse (DHCP) : l'administrateur confirme
  adoptAddress(id, from) {
    const t = this.term(id);
    const det = this.zk.detected.get(t.cfg.serial);
    if (!det?.conflict) throw httpError(400, 'Aucune nouvelle adresse à confirmer pour ce terminal');
    const old = t.cfg.host;
    t.cfg.host = det.ip;
    this.save();
    this.zk.detected.delete(t.cfg.serial);
    this.logEvent(id, 'settings', `Terminal ${t.cfg.name} : nouvelle adresse confirmée`, `${old} → ${det.ip}`, from);
  }

  // Même terminal Hikvision ou Dahua retrouvé à une autre adresse par la recherche (identité vérifiée par server.js) :
  // seule l'adresse change ; file d'envoi, curseur des passages et pause après un refus de mot de passe restent en place.
  moveAddress(id, { host, port = null }, from) {
    const t = this.term(id), at = (c) => (c.port && c.port !== 80 ? `${c.host}:${c.port}` : c.host), old = at(t.cfg);
    if (t.cfg.brand === 'zkteco') throw httpError(400, "Ce terminal appelle la passerelle : sa nouvelle adresse se confirme dans la liste des terminaux.");
    t.cfg.host = host; t.cfg.port = port || null;
    t.driver.http.setAddress(host, port);
    t.fails = 0; t.nextTry = 0; t.retryAt.clear();
    this.save();
    this.logEvent(id, 'admin', `Terminal ${t.cfg.name} : nouvelle adresse`, `${old} → ${at(t.cfg)}`, from);
    return this.publicTerminal(t);
  }

  async openDoor(id, door, from) {
    const t = this.term(id);
    try { await t.driver.openDoor(door || 1); }
    catch (e) { throw httpError(e.network ? 502 : e.status === 423 ? 423 : 409, `Porte non ouverte : ${e.message}`); }
    t.lastRemote = 0;
    this.addEvent(t, { ts: Date.now(), door: door || 1, kind: 'remote', method: 'remote', granted: true, name: 'Espace client', by: from });
    t.lastRemote = Date.now(); // le terminal va aussi journaliser cette ouverture : pas de doublon
    this.logEvent(id, 'remote', `Porte ${t.cfg.name} ouverte à distance`, 'depuis l’espace client', from);
  }

  // Porte maintenue ouverte (relais de gâche forcé) ou retour au fonctionnement normal ; noté dans config (holdOpen : porte → depuis)
  async holdDoor(id, door, on, from) {
    const t = this.term(id);
    if (typeof on !== 'boolean') throw httpError(400, 'État demandé manquant (on : true ou false)');
    if (typeof t.driver.holdDoor !== 'function') throw httpError(409, 'Ce terminal ne permet pas de maintenir la porte ouverte');
    const d = Math.min(Math.max(1, Number(door) || 1), t.cfg.doors || 1);
    try { await t.driver.holdDoor(d, on); }
    catch (e) { throw httpError(e.network ? 502 : e.status === 423 ? 423 : 409, `${on ? 'Porte non maintenue ouverte' : 'Porte non remise en fonctionnement normal'} : ${e.message}`); }
    const h = { ...(t.cfg.holdOpen || {}) };
    if (on) h[d] = h[d] || Date.now(); else delete h[d];
    if (Object.keys(h).length) t.cfg.holdOpen = h; else delete t.cfg.holdOpen;
    this.save();
    const door1 = (t.cfg.doors || 1) > 1 ? ` (porte ${d})` : '';
    this.logEvent(id, 'hold', on ? `Porte ${t.cfg.name}${door1} maintenue ouverte` : `Porte ${t.cfg.name}${door1} : retour au fonctionnement normal`, 'depuis l’espace client', from);
  }

  // ---------- Utilisateurs ----------
  nextId() { return String(Math.max(0, ...this.vault.users.map((u) => Number(u.id) || 0)) + 1); }
  state(u) {
    const d = today();
    if (u.status !== 'active') return 'suspendu';
    if (u.validTo && u.validTo < d) return 'expiré';
    if (u.validFrom && u.validFrom > d) return 'à venir';
    return 'actif';
  }
  clean(b, u) {
    const name = String(b.name ?? u?.name ?? '').trim().replace(/\s+/g, ' ');
    if (!name) throw httpError(400, 'Nom requis');
    if (name.length > 32) throw httpError(400, 'Nom trop long (32 caractères au plus, limite des terminaux)');
    const card = String(b.card ?? u?.card ?? '').trim();
    if (card && !/^\d{1,20}$/.test(card)) throw httpError(400, 'Numéro de badge : chiffres uniquement (tel qu’imprimé sur le badge ou lu par le terminal)');
    const other = card && this.vault.users.find((x) => x.card === card && x.id !== u?.id);
    if (other) throw httpError(409, `Ce badge est déjà attribué à ${other.name}`);
    const validFrom = String(b.validFrom ?? u?.validFrom ?? '') || null, validTo = String(b.validTo ?? u?.validTo ?? '') || null;
    if ((validFrom && !DATE_RE.test(validFrom)) || (validTo && !DATE_RE.test(validTo))) throw httpError(400, 'Dates de validité invalides');
    if (validFrom && validTo && validFrom > validTo) throw httpError(400, 'La fin de validité précède son début');
    let doors = b.doors ?? u?.doors ?? 'all';
    if (doors !== 'all') {
      if (!Array.isArray(doors)) throw httpError(400, 'Portes autorisées invalides');
      doors = [...new Set(doors.map(String))].filter((d) => this.terminals.has(d));
    }
    const status = String(b.status ?? u?.status ?? 'active');
    if (!['active', 'suspended'].includes(status)) throw httpError(400, 'État invalide');
    if (b.pin !== undefined && b.pin !== '' && b.pin !== null && !/^\d{4,8}$/.test(String(b.pin))) throw httpError(400, 'Le code personnel doit comporter 4 à 8 chiffres');
    return { name, department: String(b.department ?? u?.department ?? '').trim().slice(0, 40), card, validFrom, validTo, doors, status };
  }
  photo(b64) {
    const buf = Buffer.from(String(b64 || '').replace(/^data:image\/jpeg;base64,/, ''), 'base64');
    if (!isJpeg(buf)) throw httpError(400, 'Photo invalide : image JPEG attendue');
    if (buf.length > 200 * 1024) throw httpError(400, 'Photo trop lourde : 200 ko au plus (les terminaux refusent au-delà)');
    return buf;
  }

  createUser(b, from) {
    const id = String(b.id || '').trim() || this.nextId();
    if (!/^\d{1,9}$/.test(id)) throw httpError(400, 'Matricule : 1 à 9 chiffres (format accepté par toutes les marques de terminaux)');
    if (this.vault.get(id)) throw httpError(409, `Matricule ${id} déjà attribué à ${this.vault.get(id).name}`);
    const face = b.photo ? this.photo(b.photo) : null;
    const u = { id, ...this.clean(b), pin: null, face: null, fingers: [], createdAt: Date.now(), updatedAt: Date.now(), source: 'plateforme' };
    this.vault.setPin(u, b.pin || null);
    this.vault.add(u);
    if (face) this.vault.setFace(u, face, 'photo importée');
    this.markDirty();
    this.logEvent('acces', 'user', `Utilisateur ajouté : ${u.name}`, `matricule ${id}`, from);
    return this.publicUser(u);
  }
  getUser(id) {
    const u = this.vault.get(id);
    if (!u) throw httpError(404, 'Utilisateur inconnu');
    return u;
  }
  updateUser(id, b, from) {
    const u = this.getUser(id);
    const before = u.status;
    Object.assign(u, this.clean(b, u), { updatedAt: Date.now() });
    if (b.pin !== undefined) this.vault.setPin(u, b.pin || null);
    this.vault.save();
    this.markDirty();
    if (before !== u.status) this.logEvent('acces', 'user', `${u.name} : accès ${u.status === 'active' ? 'réactivé' : 'suspendu'}`, `matricule ${id}`, from);
    return this.publicUser(u);
  }
  removeUser(id, from) {
    const u = this.getUser(id);
    this.vault.remove(id);
    this.onRemoveUser?.(id);
    this.markDirty();
    this.logEvent('acces', 'user', `Utilisateur supprimé : ${u.name}`, `matricule ${id} · données biométriques effacées`, from);
  }
  setFace(id, b64) {
    const u = this.getUser(id);
    this.vault.setFace(u, this.photo(b64), 'photo importée');
    u.updatedAt = Date.now(); this.vault.save();
    this.markDirty();
    return this.publicUser(u);
  }
  faceOf(id) { const u = this.getUser(id); return this.vault.face(u); }
  clearFace(id) {
    const u = this.getUser(id);
    this.vault.clearFace(u);
    u.faceRemoved = true; this.vault.save();
    this.markDirty();
    return this.publicUser(u);
  }
  clearFinger(id, finger) {
    const u = this.getUser(id);
    this.vault.clearFinger(u, Number(finger));
    u.fingerRemoved = true; this.vault.save();
    this.markDirty();
    return this.publicUser(u);
  }

  // Avant un enrôlement sur un terminal ZKTeco, la personne doit y être présente
  async ensureOnTerminal(u, t) {
    if (!this.allowed(u, t.cfg.id)) throw httpError(409, `${u.name} n'a pas accès à ${t.cfg.name} : ajoutez cette porte à ses droits (et vérifiez sa validité), puis recommencez`);
    if ((this.sync[t.cfg.id] || {})[u.id] !== this.signature(u, t)) {
      await t.driver.upsertUser(this.payload(u, t));
      (this.sync[t.cfg.id] = this.sync[t.cfg.id] || {})[u.id] = this.signature(u, t);
      this.saveSync();
    }
  }
  async captureFace(id, terminalId) {
    const u = this.getUser(id), t = this.term(terminalId);
    if (!t.cfg.capabilities?.captureFace) throw httpError(400, `${t.cfg.name} ne permet pas la capture du visage depuis la plateforme : importez une photo`);
    try {
      if (t.cfg.brand === 'zkteco') {
        await this.ensureOnTerminal(u, t);
        await t.driver.captureFace(u.id);
        return { pending: true, message: `${t.cfg.name} attend ${u.name} : la personne se place face au terminal. La photo arrivera ensuite ici.` };
      }
      const jpeg = await t.driver.captureFace();
      if (!isJpeg(jpeg)) throw new Error('image reçue illisible');
      this.vault.setFace(u, jpeg, `capturée sur ${t.cfg.name}`);
      this.markDirty();
      return { user: this.publicUser(u) };
    } catch (e) { throw e.status ? e : httpError(e.network ? 502 : 409, `Capture impossible : ${e.message}`); }
  }
  async enrollFinger(id, terminalId, finger) {
    const u = this.getUser(id), t = this.term(terminalId);
    finger = Number(finger);
    if (!(finger >= 0 && finger <= 9)) throw httpError(400, 'Doigt invalide');
    if (!t.cfg.capabilities?.captureFinger) throw httpError(400, `${t.cfg.name} : enregistrez les empreintes directement sur le terminal`);
    try {
      if (t.cfg.brand === 'zkteco') {
        await this.ensureOnTerminal(u, t);
        await t.driver.captureFinger(finger, u.id);
        return { pending: true, message: `${t.cfg.name} attend l'empreinte (${FINGERS[finger].toLowerCase()}) : la personne pose le doigt trois fois sur le capteur.` };
      }
      const { data } = await t.driver.captureFinger(finger);
      this.vault.setFinger(u, finger, t.cfg.brand, data, `enregistrée sur ${t.cfg.name}`);
      this.markDirty();
      return { user: this.publicUser(u) };
    } catch (e) { throw e.status ? e : httpError(e.network ? 502 : 409, `Empreinte non enregistrée : ${e.message}`); }
  }

  // Données envoyées par un terminal ZKTeco : import, enrôlement fait sur le terminal, réponse à ENROLL_FP / ENROLL_BIO
  onZkData(cfg, item) {
    const t = this.terminals.get(cfg.id);
    if (!t) return;
    const importing = (this.importing.get(cfg.id) || 0) > Date.now();
    let u = this.vault.get(item.id);
    if (item.type === 'user') {
      if (!u && importing && /^\d{1,9}$/.test(item.id)) {
        const card = item.card && !this.vault.users.some((x) => x.card === item.card) ? item.card : '';
        u = { id: item.id, name: (item.name || `Personne ${item.id}`).slice(0, 32), department: '', card, validFrom: null, validTo: null,
          doors: [cfg.id], status: 'active', pin: null, face: null, fingers: [], createdAt: Date.now(), updatedAt: Date.now(), source: `importé de ${cfg.name}` };
        if (/^\d{4,8}$/.test(item.pin || '')) this.vault.setPin(u, item.pin);
        this.vault.add(u);
        (this.sync[cfg.id] = this.sync[cfg.id] || {})[u.id] = this.signature(u, t);
        this.saveSync();
      }
      return;
    }
    if (!u) return; // modèle d'une personne inconnue de la plateforme : ignoré
    const inSync = (this.sync[cfg.id] || {})[u.id] === this.signature(u, t);
    if (item.type === 'finger') {
      if (item.data.length < 64) return;
      const known = (u.fingers || []).find((f) => f.finger === item.finger && f.brand === 'zkteco');
      if (known && known.hash === sha(item.data)) return;
      this.vault.setFinger(u, item.finger, 'zkteco', item.data, `enregistrée sur ${cfg.name}`);
    } else if (item.type === 'face' || (item.type === 'photo' && !u.face)) {
      if (!isJpeg(item.data) || item.data.length > 200 * 1024 || u.face?.hash === sha(item.data)) return;
      this.vault.setFace(u, item.data, `capturée sur ${cfg.name}`);
    } else return;
    if (inSync) { this.sync[cfg.id][u.id] = this.signature(u, t); this.saveSync(); } // le terminal source l'a déjà
    this.markDirty();
  }

  // Import des personnes déjà enregistrées dans un terminal (sans écraser les fiches existantes)
  async importUsers(id, from) {
    const t = this.term(id);
    if (t.cfg.brand === 'zkteco') {
      this.importing.set(id, Date.now() + IMPORT_MS);
      try { await t.driver.requestImport(); }
      catch (e) { throw httpError(502, `Import impossible : ${e.message}`); }
      this.logEvent(id, 'import', `Import des utilisateurs de ${t.cfg.name} demandé`, '', from);
      return { pending: true, message: `${t.cfg.name} envoie ses utilisateurs : ils apparaissent dans la liste au fil de l'eau (environ une minute).` };
    }
    if (t.busy) throw httpError(409, 'Terminal occupé : recommencez dans quelques secondes');
    t.busy = true;
    try {
      const list = await t.driver.listUsers();
      const st = this.sync[id] || (this.sync[id] = {});
      let added = 0, completed = 0, skipped = 0;
      for (const x of list) {
        if (!/^\d{1,9}$/.test(x.id)) { skipped++; continue; }
        const data = await t.driver.fetchUserData(x).catch(() => ({ card: '', face: null, fingers: [] }));
        let u = this.vault.get(x.id);
        const fresh = !u;
        if (fresh) {
          const vf = x.validFrom && x.validFrom > '2000-01-01' && x.validFrom < '2037-01-01' ? x.validFrom : null;
          const vt = x.validTo && x.validTo < '2037-01-01' ? x.validTo : null;
          const card = data.card && !this.vault.users.some((y) => y.card === data.card) ? data.card : '';
          u = { id: x.id, name: (x.name || `Personne ${x.id}`).slice(0, 32), department: '', card, validFrom: vf, validTo: vt, doors: [id],
            status: 'active', pin: null, face: null, fingers: [], createdAt: Date.now(), updatedAt: Date.now(), source: `importé de ${t.cfg.name}` };
          this.vault.add(u);
          added++;
        } else {
          if (u.doors !== 'all' && !u.doors.includes(id)) u.doors.push(id);
          completed++;
        }
        if (data.face && isJpeg(data.face) && !u.face) this.vault.setFace(u, data.face, `importée de ${t.cfg.name}`);
        for (const f of data.fingers) {
          if (!(u.fingers || []).some((g) => g.finger === f.finger && g.brand === t.cfg.brand)) this.vault.setFinger(u, f.finger, t.cfg.brand, f.data, `importée de ${t.cfg.name}`);
        }
        if (fresh) st[u.id] = this.signature(u, t); // déjà à jour dans ce terminal
      }
      this.vault.save();
      this.saveSync();
      this.markDirty();
      this.logEvent(id, 'import', `Import depuis ${t.cfg.name} : ${plural(added, 'personne ajoutée', 'personnes ajoutées')}`,
        `${plural(completed, 'fiche existante complétée', 'fiches existantes complétées')}${skipped ? ` · ${skipped} ignorée(s) (matricule non numérique)` : ''}`, from);
      return { added, completed, skipped, total: list.length };
    } catch (e) {
      throw e.status ? e : httpError(e.network ? 502 : 409, `Import impossible : ${e.message}`);
    } finally { t.busy = false; }
  }

  // ---------- Vues publiques (jamais de mot de passe, de code ni de donnée biométrique) ----------
  publicTerminal(t) {
    const c = t.cfg, st = this.sync[c.id] || {};
    let pending = 0, onTerminal = 0;
    for (const u of this.vault.users) {
      const ok = this.allowed(u, c.id);
      if (ok && st[u.id] === this.signature(u, t)) onTerminal++;
      else if (ok || st[u.id]) pending++;
    }
    return {
      id: c.id, name: c.name, location: c.location || '', site: c.site || 'principal', brand: c.brand, brandLabel: BRANDS[c.brand], model: c.model || '', serial: c.serial || '',
      firmware: c.firmware || '', host: c.host || '', port: c.port || null, doors: c.doors || 1, capabilities: c.capabilities || {}, addedAt: c.addedAt,
      online: t.online, lastSeen: c.brand === 'zkteco' ? this.zk.lastSeen(c.serial) : t.lastSeen, lastError: t.lastError,
      pausedUntil: t.driver.paused ? t.driver.pausedUntil : null,
      ...(c.via && { via: c.via, boxName: boxName(c.via) }),
      webUrl: c.brand !== 'zkteco' && !c.via ? `http://${c.host}${c.port && c.port !== 80 ? `:${c.port}` : ''}` : null,
      sync: { onTerminal, pending, errorCount: t.userErr.size,
        errors: [...t.userErr].slice(0, 5).map(([id, error]) => ({ id, name: this.vault.get(id)?.name || id, error })) },
      newAddress: c.brand === 'zkteco' && this.zk.detected.get(c.serial)?.conflict ? this.zk.detected.get(c.serial).ip : null,
      lastEvent: this.lastEventOf(c.id), holdOpen: this.holdOf(t), canHold: typeof t.driver.holdDoor === 'function'
    };
  }
  // Portes maintenues ouvertes : [{ door, since }]
  holdOf(t) { return Object.entries(t.cfg.holdOpen || {}).map(([door, since]) => ({ door: Number(door), since })); }
  lastEventOf(id, names = true) {
    for (let i = this.journal.length - 1; i >= 0; i--) {
      const e = this.journal[i];
      if (e.terminal === id) {
        const x = { ts: e.ts, kind: e.kind, granted: e.granted, code: e.code, text: e.text, methodLabel: METHOD[e.method] || '' };
        return names ? { ...x, name: e.name, card: e.card } : x;
      }
    }
    return null;
  }
  // Terminal vu du front : état et dernier passage, sans adresse, synchronisation ni nom
  frontTerminal(t) {
    const c = t.cfg;
    return { id: c.id, name: c.name, location: c.location || '', site: c.site || 'principal', brand: c.brand, brandLabel: BRANDS[c.brand], model: c.model || '',
      doors: c.doors || 1, online: t.online, problem: t.driver.paused ? 'mot de passe refusé' : null, lastEvent: this.lastEventOf(c.id, false),
      holdOpen: this.holdOf(t), canHold: typeof t.driver.holdDoor === 'function' };
  }
  // Passage vu du front : ni nom, ni matricule, ni service, ni badge, ni auteur
  frontEvent(e) {
    const { name, userId, department, card, by, ...x } = e;
    return x;
  }
  publicUser(u) {
    return {
      id: u.id, name: u.name, department: u.department || '', card: u.card || '', hasPin: !!u.pin, validFrom: u.validFrom || null, validTo: u.validTo || null,
      doors: u.doors, status: u.status, state: this.state(u), source: u.source || '', createdAt: u.createdAt, updatedAt: u.updatedAt,
      face: u.face ? { at: u.face.at, source: u.face.source } : null,
      fingers: (u.fingers || []).map((f) => ({ finger: f.finger, label: FINGERS[f.finger], brand: f.brand, brandLabel: BRANDS[f.brand], at: f.at, source: f.source })),
      terminals: [...this.terminals.values()].map((t) => {
        const on = (this.sync[t.cfg.id] || {})[u.id];
        const allowed = this.allowed(u, t.cfg.id);
        const state = !allowed ? (on ? 'removing' : 'none') : on === this.signature(u, t) ? 'ok' : t.userErr.has(u.id) ? 'error' : 'pending';
        return { id: t.cfg.id, state, error: t.userErr.get(u.id) || '' };
      })
    };
  }
  // admin : vue complète du back-office ; sinon vue du front (état des terminaux et chiffres globaux)
  status(admin) {
    const since = new Date(); since.setHours(0, 0, 0, 0);
    const today = this.journal.filter((e) => e.ts >= since.getTime() && e.kind === 'access');
    const counts = { users: this.vault.users.length, active: this.vault.users.filter((u) => this.state(u) === 'actif').length,
      face: this.vault.users.filter((u) => u.face).length, finger: this.vault.users.filter((u) => u.fingers?.length).length,
      today: today.length, refusedToday: today.filter((e) => e.granted === false).length };
    if (!admin) return { terminals: [...this.terminals.values()].map((t) => this.frontTerminal(t)), counts };
    const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
    return {
      terminals: [...this.terminals.values()].map((t) => this.publicTerminal(t)),
      detected: [...this.zk.detected.values()].filter((d) => !d.conflict).map((d) => ({ sn: d.sn, ip: d.ip, lastSeen: d.lastSeen, firmware: String(d.info || '').split(',')[0] || '' })),
      adms: { hosts: ips, port: this.port },
      counts
    };
  }
  users() { return this.vault.users.map((u) => this.publicUser(u)).sort((a, b) => a.name.localeCompare(b.name, 'fr')); }

  // names : faux pour le front (aucun nom de personne dans les textes)
  alerts({ names = true } = {}) {
    const out = [], now = Date.now();
    for (const t of this.terminals.values()) {
      const n = t.cfg.name;
      if (t.online === false) out.push({ level: 'critical', deviceId: t.cfg.id, title: `Terminal ${n} injoignable`, text: t.lastError || 'Pas de réponse du terminal', action: 'access' });
      else if (t.driver.paused) out.push({ level: 'warning', deviceId: t.cfg.id, title: `Terminal ${n} : mot de passe refusé`, text: `${t.lastError} Le mot de passe a peut-être été changé dans le terminal : retirez-le puis ajoutez-le de nouveau.`, action: 'access' });
      if (t.userErr.size) {
        const [id, err] = [...t.userErr][0];
        out.push({ level: 'warning', deviceId: t.cfg.id, title: `${plural(t.userErr.size, 'personne non envoyée', 'personnes non envoyées')} à ${n}`,
          text: names ? `${this.vault.get(id)?.name || id} : ${err}` : 'Détail dans l’espace client (Sécurité → Contrôle d’accès).', action: 'access' });
      }
      const sn = t.cfg.serial, conflict = t.cfg.brand === 'zkteco' && this.zk.detected.get(sn)?.conflict;
      if (conflict) out.push({ level: 'warning', deviceId: t.cfg.id, title: `Terminal ${n} : nouvelle adresse ${this.zk.detected.get(sn).ip}`, text: 'Le terminal appelle depuis une autre adresse IP : confirmez-la dans Contrôle d’accès → Terminaux si c’est bien lui.', action: 'access' });
      const recent = this.journal.filter((e) => e.terminal === t.cfg.id && now - e.ts < 15 * 60000);
      const forced = recent.filter((e) => e.code === 'forced').pop();
      if (forced) out.push({ level: 'critical', deviceId: t.cfg.id, title: `Porte forcée : ${n}`, text: `À ${hm(forced.ts)}. Vérifiez sur place ou sur les caméras.`, action: 'access' });
      for (const { door, since } of this.holdOf(t)) {
        out.push({ level: 'warning', deviceId: t.cfg.id, title: `Porte maintenue ouverte : ${n}${(t.cfg.doors || 1) > 1 ? ` (porte ${door})` : ''}`,
          text: `Depuis ${hm(since)}, à la demande de l’espace client : n'importe qui peut entrer. Remettez-la en fonctionnement normal dès que possible.`, action: 'access' });
      }
      const held = recent.filter((e) => e.code === 'held').pop();
      if (held && !forced) out.push({ level: 'warning', deviceId: t.cfg.id, title: `Porte restée ouverte : ${n}`, text: `À ${hm(held.ts)}.`, action: 'access' });
      const refused = recent.filter((e) => e.granted === false && now - e.ts < 5 * 60000);
      if (refused.length >= 5) {
        const last = refused[refused.length - 1];
        out.push({ level: 'warning', deviceId: t.cfg.id, title: `Accès refusés répétés : ${n}`, text: `${refused.length} refus en 5 min, dernier à ${hm(last.ts)}${last.reason ? ` (${last.reason})` : ''}.`, action: 'access' });
      }
    }
    for (const d of this.zk.detected.values()) {
      if (!d.conflict) out.push({ level: 'info', deviceId: `zk-${d.sn}`, title: `Terminal détecté (${d.sn})`, text: `Il appelle la passerelle depuis ${d.ip} : ajoutez-le dans Contrôle d’accès → Terminaux.`, action: 'access' });
    }
    return out;
  }

  // ---------- Export Excel (journal et liste des personnes, sans donnée biométrique) ----------
  // Lignes du journal depuis `since` (fichier complet, sinon la mémoire)
  rowsSince(since) {
    try {
      return depot.lire(this.journalFile, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } })
        .filter((e) => e && e.ts >= since);
    } catch { return this.journal.filter((e) => e.ts >= since); }
  }
  // lead : feuilles de synthèse placées avant les autres (rapport)
  exportWorkbook(days, lead = []) {
    const since = Date.now() - days * 86400000;
    const fmt = (ts) => new Date(ts).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
    const rows = this.rowsSince(since);
    const result = (e) => (e.kind === 'door' ? e.text : e.kind === 'remote' ? 'Ouverture à distance' : e.granted ? 'Autorisé' : 'Refusé');
    const tname = (id) => this.terminals.get(id)?.cfg.name;
    return buildWorkbook([
      ...lead,
      { name: 'Passages', title: "Yaxaanaal · journal du contrôle d'accès", subtitle: `Du ${fmt(since)} au ${fmt(Date.now())}`,
        columns: [{ header: 'Date', type: 'date', width: 17 }, { header: 'Terminal', width: 20 }, { header: 'Porte', type: 'int', width: 7 },
          { header: 'Personne', width: 24 }, { header: 'Matricule', width: 11 }, { header: 'Service', width: 16 }, { header: 'Mode', width: 18 },
          { header: 'Résultat', width: 26 }, { header: 'Précision', width: 30 }],
        rows: rows.map((e) => [e.ts, e.terminalName, e.door, e.name || (e.kind === 'access' ? 'inconnu' : ''), e.userId || '', e.department || '',
          METHOD[e.method] || '', result(e), [e.reason, e.card && !e.userId ? `badge ${e.card}` : '', e.by ? `par ${e.by}` : ''].filter(Boolean).join(' · ')]) },
      { name: 'Personnes', columns: [{ header: 'Matricule', width: 11 }, { header: 'Nom', width: 26 }, { header: 'Service', width: 18 }, { header: 'Badge', width: 14 },
        { header: 'Code personnel', width: 15 }, { header: 'Visage', width: 8 }, { header: 'Empreintes', type: 'int', width: 11 }, { header: 'Portes', width: 30 },
        { header: 'Valide du', width: 11 }, { header: 'au', width: 11 }, { header: 'État', width: 10 }],
        rows: this.users().map((u) => [u.id, u.name, u.department, u.card, u.hasPin ? 'oui' : 'non', u.face ? 'oui' : 'non', u.fingers.length,
          u.doors === 'all' ? 'toutes' : u.doors.map(tname).filter(Boolean).join(', '), u.validFrom || '', u.validTo || '', u.state]) }
    ]);
  }
}

module.exports = { AccessManager, METHOD, BRANDS };
