'use strict';
// D'où vient une requête : adresse du poste, HTTPS ou non, et poste local ou non.
// La console écoute en HTTP sur 127.0.0.1 ; le HTTPS est fait par un relais (nginx, Caddy) placé devant elle. Les en-têtes de
// ce relais ne sont crus que s'ils arrivent d'une adresse de confiance (YAX_SAAS_RELAIS, la boucle locale par défaut).
const net = require('net');

const ENTETES = ['forwarded', 'x-forwarded-for', 'x-forwarded-proto', 'x-forwarded-host', 'x-real-ip', 'cf-connecting-ip'];
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
const adresse = (ip) => String(ip || '').replace(/^::ffff:/i, '');
const boucle = (ip) => ip === '::1' || (net.isIPv4(ip) && ip.startsWith('127.'));
const dernier = (v) => String(v || '').split(',').pop().trim(); // ajouté par le relais lui-même, le reste vient du poste

function poste(req, relais) {
  const direct = adresse(req.socket.remoteAddress), h = req.headers, hote = String(h.host || '');
  const tls = Boolean(req.socket.encrypted), annonce = ENTETES.some((n) => h[n] !== undefined);
  // HTTPS fait par la console elle-même : les en-têtes annoncés par un poste qui n'est pas un relais connu sont ignorés
  if (tls && !relais.includes(direct)) return fiche(direct, true, hote, false);
  if (!annonce) {
    // Local : même machine, sans relais, en HTTP, et par un nom de la machine (une page d'un autre site qui ferait pointer
    // son nom vers 127.0.0.1 arrive avec ce nom)
    return fiche(direct, tls, hote, !tls && boucle(direct) && LOCAL.test(hote));
  }
  if (!relais.includes(direct)) return fiche(direct, false, hote, false);
  const client = adresse(dernier(h['x-forwarded-for']));
  return fiche(net.isIP(client) ? client : direct, dernier(h['x-forwarded-proto']).toLowerCase() === 'https', dernier(h['x-forwarded-host']) || hote, false);
}
const fiche = (ip, secure, hote, local) => ({ ip, secure, local, nom: `poste ${local ? 'du serveur' : ip}`, origine: `${secure ? 'https' : 'http'}://${hote.toLowerCase()}` });

module.exports = { poste, adresse };
