'use strict';
// Adresse du poste, réseau local, origine et arrêt du processus
const net = require('net');
const depot = require('../repository/stockage');

exports.fonctions = (app) => {
// Réseau local : PC de la passerelle, adresses privées (10/8, 172.16/12, 192.168/16), lien local, 100.64/10 (VPN de type
// Tailscale), IPv6 privées. Tout le reste (Internet, relais) est « extérieur ».
// Serveur en ligne : le réseau privé d'un hébergeur est partagé avec d'autres clients, seul le serveur lui-même est « local »
// (tunnel SSH pour le premier compte).
app.isLan = function isLan(ip) {
  if (ip === 'local') return true;
  if (app.HOSTED) return false;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  return net.isIPv6(ip) && /^(fc|fd|fe[89ab])/i.test(ip);
};
app.sameOrigin = function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
};
};

exports.demarrer = (app) => {
;
// Événements réservés au back-office : connexions, comptes, paramètres du site, fiches des personnes
app.PRIVATE_KINDS = new Set(['login', 'account', 'site', 'user', 'admin', 'ack']);
app.httpError = (status, message) => Object.assign(new Error(message), { status });
// Adresse du poste à l'origine d'une commande (journal) ; refus des requêtes venues d'un autre site (page piégée)
// Adresse du poste : « local » pour le PC de la passerelle. Une requête arrivée de ce PC avec un en-tête de relais (tunnel ou
// proxy installé sur le PC) vient en réalité de l'extérieur : jamais « local », jamais du réseau local.
app.RELAY_HEADERS = ['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'x-forwarded-host'];
app.clientAddr = (req) => {
  const a = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (a !== '127.0.0.1' && a !== '::1') return a;
  if (!app.RELAY_HEADERS.some((h) => req.headers[h])) return 'local';
  const h = req.headers, via = h['cf-connecting-ip'] || h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',').pop();
  return `relais ${String(via || '').trim().replace(/[^0-9a-fA-F.:]/g, '').slice(0, 45) || 'inconnu'}`;
};
;
// Connexion exigée pour la supervision : toujours depuis l'extérieur, et sur le réseau local si l'option est cochée
app.frontNeedsLogin = (ip) => !app.isLan(ip) || app.config.security?.frontLogin === true;
;

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { app.video.stopNow(); depot.fermer(() => process.exit(0)); });
process.on('exit', () => app.video.stopNow());
};
