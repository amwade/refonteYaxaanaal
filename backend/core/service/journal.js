'use strict';
// Journal d'événements de la passerelle
const depot = require('../repository/stockage');
const fs = require('fs');
const path = require('path');

exports.fonctions = (app) => {
 // capteurs Bluetooth relayés par les modules (créés plus bas)
// by : auteur d'une action du back-office (« Nom · poste … »), jamais montré sur le front
app.logEvent = function logEvent(deviceId, kind, text, detail = '', by = '') {
  const e = { ts: Date.now(), deviceId, kind, text, detail };
  if (by) e.by = by;
  app.events.push(e);
  if (app.events.length > 500) app.events = app.events.slice(-500);
  try { depot.ajouter(app.EVENTS_FILE, JSON.stringify(e) + '\n'); } catch { /* disque plein ou lecture seule */ }
  if (kind === 'alarm') app.notifier?.kick(); // intrusion, porte forcée : envoi sans attendre le prochain passage (5 s)
};
};

exports.demarrer = (app) => {
;

// ---------- Journal d'événements (persisté) ----------
app.EVENTS_FILE = path.join(app.DATA_DIR, 'events.jsonl');
app.events = [];
try {
  app.events = depot.lireLignes(app.EVENTS_FILE).slice(-500);
} catch { /* pas encore de journal */ }
app.notifier = null;
 // envoi des alertes par Telegram et e-mail (créé plus bas)
app.scenarios = null;
 // scénarios entre modules (créés plus bas)
app.economies = null;
 // économies des coupures et bilan mensuel (créés plus bas)
app.power = null;
 // coupures de courant, tension, redémarrage échelonné (créé plus bas)
app.plannings = null;
 // plannings hebdomadaires des équipements et arrêt quotidien (créés plus bas)
app.moduleOffs = null;
 // arrêts copiés dans les modules (lib/arrets-module.js, créés plus bas)
app.backup = null;
 // sauvegardes chiffrées et restauration (créé plus bas)
app.sites = null;
 // console centrale : sites inscrits ici (créée plus bas)
app.link = null;
 // rattachement de ce site à une console centrale (créé plus bas)
app.sensors = null;
};
