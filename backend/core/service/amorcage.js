'use strict';
// Configuration, emplacements et état partagé au démarrage
const fs = require('fs');
const path = require('path');
const { MeasurementStore } = require('../../modules/energie/repository/mesures-store');
const { applyPending } = require('../../modules/systeme/service/sauvegarde');
const depot = require('../repository/stockage');

exports.fonctions = (app) => {
app.hostedOff = function hostedOff(parts) {
  if (app.HOSTED_OFF[parts[1]]) return `${app.HOSTED_OFF[parts[1]]} demande un boîtier sur le site : indisponible sur un serveur en ligne`;
  if (parts[1] === 'devices' && (parts[2] === 'discover' || parts[3] === 'address')) {
    return "La recherche sur le réseau et l'adresse d'un module du réseau local demandent un boîtier sur le site : indisponibles sur un serveur en ligne";
  }
  return null;
};
 // id -> { cfg, client, info, status, online, lastError, lastSeen }

// Écriture sûre : une coupure de courant pendant l'enregistrement ne laisse jamais un config.json tronqué (lib/fichiers.js)
app.saveConfig = function saveConfig() { depot.ecrire(app.CONFIG_PATH, JSON.stringify(app.config, null, 2), { mode: 0o600 }); };
};

exports.demarrer = (app) => {
app.CONFIG_PATH = process.env.YAX_CONFIG || path.join(app.RACINE, 'config.json');
// Pages du front, dans leur dossier à part (YAX_FRONT : autre emplacement)
app.PUBLIC_DIR = process.env.YAX_FRONT || path.join(app.RACINE, '..', 'frontend', 'pages');
app.DIST_DIR = process.env.YAX_FRONT ? null : path.join(app.RACINE, '..', 'frontend', 'dist');
// Restauration d'une sauvegarde (lib/sauvegarde.js) : déposée par la passerelle avant son redémarrage, posée ici avant toute
// lecture de la configuration et des données (aucune écriture ne peut la défaire). Échec : rien n'est changé.
app.restoredAtStart = depot.restaurationFaite() ?? (() => {
  let c = {};
  try { c = JSON.parse(fs.readFileSync(app.CONFIG_PATH, 'utf8')); } catch { /* lu plus bas, erreur affichée là */ }
  try { return applyPending({ configPath: app.CONFIG_PATH, dataDir: path.resolve(path.dirname(app.CONFIG_PATH), c.dataDir || 'data') }); }
  catch (e) { return { ok: false, error: e.message }; }
})();
if (app.restoredAtStart) console.log(app.restoredAtStart.ok ? `Sauvegarde restaurée (données précédentes gardées dans data/${app.restoredAtStart.safety})` : `Restauration impossible, rien n'a été changé : ${app.restoredAtStart.error}`);
app.config = JSON.parse(depot.lire(app.CONFIG_PATH, 'utf8'));
app.config.occupancy = app.config.occupancy || { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] };
app.config.devices = app.config.devices || [];
app.config.cameras = app.config.cameras || [];
app.config.links = app.config.links || [];
app.config.meters = app.config.meters || []; // compteurs généraux, à part des équipements
 // modules raccordés par Internet (lib/liens.js) : empreintes des jetons, jamais les jetons
// Serveur en ligne (config.hosted, posé par deploiement/installer-serveur.sh ; formule « modules raccordés par Internet ») :
// caméras, centrales et terminaux passent par un boîtier de site. La recherche sur le réseau et les modules du réseau
// local n'y sont pas pris en charge (<html data-hosted>).
app.HOSTED = app.config.hosted === true;
app.HOSTED_OFF = {}; // caméras, alarme et contrôle d'accès passent par un boîtier de site
;
app.BUCKET_MIN = app.config.bucketMinutes || 5;
app.DATA_DIR = path.resolve(path.dirname(app.CONFIG_PATH), app.config.dataDir || 'data');
app.store = new MeasurementStore({ dataDir: app.DATA_DIR, bucketMinutes: app.BUCKET_MIN, retentionDays: app.config.retentionDays || 30 });
app.TYPE_LABEL = { light: 'Éclairage', ac: 'Climatiseur', outlet: 'Prise', heater: 'Chauffe-eau', pump: 'Pompe', other: 'Autre' };
app.SOURCE_LABEL = {
  button: 'interrupteur mural', switch: 'interrupteur mural', input: 'interrupteur mural', SHC: 'interrupteur mural',
  HTTP_in: 'back-office Yaxaanaal', WSS_out: 'Yaxaanaal par Internet', WS_in: 'application du fabricant (réseau local)', cloud: 'application du fabricant',
  // loopback : appel du module à lui-même, relevé le 11 déc. 2026 sur un Mini 1PM Gen3 (2.2.1) pour un arrêt parti d'un de ses
  // plannings (Schedule) ; un script du module note sans doute la même source
  timer: 'minuterie', schedule: 'programmation du module', init: 'démarrage du module', loopback: 'programmation ou script du module'
};
app.devices = new Map();
};
