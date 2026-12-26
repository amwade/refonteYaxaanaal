'use strict';
// Compteurs Wi-Fi « à clé locale » : ceux que leur notice fait régler avec l'application Smart Life ou Tuya. La passerelle les lit
// sur le réseau local (TCP 6668), sans le service en ligne du fabricant, avec la clé de 16 signes propre à chaque appareil.
// - versions 3.3 (AES-128-ECB), 3.4 (clé de session, HMAC-SHA256) et 3.5 (clé de session, AES-128-GCM) du protocole ;
// - lecture seule : demande des mesures et demande de leur rafraîchissement, jamais une commande (aucune valeur n'est envoyée) ;
// - LocalKeyClient offre le même call() que ShellyClient et rend les mesures sous la forme d'un compteur monophasé (em1:0) : le
//   reste de la plateforme (tranches, coûts, rapports, délestage) ne fait pas de différence.
// Le numéro des mesures change d'un modèle à l'autre : voir PROFILES. Des mesures non reconnues sont dites, jamais devinées.
const crypto = require('crypto');
const net = require('net');
const { crc32 } = require('../../../core/xlsx');
const { route } = require('../../../core/via');

const PROTOCOL = 'cle-locale';
const PORT = 6668;
const VERSIONS = ['3.3', '3.4', '3.5'];
const MAX_FRAME = 64 * 1024;
const REFRESH_MS = 1200; // attente des mesures rafraîchies : le compteur ne garde sinon que les dernières envoyées à son application
const CMD = { START: 3, RESP: 4, FINISH: 5, STATUS: 8, QUERY: 10, CONTROL_NEW: 13, QUERY_NEW: 16, REFRESH: 18 };
const P55 = 0x000055aa, S55 = 0x0000aa55, P66 = 0x00006699, S66 = 0x00009966;

// ---------- Trames ----------
const ecb = (key, data, { pad = true, dec = false } = {}) => {
  const c = dec ? crypto.createDecipheriv('aes-128-ecb', key, null) : crypto.createCipheriv('aes-128-ecb', key, null);
  c.setAutoPadding(pad);
  return Buffer.concat([c.update(data), c.final()]);
};
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((x, i) => b.writeUInt32BE(x >>> 0, 4 * i)); return b; };

// Trame 55AA : contrôle par CRC32 (3.3), ou par HMAC de la clé (3.4)
function pack55(seq, cmd, payload, key = null) {
  const head = Buffer.concat([u32(P55, seq, cmd, payload.length + (key ? 36 : 8)), payload]);
  return Buffer.concat([head, key ? hmac(key, head) : u32(crc32(head)), u32(S55)]);
}
// Trame 6699 (3.5) : contenu chiffré et authentifié, en-tête compris
function pack66(seq, cmd, payload, key, iv = crypto.randomBytes(12)) {
  const head = Buffer.concat([u32(P66), Buffer.alloc(2), u32(seq, cmd, payload.length + 28)]);
  const c = crypto.createCipheriv('aes-128-gcm', key, iv);
  c.setAAD(head.subarray(4));
  const data = Buffer.concat([c.update(payload), c.final()]);
  return Buffer.concat([head, iv, data, c.getAuthTag(), u32(S66)]);
}

// Première trame complète d'un tampon : { cmd, payload, ok, size }, null s'il faut attendre la suite.
// ok : contrôle juste ; faux en 3.4 et 3.5 quand la clé n'est pas la bonne
function unpack(buf, key = null) {
  if (buf.length < 16) return null;
  const prefix = buf.readUInt32BE(0);
  if (prefix === P66) {
    if (buf.length < 18) return null;
    const len = buf.readUInt32BE(14), size = 18 + len + 4;
    if (len < 28 || len > MAX_FRAME) throw new Error('réponse illisible');
    if (buf.length < size) return null;
    const body = buf.subarray(18, 18 + len), cmd = buf.readUInt32BE(10);
    try {
      const d = crypto.createDecipheriv('aes-128-gcm', key, body.subarray(0, 12));
      d.setAAD(buf.subarray(4, 18));
      d.setAuthTag(body.subarray(len - 16));
      return { cmd, payload: noCode(Buffer.concat([d.update(body.subarray(12, len - 16)), d.final()])), ok: true, size };
    } catch { return { cmd, payload: Buffer.alloc(0), ok: false, size }; }
  }
  if (prefix !== P55) throw new Error('réponse illisible');
  const len = buf.readUInt32BE(12), size = 16 + len, end = key ? 36 : 8;
  if (len < end || len > MAX_FRAME) throw new Error('réponse illisible');
  if (buf.length < size) return null;
  const signed = buf.subarray(0, size - end), sum = buf.subarray(size - end, size - 4);
  return { cmd: buf.readUInt32BE(8), payload: noCode(buf.subarray(16, size - end)), ok: sum.equals(key ? hmac(key, signed) : u32(crc32(signed))), size };
}
// Les réponses commencent par un code de retour de 4 octets, dont les trois premiers sont nuls
const noCode = (p) => (p.length >= 4 && p.readUIntBE(0, 3) === 0 ? p.subarray(4) : p);

// ---------- Mesures ----------
const int = (x, div) => (typeof x === 'number' && Number.isFinite(x) ? x / div : null);
// Mesure d'une phase en un seul point : tension (2 octets, 0,1 V), courant (3 octets, mA), puissance (3 octets, W, signée)
function phase(x) {
  if (typeof x !== 'string') return {};
  const b = Buffer.from(x, 'base64');
  if (b.length < 8) return {};
  return { v: b.readUInt16BE(0) / 10, a: b.readUIntBE(2, 3) / 1000, w: b.readIntBE(5, 3) };
}
// Compteurs monophasés connus, d'après les descriptions publiques du projet tuya-local. kwh : énergie cumulée ; ids : points relus.
// add : l'énergie envoyée est l'ajout depuis l'envoi précédent (100 Wh ou moins sur un KE6309W), que le service du fabricant additionne, pas un cumul.
// Vu sur un KE6309W le 26 déc. 2026 : relu sur le réseau local, le point 17 ne donne que le dernier ajout, sans dire quand il change. L'énergie se calcule alors d'après la puissance.
const PROFILES = {
  phase: { ids: [1, 6], read: (d) => ({ ...phase(d[6]), kwh: int(d[1], 100), ret: int(d[23], 100), hz: int(d[32], 100), pf: int(d[50], 100) }) },
  simple: { add: true, ids: [17, 18, 19, 20], read: (d) => ({ v: int(d[20], 10), a: int(d[18], 1000), w: int(d[19], 10), kwh: int(d[17], 1000) }) },
  'simple-101': { ids: [18, 19, 20, 101], read: (d) => ({ v: int(d[20], 10), a: int(d[18], 1000), w: int(d[19], 10), kwh: int(d[101], 100) }) },
  'suite-101': { ids: [101, 102, 103, 105], read: (d) => ({ v: int(d[101], 10), a: int(d[102], 1000), w: int(d[103], 10), kwh: int(d[105], 1000) }) },
  'suite-102': { ids: [1, 102, 103, 104], read: (d) => ({ v: int(d[102], 10), a: int(d[103], 1000), w: int(d[104], 1), kwh: int(d[1], 100), ret: int(d[23], 100), hz: int(d[32], 100) }) },
  'suite-105': { ids: [105, 106, 107, 108], read: (d) => ({ v: int(d[107], 10), a: int(d[106], 1000), w: int(d[105], 10), kwh: int(d[108], 1000) }) }
};
const QUERY_IDS = [...new Set(Object.values(PROFILES).flatMap((p) => p.ids))].sort((a, b) => a - b);
// Une mesure n'est retenue que si elle se tient : tension d'un réseau monophasé et puissance possible pour ce courant. Un autre
// modèle aux mêmes numéros mais aux autres unités est ainsi écarté au lieu de donner une valeur fausse.
const plausible = (m) => m.v != null && m.a != null && m.w != null && m.v >= 80 && m.v <= 300 && m.a >= 0 && Math.abs(m.w) <= m.v * m.a * 1.1 + 30;
// Puissance apparente (tension × courant) et facteur de puissance : calculés, ces compteurs ne les envoient pas ou seulement le second.
// Sous 20 VA, la précision du courant ne suffit plus pour un facteur de puissance.
function derived(m) {
  const va = Math.max(m.v * m.a, Math.abs(m.w));
  return { va, pf: m.pf ?? (va >= 20 ? Math.min(1, Math.abs(m.w) / va) : null), calculated: m.pf == null ? ['kva', 'pf'] : ['kva'] };
}
const readProfile = (name, dps) => { const m = PROFILES[name].read(dps); return plausible(m) ? m : null; };
// Profil d'un compteur qu'on ajoute : il doit donner aussi l'énergie cumulée
const findProfile = (dps) => Object.keys(PROFILES).find((n) => readProfile(n, dps)?.kwh != null) || null;
const listPoints = (dps) => Object.entries(dps).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ').slice(0, 600);

const keyError = (m) => Object.assign(new Error(m), { auth: true });
const WRONG_KEY = 'Clé locale refusée par le compteur : recopiez-la, avec son identifiant. Elle change à chaque fois que le compteur est associé de nouveau dans son application';

class LocalKeyClient {
  constructor({ host, key, deviceId, version = '3.3', profile = null, via = null, timeoutMs = 5000 }) {
    Object.assign(this, { host, key: Buffer.from(String(key || ''), 'latin1'), deviceId, version, profile, via, timeoutMs });
    this.answered = false; // a déjà répondu avec cette clé
    this.mute = 0; // connexions ouvertes restées sans réponse depuis la dernière mesure
    this.legacy = false; // ancien micrologiciel : les points voulus sont à nommer dans la demande
  }

  async call(method) {
    if (method === 'Shelly.GetDeviceInfo') return { id: this.deviceId, app: null, ver: this.version };
    if (method !== 'Shelly.GetStatus') throw new Error('Ce compteur se lit seulement : il ne reçoit aucune commande');
    const dps = await this.points();
    const name = this.profile || findProfile(dps), m = name && readProfile(name, dps);
    if (!m) throw new Error(`Le compteur répond, mais ses mesures ne sont pas reconnues. Points reçus : ${listPoints(dps) || 'aucun'}`);
    this.trace(name, dps);
    const c = derived(m), add = Boolean(PROFILES[name].add);
    if (add) c.calculated.push('kwh');
    return {
      'em1:0': { voltage: m.v, current: m.a, act_power: m.w, aprt_power: c.va, pf: c.pf, freq: m.hz ?? null, calculated: c.calculated, integrate: add },
      'em1data:0': { total_act_energy: m.kwh == null || add ? null : Math.round(m.kwh * 1000), total_act_ret_energy: m.ret == null ? null : Math.round(m.ret * 1000) }
    };
  }

  // Essai d'un vrai compteur (YAX_TRACE_COMPTEUR=1) : points reçus, une fois par minute dans la console, sans clé, identifiant ni adresse
  trace(name, dps) {
    if (!process.env.YAX_TRACE_COMPTEUR || Date.now() - (this.tracedAt || 0) < 60000) return;
    this.tracedAt = Date.now();
    console.log(`${new Date().toLocaleTimeString('fr-FR')}  compteur à clé locale, modèle ${name} : ${listPoints(dps)}`);
  }

  // Tous les points du compteur : demande, puis rafraîchissement des mesures. Une connexion par relevé, fermée ensuite :
  // l'application du téléphone doit pouvoir joindre le compteur elle aussi
  async points() {
    const s = new Session(this, await this.connect());
    try {
      if (this.version !== '3.3') await s.negotiate();
      const dps = await s.query();
      this.answered = true; this.mute = 0;
      const ids = PROFILES[this.profile || findProfile(dps)]?.ids;
      if (ids) await s.refresh(ids, dps);
      return dps;
    } finally { s.close(); }
  }

  async connect() {
    const [name, port] = this.host.split(':');
    const to = this.via ? await route(this.via, name, Number(port) || PORT) : { host: name, port: Number(port) || PORT };
    return new Promise((resolve, reject) => {
      const sock = net.connect(to);
      const no = (m) => { sock.destroy(); reject(new Error(`${this.host} : ${m}`)); };
      sock.setTimeout(this.timeoutMs, () => no('pas de réponse'));
      sock.once('error', (e) => no({ ECONNREFUSED: 'connexion refusée', EHOSTUNREACH: 'hôte injoignable', ENETUNREACH: 'réseau injoignable', ETIMEDOUT: 'délai dépassé' }[e.code] || e.code || e.message));
      sock.once('connect', () => { sock.setTimeout(0); sock.removeAllListeners('error'); resolve(sock); });
    });
  }
}

// Une connexion au compteur : trames envoyées, trames reçues en attente
class Session {
  constructor(client, sock) {
    Object.assign(this, { client, sock, key: client.key, v: client.version, seq: 1, buf: Buffer.alloc(0), queue: [], wake: null, ended: null });
    sock.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this.read(); });
    sock.on('error', () => this.end());
    sock.on('close', () => this.end());
  }

  end(why = 'fermée') { this.ended = this.ended || why; this.wake?.(); }
  close() { this.sock.destroy(); }

  read() {
    try {
      for (let f; (f = unpack(this.buf, this.v === '3.3' ? null : this.key)); this.buf = this.buf.subarray(f.size)) this.queue.push(f);
    } catch (e) { this.end(e.message); }
    this.wake?.();
  }

  // Trame suivante, null au bout du délai ou si le compteur a fermé
  async next(ms) {
    const until = Date.now() + ms;
    while (!this.queue.length) {
      const left = until - Date.now();
      if (this.ended || left <= 0) return null;
      await new Promise((r) => { const t = setTimeout(r, left); this.wake = () => { clearTimeout(t); r(); }; });
      this.wake = null;
    }
    return this.queue.shift();
  }

  send(cmd, payload) {
    // Seule la demande d'un ancien micrologiciel porte l'en-tête de version
    const head = cmd === CMD.CONTROL_NEW ? Buffer.concat([Buffer.from(this.v), Buffer.alloc(12)]) : Buffer.alloc(0), seq = this.seq++;
    if (this.v === '3.5') return this.sock.write(pack66(seq, cmd, Buffer.concat([head, payload]), this.key));
    if (this.v === '3.4') return this.sock.write(pack55(seq, cmd, ecb(this.key, Buffer.concat([head, payload])), this.key));
    return this.sock.write(pack55(seq, cmd, Buffer.concat([head, ecb(this.key, payload)])));
  }

  // Sans réponse alors que la connexion est ouverte : à la première lecture c'est la clé, l'identifiant ou la version, ensuite une
  // coupure passagère, sauf si elle dure : la clé a changé (compteur associé de nouveau)
  silent() {
    if (this.client.answered && ++this.client.mute < 3) return new Error(`${this.client.host} : pas de réponse`);
    return keyError(WRONG_KEY);
  }

  // Contenu d'une trame en clair
  open(f) {
    if (!f.ok) throw keyError(WRONG_KEY);
    let p = f.payload;
    const strip = () => { if (p.length >= 15 && p.subarray(0, 3).toString('latin1') === this.v) p = p.subarray(15); };
    if (this.v === '3.3') strip();
    if (this.v !== '3.5' && p.length && p.length % 16 === 0) { try { p = ecb(this.key, p, { dec: true }); } catch { throw keyError(WRONG_KEY); } }
    if (this.v !== '3.3') strip();
    return p.toString('utf8');
  }

  // Clé de session (3.4 et 3.5) : chacun prouve qu'il connaît la clé locale sans l'envoyer
  async negotiate() {
    const real = this.client.key, mine = crypto.randomBytes(16);
    this.send(CMD.START, mine);
    const f = await this.next(this.client.timeoutMs);
    if (!f) throw this.silent();
    let p = f.payload;
    if (f.ok && this.v === '3.4') { try { p = ecb(real, p, { dec: true }); } catch { throw keyError(WRONG_KEY); } }
    if (!f.ok || f.cmd !== CMD.RESP || p.length < 48 || !crypto.timingSafeEqual(p.subarray(16, 48), hmac(real, mine))) throw keyError(WRONG_KEY);
    const theirs = p.subarray(0, 16), mix = Buffer.from(mine.map((x, i) => x ^ theirs[i]));
    this.send(CMD.FINISH, hmac(real, theirs));
    if (this.v === '3.4') this.key = ecb(real, mix, { pad: false });
    else { const c = crypto.createCipheriv('aes-128-gcm', real, mine.subarray(0, 12)); this.key = Buffer.concat([c.update(mix), c.final()]); }
  }

  async query() {
    const { client } = this, id = client.deviceId, t = String(Math.floor(Date.now() / 1000));
    const ask = () => {
      if (client.legacy) this.send(CMD.CONTROL_NEW, Buffer.from(JSON.stringify({ devId: id, uid: id, t, dps: Object.fromEntries(QUERY_IDS.map((n) => [n, null])) })));
      else if (this.v === '3.3') this.send(CMD.QUERY, Buffer.from(JSON.stringify({ gwId: id, devId: id, uid: id, t })));
      else this.send(CMD.QUERY_NEW, Buffer.from('{}'));
    };
    ask();
    const all = {};
    for (const until = Date.now() + client.timeoutMs; Date.now() < until;) {
      const f = await this.next(until - Date.now());
      if (!f) break;
      const text = this.open(f);
      if (/data unvalid/.test(text) && !client.legacy) { client.legacy = true; ask(); continue; }
      const dps = pointsOf(text);
      if (!dps) continue;
      Object.assign(all, dps);
      // Un envoi spontané ne porte que les points qui viennent de changer : ce n'est pas encore la réponse
      if (client.legacy ? findProfile(all) : f.cmd !== CMD.STATUS) return all;
    }
    if (Object.keys(all).length) return all;
    throw this.silent();
  }

  async refresh(ids, dps) {
    this.send(CMD.REFRESH, Buffer.from(JSON.stringify({ dpId: ids })));
    const waiting = new Set(ids.map(String));
    for (const until = Date.now() + REFRESH_MS; waiting.size && Date.now() < until;) {
      const f = await this.next(until - Date.now());
      if (!f) return;
      const fresh = pointsOf(this.open(f)) || {};
      Object.assign(dps, fresh);
      Object.keys(fresh).forEach((k) => waiting.delete(k));
    }
  }
}
function pointsOf(text) {
  try { const j = JSON.parse(text), d = j.dps || j.data?.dps; return d && typeof d === 'object' ? d : null; } catch { return null; }
}

// Compteur qu'on ajoute : version annoncée d'abord (sinon chacune à son tour), puis profil de ses mesures.
// → { version, profile } à garder dans la configuration
async function probe({ host, key, deviceId, via, version }) {
  let last;
  for (const v of version ? [version] : VERSIONS) {
    const c = new LocalKeyClient({ host, key, deviceId, via, version: v });
    try {
      const dps = await c.points(), profile = findProfile(dps);
      if (!profile) throw Object.assign(new Error(`Le compteur répond, mais ses mesures ne sont pas reconnues. Points reçus : ${listPoints(dps) || 'aucun'}`), { unknown: true });
      return { version: v, profile };
    } catch (e) { last = e; if (!e.auth) throw e; }
  }
  throw last;
}

module.exports = { PROTOCOL, PORT, VERSIONS, CMD, PROFILES, LocalKeyClient, probe, findProfile, readProfile, plausible, derived, pack55, pack66, unpack, ecb, hmac, pointsOf };
