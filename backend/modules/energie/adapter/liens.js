// Modules raccordés par Internet, sans passerelle sur place. Le module ouvre lui-même une liaison WebSocket sortante vers
// la passerelle (réglage « WebSocket sortant » du module, Ws.SetConfig : serveur wss://<passerelle>/m/<jeton>, certificat
// vérifié). La passerelle lui envoie ses demandes RPC sur cette liaison ; LinkClient offre le même call() que ShellyClient
// (lib/shelly.js), donc relevés, commandes, plannings, scénarios, économies et capteurs ne voient pas la différence.
//
// Sécurité. D'après la documentation du fabricant, le mot de passe du module ne protège pas ce canal : le serveur qui tient
// la liaison peut tout demander au module. D'où :
//  - liaison en HTTPS seulement (vérifié par server.js), jeton aléatoire propre à chaque raccordement, seule son empreinte
//    SHA-256 est gardée (config.links) et le jeton n'est montré qu'une fois ;
//  - identifiant du module (src des trames) retenu à la première connexion, puis exigé : un autre module qui présenterait le
//    même jeton est refusé (nouvelle adresse de raccordement pour changer de module) ;
//  - liste fermée des méthodes que la passerelle envoie : mesures, relais, variateur, volet, réglage de démarrage, arrêts copiés dans le module
//    (plannings « éteindre le relais » seulement, lib/arrets-module.js), rien d'autre (ni Wi-Fi, ni mise à jour, ni scripts,
//    ni réglage de la liaison, ni Schedule.DeleteAll) ;
//  - messages bornés, débit borné, une seule liaison par raccordement, jetons inconnus limités par adresse.

const crypto = require('crypto');
const { acceptWebSocket, rejectUpgrade } = require('../../../core/websocket');
const { allowedJob } = require('../service/arrets-module');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const ALLOWED = new Set(['Shelly.GetDeviceInfo', 'Shelly.GetStatus', 'Shelly.GetComponents', 'Switch.Set', 'Switch.Toggle', 'Switch.GetConfig', 'Switch.SetConfig',
  'Schedule.List', 'Schedule.Create', 'Schedule.Update', 'Schedule.Delete', 'Light.Set', 'Cover.Open', 'Cover.Close', 'Cover.Stop', 'Cover.GoToPosition']);
// Variateur et volet : seulement les champs que la passerelle envoie, dans leurs bornes (ni durée de mouvement, ni transition)
const channel = (v) => Number.isInteger(v) && v >= 0 && v < 100;
const percent = (v) => typeof v === 'number' && v >= 0 && v <= 100;
const FIELDS = {
  'Light.Set': { id: channel, on: (v) => typeof v === 'boolean', brightness: percent, toggle_after: (v) => typeof v === 'number' && v > 0 },
  'Cover.Open': { id: channel }, 'Cover.Close': { id: channel }, 'Cover.Stop': { id: channel }, 'Cover.GoToPosition': { id: channel, pos: percent }
};
const MAX_MESSAGE = 256 * 1024;
const REQUEST_MS = 8000;
const IDENTIFY_MS = 20000;
const PING_MS = 30000, SILENT_MS = 95000; // le module est dit hors ligne au plus 95 s après la dernière trame
const RATE_WINDOW_MS = 10000, RATE_MAX = 400; // trames par fenêtre de 10 s
const BAD_WINDOW_MS = 10 * 60000, BAD_MAX = 20; // jetons inconnus par adresse et par 10 min
const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

function allowed(method, params) {
  if (!ALLOWED.has(method)) return false;
  if (method === 'Switch.SetConfig') {
    const c = params && params.config;
    return Boolean(c) && typeof c === 'object' && Object.keys(c).length > 0 && Object.keys(c).every((k) => k === 'initial_state');
  }
  const fields = FIELDS[method];
  if (fields) return Boolean(params) && 'id' in params && Object.entries(params).every(([k, v]) => Object.hasOwn(fields, k) && fields[k](v));
  // Plannings : seulement ceux qu'écrit lib/arrets-module.js (éteindre un relais à une heure donnée), retrait un par un
  if (method === 'Schedule.Create') return allowedJob(params, false);
  if (method === 'Schedule.Update') return allowedJob(params, true);
  if (method === 'Schedule.Delete') return Boolean(params) && Object.keys(params).length === 1 && Number.isInteger(params.id);
  return true;
}
const hhmm = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dakar' });

class LinkClient {
  constructor(hub, id) { this.hub = hub; this.id = id; this.host = `lien:${id}`; }
  call(method, params = {}) { return this.hub.request(this.id, method, params); }
  getDeviceInfo() { return this.call('Shelly.GetDeviceInfo'); }
  getStatus() { return this.call('Shelly.GetStatus'); }
  setSwitch(id, on) { return this.call('Switch.Set', { id, on }); }
  toggle(id) { return this.call('Switch.Toggle', { id }); }
}

class LinkHub {
  // links() : tableau des raccordements gardé dans config.links ; save() : écrit la configuration
  // onUp(id, { first }) · onDown(id, code de fermeture) · onRefused(id) · onNotify(id, message) : rappels de server.js
  constructor({ links, save, onUp = () => {}, onDown = () => {}, onRefused = () => {}, onNotify = () => {} }) {
    this.links = links;
    this.save = save;
    this.on = { onUp, onDown, onRefused, onNotify };
    this.live = new Map(); // id → liaison identifiée
    this.bad = new Map(); // adresse → { n, since }
    this.clients = new Map();
    this.index();
  }

  index() { this.byHash = new Map(this.links().map((r) => [r.tokenHash, r.id])); }
  record(id) { return this.links().find((r) => r.id === id) || null; }
  client(id) { if (!this.clients.has(id)) this.clients.set(id, new LinkClient(this, id)); return this.clients.get(id); }

  // Nouveau raccordement : le jeton n'est rendu qu'ici (et par renew), jamais gardé en clair
  create() {
    let id;
    do id = crypto.randomBytes(6).toString('hex'); while (this.record(id));
    const token = crypto.randomBytes(24).toString('base64url');
    this.links().push({ id, tokenHash: sha256(token), createdAt: Date.now() });
    this.index();
    this.save();
    return { id, token };
  }

  // Nouvelle adresse : l'ancienne cesse de marcher tout de suite, et le prochain module qui se connecte est retenu
  renew(id) {
    const r = this.record(id);
    if (!r) throw new Error('Raccordement inconnu');
    const token = crypto.randomBytes(24).toString('base64url');
    r.tokenHash = sha256(token);
    r.renewedAt = Date.now();
    // de nouveau « en attente » : la nouvelle adresse reste à écrire dans le module (ce n'est pas une panne)
    delete r.shellyId; delete r.firstSeen; delete r.lastSeen;
    this.index();
    this.save();
    this.drop(id, 4001, 'adresse de raccordement remplacée');
    return token;
  }

  remove(id) {
    this.drop(id, 4004, 'raccordement retiré');
    const list = this.links(), i = list.findIndex((r) => r.id === id);
    if (i >= 0) { list.splice(i, 1); this.index(); this.save(); }
    this.clients.delete(id);
  }

  // État pour l'interface : waiting (jamais connecté), connected, disconnected ; since = depuis quand
  state(id) {
    const c = this.live.get(id), r = this.record(id);
    if (c) return { state: 'connected', since: c.since };
    return r?.firstSeen ? { state: 'disconnected', since: r.lastSeen || null } : { state: 'waiting', since: r?.createdAt || null };
  }

  drop(id, code, reason) {
    const c = this.live.get(id);
    if (c) c.ws.close(code, reason);
  }

  stop() { for (const c of this.live.values()) c.ws.close(1001, 'arrêt de la passerelle'); }

  request(id, method, params = {}, timeoutMs = REQUEST_MS) {
    if (!allowed(method, params)) return Promise.reject(new Error(`Commande non permise sur une liaison par Internet (${method})`));
    const c = this.live.get(id);
    if (!c) {
      const r = this.record(id);
      if (!r) return Promise.reject(new Error('Raccordement retiré'));
      return Promise.reject(new Error(r.firstSeen
        ? `Liaison par Internet coupée${r.lastSeen ? ` depuis ${hhmm(r.lastSeen)}` : ''} : courant ou Internet coupé sur le site, ou module éteint`
        : "Module pas encore raccordé : son adresse de raccordement n'a pas encore été écrite dans le module"));
    }
    return new Promise((resolve, reject) => {
      const rid = ++c.seq;
      const timer = setTimeout(() => { c.pending.delete(rid); reject(new Error(`Pas de réponse du module par Internet en ${Math.round(timeoutMs / 1000)} s`)); }, timeoutMs);
      c.pending.set(rid, { resolve, reject, timer });
      c.ws.send(JSON.stringify({ id: rid, src: `yaxaanaal-${id}`, method, params }));
    });
  }

  // Demande de liaison d'un module (événement « upgrade » sur /m/<jeton>, HTTPS déjà vérifié par server.js)
  accept(req, socket, head, token, addr) {
    const now = Date.now(), b = this.bad.get(addr);
    if (b && now - b.since > BAD_WINDOW_MS) this.bad.delete(addr);
    const id = TOKEN_RE.test(token) ? this.byHash.get(sha256(token)) : null;
    // Un jeton valide passe toujours : les modules d'un site sortent par la même adresse publique, et un module retiré qui
    // réessaie son ancienne adresse ne doit pas bloquer les autres (144 bits : la limite ne protège pas le jeton, elle
    // abrège seulement la réponse aux essais répétés).
    if (!id) {
      const e = this.bad.get(addr) || { n: 0, since: now };
      if (e.n >= BAD_MAX) return rejectUpgrade(socket, 429, 'Trop de tentatives');
      e.n++; this.bad.set(addr, e);
      if (this.bad.size > 5000) this.bad.delete(this.bad.keys().next().value);
      return rejectUpgrade(socket, 404, 'Adresse de raccordement inconnue');
    }
    const ws = acceptWebSocket(req, socket, head, { maxPayload: MAX_MESSAGE });
    if (!ws) return;
    const c = { id, ws, since: now, src: null, seq: 0, pending: new Map(), frames: 0, window: now };
    c.idTimer = setTimeout(() => ws.close(4002, 'module non identifié'), IDENTIFY_MS);
    ws.keepAlive(PING_MS, SILENT_MS);
    ws.on('message', (text) => this.onFrame(c, text));
    ws.on('close', (code) => this.onClose(c, code));
    // Le module envoie son état complet en se connectant ; on lui demande aussi son identité, dont la réponse porte « src »
    ws.send(JSON.stringify({ id: 0, src: `yaxaanaal-${id}`, method: 'Shelly.GetDeviceInfo' }));
  }

  onFrame(c, text) {
    const now = Date.now();
    if (now - c.window > RATE_WINDOW_MS) { c.window = now; c.frames = 0; }
    if (++c.frames > RATE_MAX) { c.ws.close(4008, 'trop de messages'); return; }
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.src !== 'string' || !m.src || m.src.length > 100) return;
    if (!c.src) {
      const r = this.record(c.id);
      if (!r) { c.ws.close(4004, 'raccordement retiré'); return; }
      if (r.shellyId && r.shellyId !== m.src) { c.refused = true; c.ws.close(4003, 'autre module'); this.on.onRefused(c.id); return; }
      clearTimeout(c.idTimer);
      c.src = m.src;
      const first = !r.shellyId;
      if (first) { r.shellyId = m.src; r.firstSeen = now; }
      r.lastSeen = now;
      if (first) this.save();
      const old = this.live.get(c.id);
      this.live.set(c.id, c);
      if (old) old.ws.close(4000, 'liaison remplacée');
      this.on.onUp(c.id, { first });
    }
    if (m.src !== c.src) return;
    if (m.id !== undefined && (m.result !== undefined || m.error !== undefined) && m.method === undefined) {
      const p = c.pending.get(m.id);
      if (!p) return;
      c.pending.delete(m.id); clearTimeout(p.timer);
      if (m.error) p.reject(new Error(`Module par Internet : erreur du module (${m.error.code ?? '?'})${m.error.message ? ` : ${String(m.error.message).slice(0, 200)}` : ''}`));
      else p.resolve(m.result);
      return;
    }
    if (typeof m.method === 'string' && /^Notify/.test(m.method)) this.on.onNotify(c.id, m);
  }

  onClose(c, code) {
    clearTimeout(c.idTimer);
    for (const p of c.pending.values()) { clearTimeout(p.timer); p.reject(new Error('Liaison par Internet coupée pendant la demande')); }
    c.pending.clear();
    if (this.live.get(c.id) !== c) return; // jamais identifiée, refusée ou remplacée par une liaison plus récente
    this.live.delete(c.id);
    const r = this.record(c.id);
    if (r) r.lastSeen = Date.now();
    this.on.onDown(c.id, code);
  }
}

module.exports = { LinkHub, LinkClient, allowed, TOKEN_RE };
