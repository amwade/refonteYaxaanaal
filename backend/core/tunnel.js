'use strict';
// Plusieurs connexions TCP dans une seule liaison WebSocket, entre la passerelle et un boîtier de site.
// La passerelle ouvre (« joindre 192.168.1.20 port 554 »), le boîtier se connecte sur son réseau, puis les octets passent
// dans les deux sens. Message binaire : [type, 1 octet][numéro de connexion, 4 octets][contenu].
const { Duplex } = require('stream');

const OPEN = 1, OPENED = 2, DATA = 3, CLOSE = 4;
// Demande de la passerelle au boîtier (recherche sur son réseau) et réponse, en JSON
const ASK = 5, ANSWER = 6;
const CHUNK = 64 * 1024;
const HIGH = 4 * 1024 * 1024; // au-delà, on attend que la liaison se vide avant d'envoyer la suite
const LATE = 16 * 1024 * 1024; // un lecteur en retard de plus que cela : sa connexion est fermée
const MAX_STREAMS = 256;

const netError = (code) => Object.assign(new Error(code === 'ECONNREFUSED' ? 'connexion refusée' : code), { code });

class Tunnel {
  // connect({ host, port }) → Promise<socket> : côté boîtier seulement ; sans lui, les demandes d'ouverture sont refusées
  constructor(ws, { connect = null, answer = null } = {}) {
    this.ws = ws;
    this.connect = connect;
    this.answer = answer; // côté boîtier : demande → Promise<réponse>
    this.asks = new Map();
    this.seq = 0;
    this.streams = new Map(); // numéro → { stream?, socket?, resolve?, reject?, timer? }
    this.waiting = [];
    ws.socket.setMaxListeners?.(0);
    ws.socket.on('drain', () => this.flush());
    ws.on('binary', (m) => this.onMessage(m));
    ws.on('close', () => this.destroy());
  }

  frame(type, id, payload) {
    const head = Buffer.alloc(5);
    head[0] = type;
    head.writeUInt32BE(id, 1);
    this.ws.sendBinary(payload ? Buffer.concat([head, payload]) : head);
  }

  flush() { const w = this.waiting; this.waiting = []; for (const cb of w) cb(); }

  open(host, port, timeoutMs = 6000) {
    return new Promise((resolve, reject) => {
      if (!this.ws.open) return reject(netError('ECONNRESET'));
      if (this.streams.size >= MAX_STREAMS) return reject(new Error('trop de connexions ouvertes par le boîtier'));
      const id = (this.seq = (this.seq + 1) % 0xffffffff || 1);
      const e = { resolve, reject };
      e.timer = setTimeout(() => { this.streams.delete(id); this.frame(CLOSE, id); reject(netError('ETIMEDOUT')); }, timeoutMs);
      this.streams.set(id, e);
      this.frame(OPEN, id, Buffer.from(JSON.stringify({ host, port })));
    });
  }

  ask(request, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (!this.ws.open) return reject(netError('ECONNRESET'));
      const id = (this.seq = (this.seq + 1) % 0xffffffff || 1);
      const timer = setTimeout(() => { this.asks.delete(id); reject(netError('ETIMEDOUT')); }, timeoutMs);
      this.asks.set(id, { resolve, reject, timer });
      this.frame(ASK, id, Buffer.from(JSON.stringify(request)));
    });
  }

  answered(id, body) {
    const a = this.asks.get(id);
    if (!a) return;
    this.asks.delete(id);
    clearTimeout(a.timer);
    try { a.resolve(JSON.parse(body.toString('utf8'))); } catch (e) { a.reject(e); }
  }

  async reply(id, body) {
    if (!this.answer) return;
    let out;
    try { out = await this.answer(JSON.parse(body.toString('utf8'))); } catch (e) { out = { error: String(e.message || e).slice(0, 300) }; }
    if (this.ws.open) this.frame(ANSWER, id, Buffer.from(JSON.stringify(out)));
  }

  duplex(id) {
    const tunnel = this;
    const stream = new Duplex({
      allowHalfOpen: false,
      read() {},
      write(chunk, enc, cb) {
        for (let i = 0; i < chunk.length; i += CHUNK) tunnel.frame(DATA, id, chunk.subarray(i, i + CHUNK));
        if (tunnel.ws.socket.writableLength > HIGH) tunnel.waiting.push(cb); else cb();
      },
      final(cb) { tunnel.drop(id); this.push(null); cb(); },
      destroy(err, cb) { tunnel.drop(id); cb(err); }
    });
    return stream;
  }

  // Fermeture décidée de ce côté-ci : l'autre côté est prévenu une seule fois
  drop(id) {
    if (this.streams.delete(id)) this.frame(CLOSE, id);
  }

  onMessage(m) {
    if (m.length < 5) return;
    const type = m[0], id = m.readUInt32BE(1), body = m.subarray(5);
    if (type === OPEN) return void this.accept(id, body);
    if (type === ASK) return void this.reply(id, body);
    if (type === ANSWER) return void this.answered(id, body);
    const e = this.streams.get(id);
    if (!e) return;
    if (type === OPENED && e.resolve) {
      clearTimeout(e.timer);
      e.stream = this.duplex(id);
      const done = e.resolve; e.resolve = e.reject = null;
      done(e.stream);
    } else if (type === DATA && e.stream) {
      e.stream.push(body);
      if (e.stream.readableLength > LATE) e.stream.destroy();
    } else if (type === CLOSE) {
      this.streams.delete(id);
      this.end(e, body.toString('latin1').replace(/[^A-Z_]/g, '') || 'ECONNRESET');
    }
  }

  end(e, code) {
    clearTimeout(e.timer);
    if (e.reject) e.reject(netError(code));
    else if (e.stream) { e.stream.push(null); e.stream.end(); }
    else e.cancelled = true;
    e.socket?.end();
  }

  async accept(id, body) {
    let target;
    try { target = JSON.parse(body.toString('utf8')); } catch { return; }
    if (!this.connect || this.streams.size >= MAX_STREAMS || this.streams.has(id)) return void this.frame(CLOSE, id, Buffer.from('ECONNREFUSED'));
    const e = {};
    this.streams.set(id, e);
    try {
      const socket = await this.connect(target);
      if (e.cancelled || this.streams.get(id) !== e) return void socket.destroy();
      e.socket = socket;
      e.stream = this.duplex(id);
      this.frame(OPENED, id);
      socket.on('error', () => e.stream.destroy());
      socket.on('close', () => { if (!e.stream.writableEnded) e.stream.end(); });
      e.stream.on('error', () => socket.destroy());
      socket.pipe(e.stream);
      e.stream.pipe(socket);
    } catch (err) {
      if (this.streams.delete(id)) this.frame(CLOSE, id, Buffer.from(String(err.code || 'ECONNREFUSED')));
    }
  }

  destroy() {
    const all = [...this.streams.values()];
    this.streams.clear();
    for (const e of all) { this.end(e, 'ECONNRESET'); e.socket?.destroy(); }
    for (const a of this.asks.values()) { clearTimeout(a.timer); a.reject(netError('ECONNRESET')); }
    this.asks.clear();
    this.flush();
  }
}

module.exports = { Tunnel };
