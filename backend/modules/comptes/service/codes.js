// Codes à recopier à la main (mise en service, réinitialisation du mot de passe, codes de secours, accès support) :
// lettres majuscules et chiffres sans les signes qui se confondent (0 O, 1 I L), tirés par crypto.randomInt.
'use strict';
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 signes : log2(31) ≈ 4,95 bits par signe

function randomCode(n) {
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}
// « ABCDEFGHJKMN » → « ABCD-EFGH-JKMN » (groupes de 4, ou de 5 pour 10 signes)
function formatCode(code) {
  const size = code.length === 10 ? 5 : 4;
  return code.match(new RegExp(`.{1,${size}}`, 'g')).join('-');
}
// Saisie : espaces et tirets ignorés, minuscules acceptées
const normCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
const hashCode = (code) => digest(normCode(code)).toString('hex');
// Comparaison à temps constant (empreintes de même longueur)
function sameCode(input, code) { return crypto.timingSafeEqual(digest(normCode(input)), digest(normCode(code))); }
function matchHash(input, hash) {
  const h = Buffer.from(String(hash || ''), 'hex');
  return h.length === 32 && crypto.timingSafeEqual(digest(normCode(input)), h);
}

module.exports = { ALPHABET, randomCode, formatCode, normCode, hashCode, sameCode, matchHash };
