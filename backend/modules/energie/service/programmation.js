'use strict';
// Plannings et arrêts copiés dans les modules
const path = require('path');
const { PlanningEngine } = require('./plannings');
const { ModuleOffs } = require('./arrets-module');

exports.demarrer = (app) => {
// ---------- Plannings hebdomadaires et arrêt quotidien (lib/plannings.js) ----------
app.plannings = new PlanningEngine({ calendar: app.calendar, calendarOf: (cfg) => app.localSites.calendar(app.localSites.of(cfg)), devices: () => app.devices, hasRelay: app.hasRelay, command: app.switchDevice, logEvent: app.logEvent, file: path.join(app.DATA_DIR, 'plannings.json') });
app.plannings.start();
// Arrêts des plannings copiés dans les modules (case cochée par l'utilisateur pour l'équipement) : ils partent même sans la
// passerelle (Internet coupé, PC arrêté ou en veille)
app.moduleOffs = new ModuleOffs({ devices: () => app.devices, plannings: app.plannings, hasRelay: app.hasSwitch, save: app.saveConfig, logEvent: app.logEvent });
app.moduleOffs.start();
};
