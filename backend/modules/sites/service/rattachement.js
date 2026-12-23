'use strict';
// Rattachement de ce site à une console centrale (lib/sites.js sur une autre passerelle).
// Le site appelle toujours la console, en HTTPS : aucun port à ouvrir sur le site, il suffit que la console soit joignable
// (même réseau, VPN de type Tailscale, ou redirection de port vers la console).
// Sécurité : la clé de rattachement porte l'empreinte de l'autorité de la console. Le site télécharge cette autorité, vérifie
// l'empreinte, puis ne parle plus à la console qu'avec cette autorité épinglée (certificat refusé sinon). Le jeton du site
// (config.central.token) ne sert qu'aux routes /api/lien/* de la console.
// Commandes de la console : refusées tant que l'administrateur du site ne les a pas permises (config.central.commands).
const https = require('https');
const crypto = require('crypto');
const { parseInviteKey, checkConsoleUrl } = require('./console');

const PUSH_MS = 60000;            // état envoyé chaque minute (et tout de suite quand les alertes changent)
const WAIT_MS = 40000;            // délai d'une attente longue (la console répond au plus tard après 25 s)
const STALE_MS = 10 * 60000;      // console sans nouvelles depuis 10 min : signalé sur le site (information)
const BACKOFF = [5000, 15000, 30000, 60000];

const httpError = (status, message) => Object.assign(new Error(message), { status });
const pem = (der) => `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;

// Erreurs réseau et TLS → message compréhensible
function netMessage(e) {
  const c = e.code || '';
  if (c === 'ECONNREFUSED') return 'La console refuse la connexion : adresse ou port faux, ou passerelle arrêtée';
  if (c === 'ENOTFOUND' || c === 'EAI_AGAIN') return 'Adresse de la console introuvable';
  if (c === 'ETIMEDOUT' || c === 'ECONNRESET' || c === 'EHOSTUNREACH' || c === 'ENETUNREACH') return 'La console ne répond pas (réseau, Internet ou passerelle arrêtée)';
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ALTNAME|SIGNATURE/.test(c)) return "Certificat de la console non reconnu : ce n'est pas la passerelle qui a fourni la clé de rattachement";
  if (c === 'EPROTO' || /wrong version number|packet length/i.test(e.message || '')) return 'Cette adresse ne répond pas en HTTPS : indiquez le port HTTPS de la console (3443 par défaut)';
  return e.message || 'Erreur réseau';
}

// Requête HTTPS vers la console. ca : PEM épinglé (nom d'hôte non vérifié : seule l'autorité de la console compte),
// false : certificat non vérifié (lecture de l'autorité seulement, vérifiée ensuite par son empreinte), null : autorités du système.
function request(base, { method = 'GET', path, token, body, ca = null, timeout = 15000, raw = false, max = 2e6 }) {
  return new Promise((resolve, reject) => {
    const u = new URL(path, base);
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const opt = { method, hostname: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || 443, path: u.pathname + u.search, agent: false,
      headers: { Accept: raw ? '*/*' : 'application/json', 'User-Agent': 'Yaxaanaal-site', ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) } };
    if (ca === false) opt.rejectUnauthorized = false;
    else if (ca) { opt.ca = ca; opt.checkServerIdentity = () => undefined; }
    const req = https.request(opt, (res) => {
      const chunks = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > max) req.destroy(new Error('Réponse trop longue')); else chunks.push(c); });
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (raw) return resolve({ status: res.statusCode, body: buf });
        let j = null; try { j = JSON.parse(buf.toString('utf8') || 'null'); } catch { /* pas du JSON */ }
        resolve({ status: res.statusCode, body: j });
      });
    });
    req.setTimeout(timeout, () => req.destroy(Object.assign(new Error('La console ne répond pas'), { code: 'ETIMEDOUT' })));
    req.on('error', (e) => reject(Object.assign(new Error(netMessage(e)), { code: e.code, net: true })));
    req.end(data);
  });
}

class CentralLink {
  // buildReport() : état du site (server.js) ; runCommand(cmd) : exécute une commande permise → { device } ;
  // isConsole() : vrai si des sites sont inscrits ici (une console ne se rattache pas à une autre)
  constructor({ config, save, logEvent, buildReport, runCommand, isConsole, siteName, version }) {
    Object.assign(this, { config, save, logEvent, buildReport, runCommand, isConsole, siteName, version });
    this.st = { lastOk: null, lastError: null, lastErrorAt: null, revoked: false, waiting: false, lastCommand: null };
    this.gen = 0;
  }
  get cfg() { return this.config.central || null; }
  get linked() { return Boolean(this.cfg?.token && this.cfg?.url); }
  start() {
    this.timer = setInterval(() => this.push(), PUSH_MS);
    this.timer.unref?.();
    if (this.linked) { setTimeout(() => this.push(), 5000).unref?.(); this.loop(this.gen); }
  }
  call(opts) { const c = this.cfg; return request(c.url, { ...opts, token: c.token, ca: c.ca || null }); }

  async attach(key, by) {
    if (this.linked) throw httpError(409, 'Ce site est déjà rattaché à une console : détachez-le d\'abord');
    if (this.isConsole()) throw httpError(409, 'Cette passerelle est elle-même une console centrale (des sites y sont inscrits) : elle ne peut pas se rattacher à une autre');
    const k = parseInviteKey(key);
    let ca = null;
    if (k.fp) {
      let r;
      try { r = await request(k.url, { path: '/certificat/yaxaanaal-autorite.crt', ca: false, raw: true, max: 2e4 }); }
      catch (e) { throw httpError(502, e.message); }
      if (r.status !== 200 || !r.body.length) throw httpError(502, "La console n'a pas fourni son autorité de certification : vérifiez l'adresse");
      const fp = crypto.createHash('sha256').update(r.body).digest('base64url');
      if (fp !== k.fp) throw httpError(502, "L'autorité de certification présentée ne correspond pas à la clé de rattachement : ce n'est pas la bonne passerelle, ou la connexion est détournée. Rien n'a été envoyé.");
      try { new crypto.X509Certificate(r.body); } catch { throw httpError(502, 'Autorité de certification de la console illisible'); }
      ca = pem(r.body);
    }
    let r;
    try { r = await request(k.url, { method: 'POST', path: '/api/lien/rattacher', ca, body: { code: k.code, siteName: this.siteName(), version: this.version } }); }
    catch (e) { throw httpError(502, e.message); }
    if (r.status !== 200 || !r.body?.token) throw httpError(r.status === 423 ? 423 : r.status === 401 || r.status === 410 ? 400 : 502, r.body?.error || `Refus de la console (code ${r.status})`);
    const consoleName = String(r.body.consoleName || k.name || 'Console centrale').slice(0, 60);
    this.config.central = { url: k.url, ca, siteId: r.body.siteId, token: r.body.token, consoleName, siteLabel: String(r.body.siteName || '').slice(0, 60),
      linkedAt: Date.now(), linkedBy: by.name || '', commands: false, siteUrl: '' };
    this.save();
    this.st = { lastOk: null, lastError: null, lastErrorAt: null, revoked: false, waiting: false, lastCommand: null };
    this.logEvent('console', 'site', 'Site rattaché à une console centrale', `${consoleName} · inscrit sous le nom « ${this.config.central.siteLabel} »`, by.actor);
    const gen = ++this.gen;
    await this.push();
    this.loop(gen);
    return this.publicView();
  }
  async detach(by) {
    if (!this.cfg) throw httpError(409, "Ce site n'est rattaché à aucune console");
    const c = this.cfg, told = await this.call({ method: 'POST', path: '/api/lien/detacher', body: {}, timeout: 5000 }).then((r) => r.status === 200, () => false);
    this.gen++; this.abort?.();
    delete this.config.central;
    this.save();
    this.st = { lastOk: null, lastError: null, lastErrorAt: null, revoked: false, waiting: false, lastCommand: null };
    this.logEvent('console', 'site', 'Site détaché de la console centrale', `${c.consoleName}${told ? '' : ' · console injoignable : elle le verra comme injoignable'}`, by.actor);
    return this.publicView();
  }
  setOptions(b, by) {
    if (!this.cfg) throw httpError(409, "Ce site n'est rattaché à aucune console");
    const c = this.cfg, changed = [];
    if ('commands' in b) {
      const on = b.commands === true;
      if (on !== Boolean(c.commands)) { c.commands = on; changed.push(on ? 'commandes de la console permises' : 'commandes de la console refusées'); }
    }
    if ('siteUrl' in b) {
      let v = String(b.siteUrl || '').trim();
      if (v) {
        try { const u = new URL(v); if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error(); v = u.origin; }
        catch { throw httpError(400, 'Adresse de l’espace client invalide (exemple : https://192.168.1.20:3443)'); }
      }
      if (v !== (c.siteUrl || '')) { c.siteUrl = v; changed.push(v ? `adresse de l’espace client : ${v}` : 'adresse de l’espace client retirée'); }
    }
    if (!changed.length) return this.publicView();
    this.save();
    this.logEvent('console', 'site', 'Rattachement à la console modifié', changed.join(', '), by.actor);
    this.push();
    return this.publicView();
  }

  // ---------- Envoi de l'état ----------
  async push() {
    if (!this.linked || this.st.revoked || this.pushing) return;
    this.pushing = true;
    try {
      const body = { ...this.buildReport(), commands: Boolean(this.cfg.commands), siteUrl: this.cfg.siteUrl || null };
      const r = await this.call({ method: 'POST', path: '/api/lien/etat', body });
      if (r.status === 200) {
        this.st.lastOk = Date.now(); this.st.lastError = null;
        const c = this.cfg;
        if (r.body?.siteName && r.body.siteName !== c.siteLabel) { c.siteLabel = String(r.body.siteName).slice(0, 60); this.save(); }
        if (r.body?.consoleName && r.body.consoleName !== c.consoleName) { c.consoleName = String(r.body.consoleName).slice(0, 60); this.save(); }
      } else if (r.status === 401) this.revoke();
      else this.fail(r.body?.error || `Refus de la console (code ${r.status})`);
    } catch (e) { this.fail(e.message); }
    finally { this.pushing = false; }
  }
  fail(msg) { this.st.lastError = msg; this.st.lastErrorAt = Date.now(); }
  revoke() {
    if (this.st.revoked) return;
    this.st.revoked = true; this.gen++; this.abort?.();
    this.logEvent('console', 'error', 'La console centrale a retiré ce site', 'plus aucun envoi : détachez puis rattachez de nouveau avec une nouvelle clé');
  }
  // Petit délai annulable (détachement)
  sleep(ms) { return new Promise((r) => { const t = setTimeout(r, ms); this.abort = () => { clearTimeout(t); r(); }; }); }

  // ---------- Attente longue : commandes de la console et demandes d'état frais ----------
  async loop(gen) {
    let fails = 0;
    while (gen === this.gen && this.linked && !this.st.revoked) {
      let r;
      try {
        this.st.waiting = true;
        r = await this.call({ path: '/api/lien/attente', timeout: WAIT_MS });
      } catch (e) {
        this.st.waiting = false;
        this.fail(e.message);
        await this.sleep(BACKOFF[Math.min(fails++, BACKOFF.length - 1)]);
        continue;
      }
      this.st.waiting = false;
      if (gen !== this.gen) return;
      if (r.status === 401) { this.revoke(); return; }
      if (r.status !== 200) { await this.sleep(BACKOFF[Math.min(fails++, BACKOFF.length - 1)]); continue; }
      fails = 0;
      if (r.body?.revoked) { this.revoke(); return; }
      for (const cmd of Array.isArray(r.body?.commands) ? r.body.commands.slice(0, 20) : []) await this.execute(cmd);
      if (r.body?.refresh) await this.push();
    }
  }
  async execute(cmd) {
    const id = String(cmd?.id || '').slice(0, 40);
    let out;
    try {
      if (!this.cfg?.commands) throw new Error("Ce site n'accepte pas les commandes de la console");
      if (cmd.kind !== 'switch' || typeof cmd.deviceId !== 'string' || typeof cmd.on !== 'boolean') throw new Error('Commande inconnue');
      const device = await this.runCommand({ deviceId: cmd.deviceId, on: cmd.on, by: String(cmd.by || '').slice(0, 120) });
      out = { id, ok: true, device };
      this.st.lastCommand = { at: Date.now(), ok: true };
    } catch (e) {
      out = { id, ok: false, error: String(e.message || e).slice(0, 200) };
      this.st.lastCommand = { at: Date.now(), ok: false };
    }
    await this.call({ method: 'POST', path: '/api/lien/resultat', body: out }).catch(() => { /* la console abandonnera la commande */ });
  }

  // ---------- Vues ----------
  alerts(now = Date.now()) {
    if (!this.linked) return [];
    if (this.st.revoked) return [{ level: 'warning', deviceId: 'console', title: 'Rattachement retiré par la console centrale', text: `${this.cfg.consoleName} n'accepte plus ce site. Détachez-le puis rattachez-le avec une nouvelle clé (Sites et espaces → Sites et bâtiments).`, action: null }];
    const since = this.st.lastOk || this.cfg.linkedAt;
    if (now - since > STALE_MS && now - (this.startedAt ||= now) > STALE_MS) {
      return [{ level: 'info', deviceId: 'console', title: 'Console centrale injoignable', text: `${this.cfg.consoleName} ne reçoit plus l'état de ce site${this.st.lastError ? ` : ${this.st.lastError}` : ''}.`, action: null }];
    }
    return [];
  }
  publicView() {
    const c = this.cfg;
    if (!c) return { linked: false };
    let host = '';
    try { host = new URL(c.url).host; } catch { /* adresse illisible */ }
    return { linked: true, console: { name: c.consoleName, url: c.url, host, pinned: Boolean(c.ca) }, siteLabel: c.siteLabel || '', linkedAt: c.linkedAt,
      linkedBy: c.linkedBy || null, commands: Boolean(c.commands), siteUrl: c.siteUrl || '', lastOk: this.st.lastOk, lastError: this.st.lastError,
      lastErrorAt: this.st.lastErrorAt, revoked: this.st.revoked, waiting: this.st.waiting, lastCommand: this.st.lastCommand };
  }
}

module.exports = { CentralLink, request, checkConsoleUrl };
