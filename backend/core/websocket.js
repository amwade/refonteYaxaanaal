// WebSocket (RFC 6455) sans dépendance. En texte seulement pour les modules raccordés par Internet (RPC JSON) ; en binaire
// aussi, sur option, pour les boîtiers de site (core/tunnel.js).
// Côté serveur pour la passerelle (lib/liens.js), côté client pour le simulateur (tools/mock-shelly.js).
// Tout ce qui arrive est borné : taille d'une trame et d'un message, trames de contrôle, fragments ; une trame du client
// non masquée, un message binaire ou un texte qui n'est pas de l'UTF-8 ferment la liaison.

const crypto = require('crypto');
const net = require('net');
const tls = require('tls');
const { EventEmitter } = require('events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const acceptKey = (key) => crypto.createHash('sha1').update(key + GUID).digest('base64');
const STATUS = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 429: 'Too Many Requests', 503: 'Service Unavailable' };

class WsConnection extends EventEmitter {
  constructor(socket, { client = false, maxPayload = 256 * 1024, head = null, binary = false } = {}) {
    super();
    this.socket = socket;
    this.client = client; // un client masque ses trames ; un serveur exige qu'elles le soient
    this.maxPayload = maxPayload;
    this.binary = binary;
    this.buf = Buffer.alloc(0);
    this.frag = null; // message en plusieurs trames : { opcode, parts, size }
    this.closing = false;
    this.done = false;
    this.lastSeen = Date.now();
    this.decoder = new TextDecoder('utf-8', { fatal: true });
    socket.setNoDelay?.(true);
    socket.setTimeout?.(0);
    socket.on('data', (c) => this.onData(c));
    socket.on('close', () => this.finish(this.closeCode || 1006));
    socket.on('error', () => {}); // la fermeture suit
    // Octets arrivés avec la poignée de main : lus au tour suivant, une fois les écouteurs posés par l'appelant ; ce qui
    // arrive entre-temps sur le socket se place après eux.
    if (head && head.length) { this.buf = Buffer.from(head); setImmediate(() => this.onData(Buffer.alloc(0))); }
  }

  get open() { return !this.closing && !this.done; }

  send(text) { if (this.open) this.frame(0x1, Buffer.from(String(text), 'utf8')); }
  sendBinary(data) { if (this.open) this.frame(0x2, data); }
  ping() { if (this.open) this.frame(0x9, Buffer.alloc(0)); }

  close(code = 1000, reason = '') {
    if (this.closing || this.done) return;
    this.closing = true;
    this.closeCode = code;
    const r = Buffer.from(String(reason).slice(0, 100), 'utf8');
    const p = Buffer.alloc(2 + r.length);
    p.writeUInt16BE(code, 0); r.copy(p, 2);
    try { this.frame(0x8, p, true); } catch { /* socket déjà fermé */ }
    this.socket.end();
    setTimeout(() => this.socket.destroy(), 2000).unref?.();
  }

  terminate() { this.socket.destroy(); }

  // Ping régulier ; liaison coupée si rien n'est arrivé depuis timeoutMs (module éteint, box coupée)
  keepAlive(intervalMs, timeoutMs) {
    clearInterval(this.alive);
    this.alive = setInterval(() => {
      if (Date.now() - this.lastSeen > timeoutMs) { this.closeCode = 1006; this.terminate(); return; }
      this.ping();
    }, intervalMs);
    this.alive.unref?.();
  }

  frame(opcode, payload, force = false) {
    if (this.done || (this.closing && !force)) return;
    const len = payload.length;
    const head = len < 126 ? Buffer.alloc(2) : len < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    if (len < 126) head[1] = len;
    else if (len < 65536) { head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head[1] = 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(len, 6); }
    if (!this.client) { this.socket.write(Buffer.concat([head, payload])); return; }
    head[1] |= 0x80;
    const mask = crypto.randomBytes(4), body = Buffer.alloc(len);
    for (let i = 0; i < len; i++) body[i] = payload[i] ^ mask[i & 3];
    this.socket.write(Buffer.concat([head, mask, body]));
  }

  fail(code) { this.buf = Buffer.alloc(0); this.frag = null; this.failed = true; this.close(code); }

  onData(chunk) {
    if (this.failed || this.done) return;
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    while (!this.failed && this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0, opcode = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      if (b0 & 0x70) return this.fail(1002); // extensions non négociées
      if (masked === this.client) return this.fail(1002); // client → serveur masqué, serveur → client non masqué
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) {
        if (this.buf.length < 10) return;
        if (this.buf.readUInt32BE(2) !== 0) return this.fail(1009);
        len = this.buf.readUInt32BE(6); off = 10;
      }
      if (len > this.maxPayload) return this.fail(1009);
      const total = off + (masked ? 4 : 0) + len;
      if (this.buf.length < total) return;
      let payload;
      if (masked) {
        const m = this.buf.subarray(off, off + 4);
        payload = Buffer.alloc(len);
        for (let i = 0; i < len; i++) payload[i] = this.buf[off + 4 + i] ^ m[i & 3];
      } else payload = Buffer.from(this.buf.subarray(off, total));
      this.buf = this.buf.subarray(total);
      this.lastSeen = Date.now();
      this.handle(fin, opcode, payload);
    }
  }

  handle(fin, opcode, payload) {
    if (opcode >= 0x8) {
      if (!fin || payload.length > 125) return this.fail(1002);
      if (opcode === 0x8) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        this.closeCode = code;
        if (!this.closing) this.close(code === 1005 ? 1000 : code);
        return;
      }
      if (opcode === 0x9) { this.frame(0xA, payload); return; }
      if (opcode === 0xA) { this.emit('pong'); return; }
      return this.fail(1002);
    }
    if (opcode === 0x0) { if (!this.frag) return this.fail(1002); }
    else if (opcode === 0x1 || opcode === 0x2) { if (this.frag) return this.fail(1002); this.frag = { opcode, parts: [], size: 0 }; }
    else return this.fail(1002);
    this.frag.parts.push(payload);
    this.frag.size += payload.length;
    if (this.frag.size > this.maxPayload) return this.fail(1009);
    if (!fin) return;
    const { opcode: op, parts } = this.frag;
    this.frag = null;
    if (op !== 0x1) {
      if (!this.binary) return this.fail(1003); // binaire : jamais envoyé par un module
      this.emit('binary', parts.length === 1 ? parts[0] : Buffer.concat(parts));
      return;
    }
    let text;
    try { text = this.decoder.decode(parts.length === 1 ? parts[0] : Buffer.concat(parts)); } catch { return this.fail(1007); }
    this.emit('message', text);
  }

  finish(code) {
    if (this.done) return;
    this.done = true;
    clearInterval(this.alive);
    this.emit('close', code);
  }
}

// Réponse HTTP qui refuse une demande de liaison, avant toute poignée de main
function rejectUpgrade(socket, status, text = '') {
  socket.end(`HTTP/1.1 ${status} ${STATUS[status] || 'Error'}\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\n\r\n${text}`);
}

// Poignée de main côté serveur (événement « upgrade » d'un serveur http/https) ; null si la demande n'est pas valable
function acceptWebSocket(req, socket, head, opts = {}) {
  const h = req.headers, key = String(h['sec-websocket-key'] || '');
  const valid = req.method === 'GET' && /^websocket$/i.test(h.upgrade || '') && /\bupgrade\b/i.test(h.connection || '')
    && h['sec-websocket-version'] === '13' && /^[A-Za-z0-9+/]{22}==$/.test(key);
  if (!valid) { rejectUpgrade(socket, 400, 'Demande de liaison WebSocket invalide'); return null; }
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${acceptKey(key)}`, '', ''].join('\r\n'));
  return new WsConnection(socket, { ...opts, head, client: false });
}

// Connexion côté client (simulateur) : ws:// ou wss:// ; opts.ca = autorité à reconnaître (comme user_ca.pem d'un module)
function connectWebSocket(url, { ca, timeoutMs = 10000, maxPayload, binary } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), secure = u.protocol === 'wss:';
    const host = u.hostname.replace(/^\[|\]$/g, ''), port = Number(u.port) || (secure ? 443 : 80);
    const key = crypto.randomBytes(16).toString('base64');
    const socket = secure ? tls.connect({ host, port, ca, servername: net.isIP(host) ? undefined : host }) : net.connect(port, host);
    let resp = Buffer.alloc(0), settled = false;
    const done = (err, ws) => { if (settled) return; settled = true; clearTimeout(timer); socket.removeListener('data', onHead); err ? (socket.destroy(), reject(err)) : resolve(ws); };
    const timer = setTimeout(() => done(new Error('délai dépassé')), timeoutMs);
    socket.on('error', (e) => done(e));
    socket.on('close', () => done(new Error('connexion fermée')));
    socket.once(secure ? 'secureConnect' : 'connect', () => {
      socket.write([`GET ${u.pathname}${u.search} HTTP/1.1`, `Host: ${u.host}`, 'Upgrade: websocket', 'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`, 'Sec-WebSocket-Version: 13', '', ''].join('\r\n'));
    });
    function onHead(chunk) {
      resp = Buffer.concat([resp, chunk]);
      const end = resp.indexOf('\r\n\r\n');
      if (end < 0) { if (resp.length > 8192) done(new Error('réponse trop longue')); return; }
      const lines = resp.subarray(0, end).toString('latin1').split('\r\n');
      const status = Number(lines[0].split(' ')[1]);
      const accept = lines.map((l) => l.match(/^sec-websocket-accept:\s*(.+)$/i)).find(Boolean)?.[1].trim();
      if (status !== 101 || accept !== acceptKey(key)) {
        const e = new Error(`liaison refusée (${status || 'réponse invalide'})`); e.status = status; return done(e);
      }
      socket.removeAllListeners('close');
      const ws = new WsConnection(socket, { client: true, head: resp.subarray(end + 4), maxPayload, binary });
      done(null, ws);
    }
    socket.on('data', onHead);
  });
}

module.exports = { WsConnection, acceptWebSocket, connectWebSocket, rejectUpgrade, acceptKey };
