#!/usr/bin/env node
'use strict';
// Console de l'éditeur (Super Admin SaaS). Programme à part de la passerelle des clients : autre processus, autre port,
// autres comptes, autres données. La passerelle ne la charge jamais et ne sert jamais ses pages.
//   node backend/saas/serveur.js
// YAX_SAAS_PORT      port d'écoute (4000)
// YAX_SAAS_ADRESSE   adresse d'écoute (127.0.0.1) ; le HTTPS est fait par un relais placé devant
// YAX_SAAS_DONNEES   dossier des données (backend/saas/data)
// YAX_SAAS_RELAIS    adresses du relais HTTPS, séparées par des virgules (127.0.0.1,::1)
// Installation, premier compte et relais : docs/refonte/CONSOLE_SAAS.md
const http = require('http');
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

const serveur = http.createServer(app.gerer);
serveur.headersTimeout = 10000;
serveur.requestTimeout = 30000;
serveur.on('error', (e) => arreter(e.code === 'EADDRINUSE' ? `Le port ${port} est déjà pris : une autre console tourne peut-être déjà (YAX_SAAS_PORT pour en changer).` : e.message));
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
  serveur.close(() => process.exit(0));
  serveur.closeAllConnections();
});
