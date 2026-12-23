'use strict';
// Console centrale : une passerelle Yaxaanaal qui regroupe l'état de plusieurs sites (une passerelle par bâtiment).
// Ce sont les sites qui appellent la console (HTTPS, lib/rattachement.js) : la console n'ouvre jamais de connexion vers un site,
// aucun port n'est à ouvrir sur les sites. Rattachement par une clé à usage unique (24 h) qui porte l'adresse de la console,
// un code aléatoire et l'empreinte de son autorité de certification (le site la vérifie avant d'envoyer quoi que ce soit).
// Chaque site reçoit ensuite son propre jeton (32 octets) ; la console n'en garde que l'empreinte SHA-256.
// Un jeton de site n'ouvre que les routes /api/lien/* de ce site : jamais le back-office, jamais un autre site.
const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY_PREFIX = 'YAX1-';
const INVITE_MS = 24 * 3600000;      // clé de rattachement valable 24 h, une seule fois
const LATE_MS = 3 * 60000;           // le site envoie son état chaque minute : 3 min sans nouvelles = injoignable
const WAIT_MS = 25000;               // attente longue du site (commandes de la console)
const CMD_MS = 20000;                // une commande non exécutée en 20 s est abandonnée
const FAIL_MAX = 5, FAIL_WINDOW = 15 * 60000, FAIL_LOCK = 5 * 60000;
const SITE_ID = /^s[0-9a-f]{8}$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const sameHex = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
// Aucune adresse IP ne sort de la console (textes venus des sites : erreurs de modules, noms)
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?\b/g; // même règle que l'envoi des alertes (lib/notifications.js)
const scrub = (s) => String(s ?? '').replace(new RegExp(`${IP.source}\\s*:\\s*`, 'g'), '').replace(IP, "l'adresse enregistrée");
const str = (v, n = 80) => scrub(String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v) => v === true;
const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;

// ---------- Clé de rattachement ----------
function checkConsoleUrl(u) {
  let x;
  try { x = new URL(String(u || '').trim()); } catch { throw httpError(400, 'Adresse de la console invalide (exemple : https://192.168.1.10:3443)'); }
  if (x.protocol !== 'https:') throw httpError(400, "L'adresse de la console doit commencer par https:// (les sites ne lui parlent qu'en HTTPS)");
  if (x.username || x.password || (x.pathname && x.pathname !== '/') || x.search || x.hash) throw httpError(400, "Indiquez seulement l'adresse et le port de la console (exemple : https://192.168.1.10:3443)");
  return x.origin;
}
function makeInviteKey({ url, code, fp, name }) {
  return KEY_PREFIX + Buffer.from(JSON.stringify({ u: url, c: code, f: fp || null, n: name || '' })).toString('base64url');
}
function parseInviteKey(s) {
  const raw = String(s || '').replace(/\s+/g, '');
  const bad = () => httpError(400, 'Clé de rattachement invalide : copiez-la en entier depuis la console (elle commence par YAX1-)');
  if (!raw.startsWith(KEY_PREFIX) || raw.length > 600) throw bad();
  let o;
  try { o = JSON.parse(Buffer.from(raw.slice(KEY_PREFIX.length), 'base64url').toString('utf8')); } catch { throw bad(); }
  if (!o || typeof o !== 'object' || !/^[A-Za-z0-9_-]{22}$/.test(o.c || '') || (o.f !== null && !/^[A-Za-z0-9_-]{43}$/.test(o.f || ''))) throw bad();
  return { url: checkConsoleUrl(o.u), code: o.c, fp: o.f, name: str(o.n, 60) };
}

// ---------- État envoyé par un site : tout est relu et borné (un site ne peut rien injecter d'autre) ----------
function cleanMonth(m) {
  if (!m || typeof m !== 'object') return null;
  return { wh: num(m.wh), offWh: num(m.offWh), savedWh: num(m.savedWh), cuts: num(m.cuts), cost: num(m.cost), offCost: num(m.offCost),
    savedCost: num(m.savedCost), measuredDays: num(m.measuredDays), elapsedDays: num(m.elapsedDays), totalDays: num(m.totalDays),
    complete: bool(m.complete), currency: str(m.currency, 8) || 'FCFA', tariff: num(m.tariff),
    power: m.power && typeof m.power === 'object' ? { cuts: num(m.power.cuts), cutMs: num(m.power.cutMs) } : null };
}
function cleanReport(b) {
  if (!b || typeof b !== 'object' || b.v !== 1) throw httpError(400, 'État du site illisible (version)');
  const months = {};
  if (b.months && typeof b.months === 'object') for (const [k, v] of Object.entries(b.months).slice(0, 3)) if (YM.test(k)) months[k] = cleanMonth(v);
  const level = (l) => (['critical', 'warning', 'info'].includes(l) ? l : 'info');
  const mod = (m) => (['energie', 'video', 'alarme', 'acces'].includes(m) ? m : '');
  let siteUrl = null;
  if (b.siteUrl) { try { const u = new URL(String(b.siteUrl)); if (/^https?:$/.test(u.protocol) && !u.username && !u.password) siteUrl = u.origin; } catch { /* ignorée */ } }
  return {
    at: num(b.at), name: str(b.name, 60), version: str(b.version, 20), startedAt: num(b.startedAt),
    offHours: bool(b.offHours), today: str(b.today, 120) || null, currency: str(b.currency, 8) || 'FCFA', tariff: num(b.tariff),
    commands: bool(b.commands), siteUrl,
    energy: { todayWh: num(b.energy?.todayWh), powerW: num(b.energy?.powerW) },
    devices: arr(b.devices, 300).filter((d) => d && typeof d.id === 'string').map((d) => ({
      id: str(d.id, 60), name: str(d.name, 80), room: str(d.room, 60), type: str(d.type, 20), typeLabel: str(d.typeLabel, 30),
      online: bool(d.online), on: bool(d.on), relay: bool(d.relay), powerW: num(d.powerW), todayWh: num(d.todayWh), offHoursNow: bool(d.offHoursNow) })),
    parts: arr(b.parts, 20).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: str(x.id, 60), name: str(x.name, 60), devices: num(x.devices), running: num(x.running),
      offline: num(x.offline), offHours: num(x.offHours), powerW: num(x.powerW), todayWh: num(x.todayWh), savedWh: num(x.savedWh), savedCost: num(x.savedCost), alerts: num(x.alerts) })),
    power: b.power && typeof b.power === 'object' ? { state: ['normal', 'dark', 'low', 'high'].includes(b.power.state) ? b.power.state : 'normal',
      since: num(b.power.since), voltage: num(b.power.voltage), monthCuts: num(b.power.monthCuts), monthCutMs: num(b.power.monthCutMs) } : null,
    savings: b.savings && typeof b.savings === 'object' ? { month: YM.test(b.savings.month) ? b.savings.month : null, label: str(b.savings.label, 30),
      savedWh: num(b.savings.savedWh), savedCost: num(b.savings.savedCost), cuts: num(b.savings.cuts), openCuts: num(b.savings.openCuts) } : null,
    months,
    alerts: arr(b.alerts, 100).filter((a) => a && a.title).map((a) => ({ level: level(a.level), title: str(a.title, 140), text: str(a.text, 300),
      deviceId: str(a.deviceId, 60), module: mod(a.module) })),
    alarms: arr(b.alarms, 20).map((a) => ({ name: str(a?.name, 60), online: bool(a?.online),
      partitions: arr(a?.partitions, 16).map((p) => ({ name: str(p?.name, 60), label: str(p?.label, 40), arming: str(p?.arming, 20), alarm: bool(p?.alarm) })) })),
    access: b.access && typeof b.access === 'object' ? { terminals: num(b.access.terminals), online: num(b.access.online), today: num(b.access.today),
      refusedToday: num(b.access.refusedToday), people: num(b.access.people) } : null,
    cameras: b.cameras && typeof b.cameras === 'object' ? { total: num(b.cameras.total), online: num(b.cameras.online) } : null,
    backup: b.backup && typeof b.backup === 'object' ? { key: bool(b.backup.key), auto: bool(b.backup.auto), lastOk: num(b.backup.lastOk),
      failing: bool(b.backup.failing), describe: str(b.backup.describe, 80) } : null
  };
}

class SiteConsole {
  // config : config.json (config.console = { url } : adresse proposée dans les clés) ; file : data/sites.json (0600)
  // caFingerprint() : empreinte SHA-256 (base64url) de l'autorité locale, null avec un certificat fourni
  constructor({ config, save, file, logEvent, caFingerprint, consoleName, httpsReady, defaultUrl, forget = () => {} }) {
    this.forget = forget; // alertes d'un site retiré ou détaché : oubliées sans « Rétabli »
    Object.assign(this, { config, save, file, logEvent, caFingerprint, consoleName, httpsReady, defaultUrl });
    this.data = { sites: [] };
    try { const d = JSON.parse(depot.lire(file, 'utf8')); if (Array.isArray(d.sites)) this.data = d; } catch { /* premier démarrage */ }
    this.waiters = new Map(); // site → attente longue en cours
    this.queues = new Map();  // site → commandes à remettre
    this.pending = new Map(); // commande → { resolve, reject, timer, siteId }
    this.fails = new Map();   // poste → essais de clé ratés
    this.refreshAt = new Map();
    this.dirty = false;
  }
  get sites() { return this.data.sites; }
  get size() { return this.sites.length; }
  find(id) { return this.sites.find((s) => s.id === id); }
  get(id) { const s = this.find(id); if (!s) throw httpError(404, 'Site inconnu'); return s; }
  persist() {
    this.dirty = false;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    depot.ecrire(this.file, JSON.stringify(this.data), { mode: 0o600 });
  }
  start() {
    this.timer = setInterval(() => { this.tick(); if (this.dirty) this.persist(); }, 30000);
    this.timer.unref?.();
  }

  state(s, now = Date.now()) {
    if (!s.tokenHash) return s.invite ? (s.invite.expires > now ? 'invited' : 'expired') : 'detached';
    return s.lastSeen && now - s.lastSeen < LATE_MS ? 'ok' : 'down';
  }
  checkName(name, except = null) {
    const n = String(name || '').trim().replace(/\s+/g, ' ');
    if (!n || n.length > 60) throw httpError(400, 'Nom du site requis (60 caractères au plus)');
    if (this.sites.some((s) => s.id !== except && s.name.toLowerCase() === n.toLowerCase())) throw httpError(409, `Un site s'appelle déjà « ${n} »`);
    return n;
  }

  // ---------- Invitation (back-office de la console, administrateur) ----------
  invite({ name, url, siteId }, by) {
    if (!this.httpsReady()) throw httpError(409, "Activez d'abord HTTPS sur cette passerelle (Administration → Passerelles et intégrations) : les sites ne parlent à la console qu'en HTTPS");
    const consoleUrl = checkConsoleUrl(url || this.config.console?.url || this.defaultUrl());
    const code = crypto.randomBytes(16).toString('base64url');
    let s;
    if (siteId) {
      s = this.get(siteId); // nouvelle clé : remplacement du PC du site sans sauvegarde, ou clé perdue. L'ancien jeton reste valable jusqu'au rattachement.
    } else {
      s = { id: `s${crypto.randomBytes(4).toString('hex')}`, name: this.checkName(name), createdAt: Date.now(), createdBy: by.name || '', tokenHash: null, months: {} };
      this.sites.push(s);
    }
    s.invite = { hash: sha(code), expires: Date.now() + INVITE_MS };
    if (this.config.console?.url !== consoleUrl) { this.config.console = { ...(this.config.console || {}), url: consoleUrl }; this.save(); }
    this.persist();
    this.logEvent('sites', 'site', siteId ? `Nouvelle clé de rattachement : ${s.name}` : `Site ajouté à la console : ${s.name}`, 'valable 24 h, une seule fois', by.actor);
    return { site: this.publicSite(s), key: makeInviteKey({ url: consoleUrl, code, fp: this.caFingerprint(), name: this.consoleName() }), expires: s.invite.expires };
  }
  rename(id, name, by) {
    const s = this.get(id), n = this.checkName(name, id);
    if (n === s.name) return this.publicSite(s);
    const before = s.name; s.name = n; this.persist();
    this.logEvent('sites', 'site', `Site renommé : ${before} → ${n}`, '', by.actor);
    return this.publicSite(s);
  }
  remove(id, by) {
    const s = this.get(id);
    this.sites.splice(this.sites.indexOf(s), 1);
    this.waiters.get(id)?.done({ commands: [], revoked: true });
    this.persist();
    this.forget(id);
    this.logEvent('sites', 'site', `Site retiré de la console : ${s.name}`, 'son jeton ne vaut plus rien', by.actor);
  }

  // ---------- Routes des sites (/api/lien/*) ----------
  lockOf(ip) { const f = this.fails.get(ip); return f && f.until > Date.now() ? f.until : null; }
  enroll(b, ip) {
    const now = Date.now();
    if (this.lockOf(ip)) throw httpError(423, 'Trop de clés erronées : nouvel essai possible dans 5 minutes');
    const code = String(b?.code || ''), h = sha(code);
    const s = /^[A-Za-z0-9_-]{22}$/.test(code) && this.sites.find((x) => x.invite && sameHex(x.invite.hash, h));
    if (!s) {
      const f = this.fails.get(ip) || { n: 0, first: now, until: 0 };
      if (now - f.first > FAIL_WINDOW) { f.n = 0; f.first = now; }
      if (++f.n >= FAIL_MAX) { f.until = now + FAIL_LOCK; f.n = 0; f.first = now; }
      this.fails.set(ip, f);
      throw httpError(401, 'Clé de rattachement inconnue ou déjà utilisée : demandez-en une nouvelle à la console');
    }
    if (s.invite.expires <= now) throw httpError(410, 'Clé de rattachement expirée (24 h) : demandez-en une nouvelle à la console');
    this.fails.delete(ip);
    const token = crypto.randomBytes(32).toString('base64url');
    const relink = Boolean(s.tokenHash);
    s.tokenHash = sha(token); s.invite = null; s.linkedAt = now; s.lastSeen = now; s.detachedAt = null; s.down = false;
    s.siteName = str(b.siteName, 60); s.version = str(b.version, 20);
    this.waiters.get(s.id)?.done({ commands: [], revoked: true }); // ancien PC du site encore branché : écarté
    this.persist();
    this.logEvent('sites', 'site', relink ? `Site rattaché de nouveau : ${s.name}` : `Site rattaché à la console : ${s.name}`, s.siteName && s.siteName !== s.name ? `nom sur place : ${s.siteName}` : '');
    return { siteId: s.id, token, siteName: s.name, consoleName: this.consoleName() };
  }
  // Jeton présenté par un site (en-tête Authorization: Bearer …) → site, ou null
  bySiteToken(req) {
    const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(String(req.headers.authorization || ''));
    if (!m) return null;
    const h = sha(m[1]);
    return this.sites.find((s) => s.tokenHash && sameHex(s.tokenHash, h)) || null;
  }
  report(s, body) {
    const r = cleanReport(body), now = Date.now();
    const wasDown = s.down;
    s.report = r; s.lastSeen = now; s.version = r.version; s.siteName = r.name; s.down = false;
    s.months = s.months || {};
    for (const [k, v] of Object.entries(r.months)) if (v) s.months[k] = { ...v, at: now };
    const keys = Object.keys(s.months).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 13))) delete s.months[k];
    delete r.months; // gardés à part (bilan mensuel)
    if (wasDown) this.logEvent('sites', 'online', `${s.name} de nouveau joignable`, 'le site envoie de nouveau son état');
    this.dirty = true;
    return { ok: true, siteName: s.name, consoleName: this.consoleName() };
  }
  detachBySite(s) {
    s.tokenHash = null; s.detachedAt = Date.now(); s.down = false;
    this.waiters.get(s.id)?.done({ commands: [] });
    this.persist();
    this.forget(s.id);
    this.logEvent('sites', 'site', `Site détaché de la console : ${s.name}`, 'détaché depuis son propre espace client');
  }
  // Attente longue : la console répond dès qu'une commande arrive (ou qu'on demande un état frais), sinon après 25 s
  wait(s, res) {
    return new Promise((resolve) => {
      const q = this.queues.get(s.id) || [];
      if (q.length || s.wantRefresh) { s.wantRefresh = false; this.queues.set(s.id, []); return resolve({ commands: q, refresh: true }); }
      this.waiters.get(s.id)?.done({ commands: [] }); // une seule attente par site
      const w = {
        done: (p) => { clearTimeout(w.timer); if (this.waiters.get(s.id) === w) this.waiters.delete(s.id); resolve(p); },
        timer: setTimeout(() => w.done({ commands: [] }), WAIT_MS)
      };
      this.waiters.set(s.id, w);
      res.on('close', () => { if (this.waiters.get(s.id) === w) { clearTimeout(w.timer); this.waiters.delete(s.id); } });
    });
  }
  flush(id) {
    const w = this.waiters.get(id), q = this.queues.get(id) || [];
    if (!w || !q.length) return;
    this.queues.set(id, []);
    w.done({ commands: q, refresh: true });
  }
  requestRefresh(id) {
    const s = this.find(id), now = Date.now();
    if (!s || this.state(s) !== 'ok' || now - (this.refreshAt.get(id) || 0) < 10000) return;
    this.refreshAt.set(id, now);
    const w = this.waiters.get(id);
    if (w) w.done({ commands: [], refresh: true }); else s.wantRefresh = true;
  }
  // Commande d'un relais d'un site (back-office de la console). Le site doit l'avoir permis lui-même.
  command(id, { deviceId, on }, by) {
    const s = this.get(id);
    if (this.state(s) !== 'ok') throw httpError(409, `${s.name} ne répond pas : commande impossible pour l'instant`);
    if (!s.report?.commands) throw httpError(409, `${s.name} n'accepte pas les commandes de la console : à autoriser dans son propre espace client (Sites et espaces → Sites et bâtiments)`);
    const d = s.report.devices.find((x) => x.id === deviceId);
    if (!d) throw httpError(404, 'Équipement inconnu sur ce site');
    if (!d.relay) throw httpError(409, `${d.name} : ce module mesure sans relais, il ne peut pas être allumé ni éteint à distance`);
    if (typeof on !== 'boolean') throw httpError(400, 'État voulu manquant (allumer ou éteindre)');
    const cmd = { id: crypto.randomBytes(8).toString('hex'), kind: 'switch', deviceId, on, by: String(by || '').slice(0, 120) };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(cmd.id);
        const q = this.queues.get(id) || [];
        this.queues.set(id, q.filter((c) => c.id !== cmd.id)); // jamais exécutée plus tard
        reject(httpError(504, `${s.name} n'a pas répondu à temps : la commande est abandonnée`));
      }, CMD_MS);
      this.pending.set(cmd.id, { resolve, reject, timer, siteId: id });
      this.queues.set(id, [...(this.queues.get(id) || []), cmd]);
      this.flush(id);
    });
  }
  result(s, b) {
    const p = this.pending.get(String(b?.id || ''));
    if (!p || p.siteId !== s.id) return;
    clearTimeout(p.timer); this.pending.delete(b.id);
    if (!b.ok) return p.reject(httpError(502, str(b.error, 200) || 'Commande refusée par le site'));
    const d = s.report?.devices.find((x) => x.id === b.device?.id);
    if (d) { d.on = bool(b.device.on); d.online = bool(b.device.online); d.powerW = num(b.device.powerW); }
    p.resolve({ ok: true, device: d || null });
  }

  // ---------- Surveillance ----------
  tick(now = Date.now()) {
    for (const s of this.sites) {
      if (!s.tokenHash || s.down || this.state(s, now) !== 'down') continue;
      s.down = true; this.dirty = true;
      this.logEvent('sites', 'offline', `${s.name} ne répond plus`, `dernière nouvelle à ${hhmm(s.lastSeen)}`);
    }
  }
  // Alertes des sites pour l'envoi (Telegram, e-mail) aux destinataires qui ont coché « Alertes des autres sites ».
  // Un site injoignable garde ses dernières alertes (pas de faux « Rétabli »).
  notifyAlerts(now = Date.now()) {
    const out = [];
    for (const s of this.sites) {
      if (!s.tokenHash) continue;
      if (this.state(s, now) === 'down') {
        out.push({ level: 'critical', deviceId: `site:${s.id}`, module: '', remote: true, title: `${s.name} injoignable`,
          text: `Aucune nouvelle du site depuis ${hhmm(s.lastSeen)} : coupure de courant ou d'Internet sur place, ou passerelle arrêtée.` });
      }
      for (const a of s.report?.alerts || []) out.push({ ...a, deviceId: `site:${s.id}:${a.deviceId}`, remote: true, site: s.name });
    }
    return out;
  }

  // ---------- Vues ----------
  publicSite(s, now = Date.now()) {
    return { id: s.id, name: s.name, state: this.state(s, now), siteName: s.siteName || null, createdAt: s.createdAt, createdBy: s.createdBy || null,
      invitedUntil: s.invite ? s.invite.expires : null, linkedAt: s.linkedAt || null, lastSeen: s.lastSeen || null, detachedAt: s.detachedAt || null,
      version: s.version || null, commands: Boolean(s.report?.commands), siteUrl: s.report?.siteUrl || null, report: s.report || null };
  }
  // allowed : null (tous) ou liste d'identifiants permis au compte
  list(allowed = null) { return this.sites.filter((s) => !allowed || allowed.includes(s.id)).map((s) => this.publicSite(s)); }
  ids() { return this.sites.map((s) => s.id); }
  names() { return this.sites.map((s) => ({ id: s.id, name: s.name })); }
  // Bilan mensuel de la console : une ligne par site rattaché (chiffres envoyés par le site pour ce mois)
  monthRows(ym) {
    return this.sites.filter((s) => s.tokenHash || s.months?.[ym]).map((s) => ({ id: s.id, name: s.name, month: s.months?.[ym] || null, lastSeen: s.lastSeen || null }));
  }
}

const hhmm = (ts) => (ts ? new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'jamais');

module.exports = { SiteConsole, makeInviteKey, parseInviteKey, checkConsoleUrl, cleanReport, scrub, SITE_ID, KEY_PREFIX, LATE_MS, WAIT_MS };
