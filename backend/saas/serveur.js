#!/usr/bin/env node
'use strict';
// Console de l'éditeur (Super Admin SaaS). Programme à part de la passerelle des clients : autre processus, autre port,
// autres comptes, autres données. La passerelle ne la charge jamais et ne sert jamais ses pages.
//   node backend/saas/serveur.js
// YAX_SAAS_PORT      port d'écoute (4000)
// YAX_SAAS_ADRESSE   adresse d'écoute (127.0.0.1) ; le HTTPS est fait par un relais placé devant, ou par la console
// YAX_SAAS_DONNEES   dossier des données (backend/saas/data)
// YAX_SAAS_RELAIS    adresses du relais HTTPS, séparées par des virgules (127.0.0.1,::1)
// Sans relais, la console fait elle-même le HTTPS sur un second port, ouvert à l'extérieur :
// YAX_SAAS_HTTPS_PORT, YAX_SAAS_CERT (chaîne complète), YAX_SAAS_CLE, YAX_SAAS_HTTPS_ADRESSE (0.0.0.0)
// Le certificat est lu au démarrage : relancer la console après un renouvellement.
// Installation, premier compte et relais : docs/refonte/CONSOLE_SAAS.md
const http = require('http');
const https = require('https');
const net = require('net');
const path = require('path');
const fs = require('fs');
const { creerConsole, PAGES } = require('./console');

const arreter = (message) => { console.error(message); process.exit(1); };
const port = Number(process.env.YAX_SAAS_PORT || 4000), adresse = process.env.YAX_SAAS_ADRESSE || '127.0.0.1';
const dossier = path.resolve(process.env.YAX_SAAS_DONNEES || path.join(__dirname, 'data'));
const relais = (process.env.YAX_SAAS_RELAIS || '127.0.0.1,::1').split(',').map((x) => x.trim()).filter(Boolean);
if (!Number.isInteger(port) || port < 1 || port > 65535) arreter('YAX_SAAS_PORT : un nombre de 1 à 65535.');
if (relais.some((x) => !net.isIP(x))) arreter('YAX_SAAS_RELAIS : des adresses IP séparées par des virgules.');

let app;
try { app = creerConsole({ dossier, relais }); } catch (e) { arreter(e.message); }

const regler = (s, p, variable) => {
  s.headersTimeout = 10000;
  s.requestTimeout = 30000;
  s.on('error', (e) => arreter(e.code === 'EADDRINUSE' ? `Le port ${p} est déjà pris : une autre console tourne peut-être déjà (${variable} pour en changer).` : e.message));
  return s;
};

// HTTPS demandé mais incomplet ou illisible : la console ne démarre pas, plutôt que de rester fermée à l'extérieur sans le dire
let securise = null;
const portHttps = Number(process.env.YAX_SAAS_HTTPS_PORT || 0), adresseHttps = process.env.YAX_SAAS_HTTPS_ADRESSE || '0.0.0.0';
if (process.env.YAX_SAAS_HTTPS_PORT) {
  if (!Number.isInteger(portHttps) || portHttps < 1 || portHttps > 65535 || portHttps === port) arreter('YAX_SAAS_HTTPS_PORT : un nombre de 1 à 65535, différent de YAX_SAAS_PORT.');
  try {
    securise = https.createServer({ cert: fs.readFileSync(process.env.YAX_SAAS_CERT), key: fs.readFileSync(process.env.YAX_SAAS_CLE) }, app.gerer);
  } catch (e) { arreter(`Certificat illisible (YAX_SAAS_CERT, YAX_SAAS_CLE) : ${e.code || e.message}`); }
  regler(securise, portHttps, 'YAX_SAAS_HTTPS_PORT').listen(portHttps, adresseHttps, () => console.log(`Console SaaS en HTTPS : port ${portHttps}`));
}

const serveur = regler(http.createServer(app.gerer), port, 'YAX_SAAS_PORT');
serveur.listen(port, adresse, () => {
  console.log(`Console SaaS : http://${net.isIPv6(adresse) ? `[${adresse}]` : adresse}:${port}`);
  console.log(`Données : ${dossier}`);
  if (!app.comptes.configured) console.log('Aucun compte : ouvrez cette adresse sur ce serveur pour créer le premier.');
  if (!fs.existsSync(path.join(PAGES, 'index.html'))) console.log('Écrans absents : lancez « npm run build:console » dans le dossier frontend.');
});

let fini = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  if (fini) return;
  fini = true;
  app.fermer();
  securise?.close();
  securise?.closeAllConnections();
  serveur.close(() => process.exit(0));
  serveur.closeAllConnections();
});
