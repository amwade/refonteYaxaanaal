#!/usr/bin/env node
// Code de mise en service du boîtier (premier compte du back-office depuis un poste du réseau local), sur le PC de la passerelle :
//   node tools/mise-en-service.js            affiche le code (le crée s'il n'existe pas et qu'aucun compte n'existe)
//   node tools/mise-en-service.js nouveau    tire un nouveau code (l'ancien ne vaut plus), même passerelle en marche
// YAX_CONFIG : autre fichier de configuration, comme pour server.js. Le script d'installation l'utilise pour l'étiquette.
'use strict';
const fs = require('fs');
const path = require('path');
const { SetupCode, formatSetupCode } = require('../modules/comptes/service/mise-en-service');

const depot = require('../core/repository/stockage');

const CONFIG_PATH = process.env.YAX_CONFIG || path.join(__dirname, '..', 'config.json');
const fail = (msg) => { console.error(msg); process.exit(1); };

depot.initialiser(CONFIG_PATH, () => {
let config = {};
try { config = JSON.parse(depot.lire(CONFIG_PATH, 'utf8')); } catch (e) { fail(`Configuration illisible (${CONFIG_PATH}) : ${e.message}`); }
const dataDir = path.resolve(path.dirname(CONFIG_PATH), config.dataDir || 'data');
let accounts = 0;
try { accounts = (JSON.parse(depot.lire(path.join(dataDir, 'comptes.json'), 'utf8')).accounts || []).length; } catch { /* aucun compte */ }
const cmd = process.argv[2] || 'afficher';
if (!['afficher', 'nouveau'].includes(cmd)) fail('Usage : node tools/mise-en-service.js [afficher|nouveau]');
if (accounts) {
  console.log(`La passerelle a déjà ${accounts} compte${accounts > 1 ? 's' : ''} : le code de mise en service ne sert plus.`);
  console.log("Mot de passe perdu : « Mot de passe oublié » sur la page de connexion, ou un autre administrateur (Administration → Utilisateurs et rôles).");
  return process.exit(0);
}
const sc = new SetupCode({ dataDir });
const code = cmd === 'nouveau' ? sc.renew() : sc.ensure();
console.log(`Code de mise en service : ${formatSetupCode(code)}`);
console.log(`À saisir sur la page de connexion (http://<adresse de la passerelle>:${config.port || 3000}/connexion), depuis un poste du réseau local du site.`);
depot.fermer(() => {});
});
