'use strict';
// Boîtiers de site (serveur en ligne) : un petit appareil du site ouvre une liaison sortante vers la passerelle
// (wss://…/b/<jeton>), et la passerelle joint les caméras de son réseau à travers elle.
// config.boxes = [{ id, name, tokenHash, createdAt, firstSeen, lastSeen }] : empreinte du jeton seulement.
const crypto = require('crypto');
const net = require('net');
const { acceptWebSocket, rejectUpgrade } = require('../../../core/websocket');
const { Tunnel } = require('../../../core/tunnel');

const PREFIX = 'YAXB1-';
const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
const BAD_WINDOW_MS = 10 * 60000, BAD_MAX = 20;
const PING_MS = 20000, SILENT_MS = 60000, MAX_MESSAGE = 256 * 1024;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const offline = () => Object.assign(new Error('boîtier de site hors ligne'), { network: true });

// Code collé dans le programme du boîtier : adresse de la liaison et empreinte de l'autorité (null : certificat public)
const makeBoxCode = ({ url, fp = null, name = '' }) => PREFIX + Buffer.from(JSON.stringify({ u: url, f: fp, n: String(name).slice(0, 60) })).toString('base64url');

class BoxHub {
  constructor({ boxes, save, onUp = () => {}, onDown = () => {} }) {
    Object.assign(this, { boxes, save, onUp, onDown });
    this.live = new Map(); // id → { ws, tunnel, since }
    this.bad = new Map();
    this.forwards = new Map(); // « id|hôte|port » → Promise<{ server, port }>
  }

  record(id) { return this.boxes().find((b) => b.id === id) || null; }

  token() { return crypto.randomBytes(24).toString('base64url'); }

  create(name) {
    const token = this.token();
    const box = { id: `boitier-${crypto.randomBytes(4).toString('hex')}`, name, tokenHash: sha256(token), createdAt: Date.now() };
    this.boxes().push(box);
    this.save();
    return { box, token };
  }

  renew(id) {
    const r = this.record(id);
    if (!r) return null;
    const token = this.token();
    r.tokenHash = sha256(token);
    this.save();
    this.live.get(id)?.ws.close(4001, 'nouvelle adresse');
    return token;
  }

  remove(id) {
    const i = this.boxes().findIndex((b) => b.id === id);
    if (i >= 0) this.boxes().splice(i, 1);
    this.live.get(id)?.ws.close(4004, 'boîtier retiré');
    for (const [k, p] of this.forwards) {
      if (!k.startsWith(`${id}|`)) continue;
      this.forwards.delete(k);
      p.then((f) => f.server.close(), () => {});
    }
    this.save();
  }

  state(id) {
    const c = this.live.get(id), r = this.record(id);
    return { connected: Boolean(c), since: c?.since ?? null, lastSeen: c ? Date.now() : r?.lastSeen ?? null, seen: Boolean(r?.firstSeen) };
  }

  accept(req, socket, head, token, addr) {
    const now = Date.now(), b = this.bad.get(addr);
    if (b && now - b.since > BAD_WINDOW_MS) this.bad.delete(addr);
    const hash = TOKEN_RE.test(token) ? sha256(token) : null;
    const box = hash ? this.boxes().find((x) => x.tokenHash === hash) : null;
    if (!box) {
      const e = this.bad.get(addr) || { n: 0, since: now };
      if (e.n >= BAD_MAX) return rejectUpgrade(socket, 429, 'Trop de tentatives');
      e.n++; this.bad.set(addr, e);
      if (this.bad.size > 5000) this.bad.delete(this.bad.keys().next().value);
      return rejectUpgrade(socket, 404, 'Adresse de raccordement inconnue');
    }
    const ws = acceptWebSocket(req, socket, head, { maxPayload: MAX_MESSAGE, binary: true });
    if (!ws) return;
    const c = { ws, tunnel: new Tunnel(ws), since: now };
    const old = this.live.get(box.id);
    this.live.set(box.id, c);
    if (old) old.ws.close(4000, 'liaison remplacée');
    ws.keepAlive(PING_MS, SILENT_MS);
    ws.on('close', () => {
      if (this.live.get(box.id) !== c) return;
      this.live.delete(box.id);
      const r = this.record(box.id);
      if (!r) return;
      r.lastSeen = Date.now();
      this.save();
      this.onDown(r);
    });
    const first = !box.firstSeen;
    if (first) box.firstSeen = now;
    box.lastSeen = now;
    this.save();
    this.onUp(box, { first, replaced: Boolean(old) });
  }

  // Recherche faite par le boîtier sur son réseau (un boîtier d'une version précédente ne répond pas)
  scan(id, kind, networks = '', timeoutMs = 45000) {
    const c = this.live.get(id);
    return c ? c.tunnel.ask({ kind, networks }, timeoutMs) : Promise.reject(offline());
  }

  open(id, host, port, timeoutMs) {
    const c = this.live.get(id);
    return c ? c.tunnel.open(host, Number(port), timeoutMs) : Promise.reject(offline());
  }

  // Pour une requête de la passerelle : un port local à usage unique, déjà relié à l'appareil (les erreurs de connexion du
  // boîtier arrivent ainsi à l'appelant, avec leur code)
  route(id) {
    return async (host, port) => {
      const stream = await this.open(id, host, port);
      stream.on('error', () => {});
      return new Promise((resolve, reject) => {
        const server = net.createServer((sock) => {
          clearTimeout(timer);
          server.close();
          sock.on('error', () => stream.destroy());
          stream.on('close', () => sock.destroy());
          sock.pipe(stream);
          stream.pipe(sock);
        });
        const timer = setTimeout(() => { server.close(); stream.destroy(); }, 10000);
        server.on('error', (e) => { clearTimeout(timer); stream.destroy(); reject(e); });
        server.listen(0, '127.0.0.1', () => resolve({ host: '127.0.0.1', port: server.address().port }));
      });
    };
  }

  // Pour go2rtc : un port local durable par appareil et par port, chaque connexion ouvrant la sienne sur le site
  forward(id, host, port) {
    const key = `${id}|${host}|${port}`;
    let p = this.forwards.get(key);
    if (!p) {
      p = new Promise((resolve, reject) => {
        const server = net.createServer((sock) => {
          sock.on('error', () => {});
          sock.pause();
          this.open(id, host, port).then((stream) => {
            stream.on('error', () => sock.destroy());
            stream.on('close', () => sock.destroy());
            sock.on('close', () => stream.destroy());
            sock.pipe(stream);
            stream.pipe(sock);
          }, () => sock.destroy());
        });
        server.on('error', (e) => { this.forwards.delete(key); reject(e); });
        server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
      });
      this.forwards.set(key, p);
    }
    return p.then((f) => f.port);
  }
}

module.exports = { BoxHub, makeBoxCode, PREFIX };
