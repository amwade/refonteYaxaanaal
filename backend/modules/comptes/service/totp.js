// Double authentification par code à usage unique (TOTP, RFC 6238) : celui des applications Google Authenticator,
// Microsoft Authenticator, FreeOTP… HMAC-SHA1, 6 chiffres, pas de 30 s, une période d'écart permise de chaque côté
// (horloge du téléphone ou de la passerelle légèrement décalée). Un code déjà accepté ne l'est plus (lastStep).
'use strict';
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_MS = 30000;

function base32(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  const clean = String(s || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const c of clean) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error('Clé de double authentification invalide');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function hotp(key, counter, digits = 6) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}
const stepAt = (now = Date.now()) => Math.floor(now / STEP_MS);
const newSecret = () => base32(crypto.randomBytes(20)); // 160 bits, la taille conseillée par la RFC 4226
// Pas du code accepté, ou null. lastStep : dernier pas déjà utilisé (rejeu refusé)
function verify(secret, code, { now = Date.now(), lastStep = -1, window = 1 } = {}) {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const key = unbase32(secret), step = stepAt(now);
  let hit = null;
  for (let d = -window; d <= window; d++) {
    const s = step + d;
    if (s <= lastStep) continue;
    if (crypto.timingSafeEqual(Buffer.from(hotp(key, s)), Buffer.from(c)) && hit === null) hit = s;
  }
  return hit;
}
// Adresse lue par l'application dans le QR code
function otpauthUri(secret, account, issuer = 'Yaxaanaal') {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
// Clé lisible à saisir à la main : groupes de 4
const groupSecret = (secret) => secret.match(/.{1,4}/g).join(' ');

module.exports = { base32, unbase32, hotp, verify, stepAt, newSecret, otpauthUri, groupSecret, STEP_MS };
