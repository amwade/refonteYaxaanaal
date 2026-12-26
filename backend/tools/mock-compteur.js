#!/usr/bin/env node
'use strict';
// Compteur Wi-Fi à clé locale simulé (modules/energie/adapter/cle-locale.js).
// Usage : node tools/mock-compteur.js <port> <clé de 16 signes> [version 3.3|3.4|3.5] [profil]
//   Profils : phase (mesures en un seul point), simple (points 17 à 20), suite-102, inconnu (mesures d'un autre modèle)
//   MOCK_ANCIEN=1 : ancien micrologiciel, qui répond « data unvalid » à la demande courante
//   MOCK_ANNONCE=<port> : s'annonce toutes les 500 ms sur 127.0.0.1, comme un vrai appareil sur les ports 6666 et 6667
//   MOCK_KW, MOCK_HOST. Commandes de l'essai sur la même adresse, en HTTP, au port suivant : /sim/kw?v=2.4, /sim/etat
// Comme un vrai compteur : la réponse donne les dernières mesures envoyées ; seul un rafraîchissement donne celles de l'instant.
const crypto = require('crypto');
const dgram = require('dgram');
const http = require('http');
const net = require('net');
const { CMD, pack55, pack66, unpack, ecb, hmac } = require('../modules/energie/adapter/cle-locale');

const [port, cle, version = '3.3', profil = 'phase'] = process.argv.slice(2);
const HOST = process.env.MOCK_HOST || '127.0.0.1', ID = process.env.MOCK_ID || 'bfsimulateur0000000001', KEY = Buffer.from(cle || '', 'latin1');
if (!Number(port) || KEY.length !== 16) { console.error('Usage : node tools/mock-compteur.js <port> <clé de 16 signes> [3.3|3.4|3.5] [profil]'); process.exit(1); }
let kw = Number(process.env.MOCK_KW) || 1.2, wh = 123450, vu = kw, at = Date.now();
const etat = { connexions: 0, demandes: 0, rafraichissements: 0, refus: 0, commandes: 0 };

function points(p) {
  const now = Date.now(); wh += kw * (now - at) / 3600; at = now;
  const w = Math.round(p * 1000), v = 2304, a = Math.round(w / 230.4 * 1000), e = Math.floor(wh / 10);
  if (profil === 'simple') return { 17: 100, 18: a, 19: w * 10, 20: v, 21: 1, 22: 500, 23: 10000, 24: 5000, 25: 1000, 26: 0 }; // mêmes points qu'un KE6309W, valeurs inventées : 17 ne bouge pas
  if (profil === 'suite-102') return { 1: e, 32: 5001, 102: v, 103: a, 104: w };
  if (profil === 'inconnu') return { 18: a, 19: w * 100, 20: v * 10, 133: 5001 };
  const b = Buffer.alloc(8); b.writeUInt16BE(v, 0); b.writeUIntBE(a, 2, 3); b.writeIntBE(w, 5, 3);
  return { 1: e, 6: b.toString('base64'), 9: 0 };
}

net.createServer((s) => {
  etat.connexions++;
  let buf = Buffer.alloc(0), key = KEY, seq = 1, mine = null;
  const tete = (cmd) => (cmd === CMD.STATUS ? Buffer.concat([Buffer.from(version), Buffer.alloc(12)]) : Buffer.alloc(0));
  const dire = (cmd, texte, avec = key) => {
    const p = Buffer.isBuffer(texte) ? texte : Buffer.from(texte), code = Buffer.alloc(4), h = tete(cmd);
    if (version === '3.5') s.write(pack66(seq++, cmd, Buffer.concat([code, h, p]), avec));
    else if (version === '3.4') s.write(pack55(seq++, cmd, Buffer.concat([code, ecb(avec, Buffer.concat([h, p]))]), avec));
    else s.write(pack55(seq++, cmd, Buffer.concat([code, h, p.length ? ecb(avec, p) : p])));
  };
  const refuser = () => { etat.refus++; s.destroy(); };
  const lire = (f) => {
    if (!f.ok) return refuser();
    let p = f.payload;
    if (version === '3.3' && p.subarray(0, 3).toString() === '3.3') p = p.subarray(15);
    if (version !== '3.5') { try { p = ecb(key, p, { dec: true }); } catch { return refuser(); } }
    if (f.cmd === CMD.START) { mine = crypto.randomBytes(16); s.nonce = Buffer.from(p); return dire(CMD.RESP, Buffer.concat([mine, hmac(KEY, p)])); }
    if (f.cmd === CMD.FINISH) {
      if (!mine || !p.equals(hmac(KEY, mine))) return refuser();
      const mix = Buffer.from(s.nonce.map((x, i) => x ^ mine[i]));
      if (version === '3.4') key = ecb(KEY, mix, { pad: false });
      else { const c = crypto.createCipheriv('aes-128-gcm', KEY, s.nonce.subarray(0, 12)); key = Buffer.concat([c.update(mix), c.final()]); }
      return null;
    }
    if (version !== '3.3' && key === KEY) return refuser(); // pas de demande sans clé de session
    let j; try { j = JSON.parse(p.toString()); } catch { return refuser(); }
    const demande = f.cmd === CMD.QUERY || f.cmd === CMD.QUERY_NEW || (f.cmd === CMD.CONTROL_NEW && process.env.MOCK_ANCIEN);
    if (f.cmd === CMD.CONTROL_NEW && Object.values(j.dps || {}).some((x) => x !== null)) etat.commandes++;
    if (demande) {
      if (process.env.MOCK_ANCIEN && f.cmd === CMD.QUERY) return dire(f.cmd, 'json obj data unvalid');
      if (version === '3.3' && j.devId !== ID) return dire(f.cmd, 'devid not found');
      etat.demandes++;
      dire(CMD.STATUS, JSON.stringify({ dps: { 9: 0 } })); // envoi spontané, avant la réponse
      return dire(f.cmd === CMD.CONTROL_NEW ? CMD.STATUS : f.cmd, JSON.stringify({ dps: points(vu) }));
    }
    if (f.cmd === CMD.REFRESH) {
      etat.rafraichissements++; vu = kw;
      dire(f.cmd, '');
      const tous = points(vu);
      return dire(CMD.STATUS, JSON.stringify({ dps: Object.fromEntries(j.dpId.filter((n) => n in tous).map((n) => [n, tous[n]])), t: Math.floor(Date.now() / 1000) }));
    }
    if (f.cmd === 7) etat.commandes++;
    return null;
  };
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    try { for (let f; (f = unpack(buf, version === '3.3' ? null : key)); ) { buf = buf.subarray(f.size); lire(f); } } catch { refuser(); }
  });
  s.on('error', () => {});
}).listen(Number(port), HOST, () => console.log(`Compteur à clé locale simulé : ${HOST}:${port}, version ${version}, profil ${profil}`));

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/sim/kw') kw = Number(u.searchParams.get('v')) || 0;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ ...etat, kw }));
}).listen(Number(port) + 1, HOST);

if (process.env.MOCK_ANNONCE) {
  const s = dgram.createSocket('udp4'), cleAnnonce = crypto.createHash('md5').update('yGAdlopoPVldABfn').digest();
  const j = Buffer.from(JSON.stringify({ ip: process.env.MOCK_IP || HOST, gwId: ID, active: 2, ability: 0, encrypt: true, productKey: 'simulateur000000', version }));
  const m = version === '3.5' ? pack66(0, 0x13, Buffer.concat([Buffer.alloc(4), j]), cleAnnonce) : pack55(0, 0x13, Buffer.concat([Buffer.alloc(4), ecb(cleAnnonce, j)]));
  setInterval(() => s.send(m, Number(process.env.MOCK_ANNONCE), '127.0.0.1'), 500);
}
