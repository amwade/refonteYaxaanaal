// WebSocket sans dépendance (lib/websocket.js), sur 127.0.0.1 seulement : poignée de main (vecteur de la RFC 6455),
// messages courts et longs, fragments, ping, et chaque refus (trame non masquée, message trop long, UTF-8 invalide,
// binaire, demande invalide, silence du pair).
import { createRequire } from 'node:module';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const { acceptWebSocket, connectWebSocket, acceptKey } = require('../../core/websocket.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await wait(10); } return fn(); };

// Serveur d'essai : renvoie chaque message ; opts par chemin (?max=octets, ?alive=1)
const seen = { closes: [], messages: [] };
const server = http.createServer((q, s) => { s.writeHead(404); s.end(); });
server.on('upgrade', (req, socket, head) => {
  const u = new URL(req.url, 'http://x');
  const ws = acceptWebSocket(req, socket, head, { maxPayload: Number(u.searchParams.get('max')) || 256 * 1024 });
  if (!ws) return;
  if (u.searchParams.get('alive')) ws.keepAlive(50, 150);
  if (u.searchParams.get('bye')) setTimeout(() => ws.close(4001, 'fin'), 20);
  ws.on('message', (t) => { seen.messages.push(t); ws.send(t); });
  ws.on('close', (code) => seen.closes.push(code));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port, base = `ws://127.0.0.1:${port}`;

// Client brut : poignée de main, puis trames écrites à la main
function frame(opcode, payload, { fin = true, mask = true } = {}) {
  const len = payload.length;
  const head = len < 126 ? Buffer.from([0, len]) : Buffer.from([0, 126, len >> 8, len & 255]);
  head[0] = (fin ? 0x80 : 0) | opcode;
  if (!mask) return Buffer.concat([head, payload]);
  head[1] |= 0x80;
  const m = crypto.randomBytes(4), body = Buffer.from(payload.map((b, i) => b ^ m[i & 3]));
  return Buffer.concat([head, m, body]);
}
function raw(path = '/') {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1');
    let buf = Buffer.alloc(0), up = false;
    const frames = [];
    s.on('error', reject);
    s.on('data', (c) => {
      buf = Buffer.concat([buf, c]);
      if (!up) {
        const end = buf.indexOf('\r\n\r\n'); if (end < 0) return;
        const status = Number(buf.subarray(0, end).toString().split(' ')[1]);
        buf = buf.subarray(end + 4); up = true;
        if (status !== 101) { resolve({ s, status, frames }); return; }
        resolve({ s, status, frames });
      }
      while (buf.length >= 2) {
        const len = buf[1] & 0x7f; if (len > 125 || buf.length < 2 + len) break; // réponses courtes seulement
        frames.push({ opcode: buf[0] & 0x0f, payload: buf.subarray(2, 2 + len) });
        buf = buf.subarray(2 + len);
      }
    });
    s.write([`GET ${path} HTTP/1.1`, 'Host: x', 'Upgrade: websocket', 'Connection: Upgrade',
      `Sec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}`, 'Sec-WebSocket-Version: 13', '', ''].join('\r\n'));
  });
}
const closeCode = (f) => (f && f.opcode === 8 && f.payload.length >= 2 ? f.payload.readUInt16BE(0) : null);

try {
  check('clé de la poignée de main : vecteur de la RFC 6455', acceptKey('dGhlIHNhbXBsZSBub25jZQ==') === 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');

  // Client et serveur de lib/websocket.js
  const c = await connectWebSocket(`${base}/`);
  const got = [];
  c.on('message', (t) => got.push(t));
  c.send('bonjour é');
  const long = 'x'.repeat(70000);
  c.send(long);
  await until(() => got.length === 2);
  check('message court renvoyé (UTF-8)', got[0] === 'bonjour é', got[0]);
  check('message de 70 000 octets dans les deux sens (longueur sur 64 bits)', got[1] === long, got[1]?.length);
  const cc = [];
  c.on('close', (code) => cc.push(code));
  c.close(1000);
  await until(() => cc.length && seen.closes.length);
  check('fermeture normale vue des deux côtés', cc[0] === 1000 && seen.closes.includes(1000), { cc, s: seen.closes });

  const c2 = await connectWebSocket(`${base}/?bye=1`), cc2 = [];
  c2.on('close', (code) => cc2.push(code));
  await until(() => cc2.length);
  check('fermeture demandée par le serveur : code reçu par le client', cc2[0] === 4001, cc2);

  // Fragments et ping
  let r = await raw('/');
  r.s.write(Buffer.concat([frame(1, Buffer.from('bon'), { fin: false }), frame(0, Buffer.from('jour'))]));
  r.s.write(frame(9, Buffer.from('p')));
  await until(() => r.frames.length >= 2);
  check('message en deux fragments réassemblé', r.frames.some((f) => f.opcode === 1 && f.payload.toString() === 'bonjour'), r.frames.map((f) => f.opcode));
  check('ping : pong avec la même charge', r.frames.some((f) => f.opcode === 10 && f.payload.toString() === 'p'));
  r.s.destroy();

  const refus = async (nom, path, data, code) => {
    const x = await raw(path);
    x.s.write(data);
    await until(() => x.frames.some((f) => f.opcode === 8));
    const got = closeCode(x.frames.find((f) => f.opcode === 8));
    check(nom, got === code, got);
    x.s.destroy();
  };
  await refus('trame du client non masquée : fermeture 1002', '/', frame(1, Buffer.from('a'), { mask: false }), 1002);
  await refus('message au-delà de la limite : fermeture 1009', '/?max=1024', frame(1, Buffer.alloc(2000, 97)), 1009);
  await refus('fragments au-delà de la limite : fermeture 1009', '/?max=1024', Buffer.concat([frame(1, Buffer.alloc(800, 97), { fin: false }), frame(0, Buffer.alloc(800, 97))]), 1009);
  await refus('texte qui n\'est pas de l\'UTF-8 : fermeture 1007', '/', frame(1, Buffer.from([0xff, 0xfe])), 1007);
  await refus('message binaire : fermeture 1003', '/', frame(2, Buffer.from([1, 2])), 1003);
  await refus('suite de fragment sans début : fermeture 1002', '/', frame(0, Buffer.from('a')), 1002);
  await refus('bits réservés : fermeture 1002', '/', (() => { const f = frame(1, Buffer.from('a')); f[0] |= 0x40; return f; })(), 1002);

  // Demande invalide : pas de poignée de main
  const bad = await new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    s.on('data', (d) => { resolve(d.toString().split('\r\n')[0]); s.destroy(); });
    s.write('GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\n\r\n');
  });
  check('demande sans clé : 400 et aucune liaison', /^HTTP\/1\.1 400/.test(bad), bad);

  // Pair silencieux : le client brut ne répond pas aux pings, le serveur coupe
  const before = seen.closes.length;
  r = await raw('/?alive=1');
  const t0 = Date.now();
  await until(() => seen.closes.length > before, 2000);
  check('pair muet : liaison coupée après le délai (150 ms)', seen.closes.length > before && Date.now() - t0 < 1500, Date.now() - t0);
  r.s.destroy();
} finally {
  server.close();
}
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
