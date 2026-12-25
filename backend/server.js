#!/usr/bin/env node
// Yaxaanaal : assemblage de la passerelle. Chaque module est découpé en couches :
//   controller/ (HTTP et droits) → service/ (règles métier) → repository/ (données) et adapter/ (appareils).
// Les parties partagent un seul objet « app ». Les fonctions sont posées d'abord, puis chaque partie démarre dans l'ordre.
'use strict';

const path = require('path');
const depot = require('./core/repository/stockage');

const app = { RACINE: __dirname };
const charger = () => [
  require('./core/service/amorcage'),
  require('./core/service/journal'),
  require('./modules/sites/service/sites-appareils'),
  require('./modules/energie/service/horaires'),
  require('./modules/energie/service/liaisons'),
  require('./modules/energie/service/releves'),
  require('./modules/energie/service/capteurs-releves'),
  require('./modules/recherche/service/recherche'),
  require('./modules/video/service/boitiers'),
  require('./modules/energie/service/compteurs-releves'),
  require('./modules/video/service/cameras'),
  require('./modules/alarme/service/alarmes'),
  require('./modules/alarme/service/intrusions'),
  require('./modules/acces/service/acces'),
  require('./modules/comptes/service/comptes'),
  require('./modules/comptes/service/acces-internet'),
  require('./modules/comptes/service/acces-sites'),
  require('./modules/jumeau/service/jumeaux'),
  require('./modules/alertes/service/envoi'),
  require('./modules/energie/service/solaire'),
  require('./modules/energie/service/graphique'),
  require('./modules/alertes/service/scenarios-moteur'),
  require('./modules/alertes/service/lecture-journal'),
  require('./modules/alertes/service/scenes'),
  require('./modules/energie/service/programmation'),
  require('./modules/systeme/service/sauvegarde-auto'),
  require('./modules/systeme/service/surveillance'),
  require('./modules/systeme/service/abonnement'),
  require('./modules/systeme/service/interventions'),
  require('./modules/systeme/service/diagnostic-site'),
  require('./modules/sites/service/liaison-sites'),
  require('./modules/systeme/service/relance'),
  require('./modules/energie/service/bilans'),
  require('./modules/alertes/service/rapports-programmes'),
  require('./core/service/reseau-acces'),
  require('./modules/video/service/vues'),
  require('./modules/video/service/image'),
  require('./modules/video/service/commandes'),
  require('./modules/video/service/detection'),
  require('./modules/energie/service/statistiques'),
  require('./modules/energie/service/protection'),
  require('./modules/energie/service/equipements'),
  require('./modules/alertes/service/liste'),
  require('./modules/energie/service/export'),
  require('./core/controller/http'),
  require('./modules/sites/service/reglages'),
  require('./core/controller/routeur'),
  require('./core/controller/serveur')
];

// En mode base de données, les données sont chargées avant que les modules démarrent
depot.initialiser(process.env.YAX_CONFIG || path.join(__dirname, 'config.json'), () => {
  const parties = charger();
  for (const p of parties) p.fonctions?.(app);
  for (const p of parties) p.demarrer?.(app);
});
