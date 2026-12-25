'use strict';
// Scénarios entre modules
const path = require('path');
const { ScenarioEngine } = require('./scenarios');
const { MAIN: MAIN_SITE } = require('../../sites/service/sites-locaux');

exports.fonctions = (app) => {
// ---------- Scénarios entre modules (lib/scenarios.js) ----------
// Commande d'un relais par un scénario, une scène ou le redémarrage échelonné : le journal nomme la raison (pollDevice), et l'auteur
// quand quelqu'un l'a demandée (who)
app.switchDevice = async function switchDevice(dev, on, label, origin = 'scenario', who = '') {
  if (!on) app.refuseAutoOff(dev); // équipement protégé (protection.js)
  dev.pendingBy = { who, label, origin, at: Date.now() };
  await dev.client.setSwitch(dev.cfg.switchId ?? 0, on);
  await app.pollDevice(dev);
};
};

exports.demarrer = (app) => {
;
app.scenarios = new ScenarioEngine({ config: app.config, save: app.saveConfig, logEvent: app.logEvent, stateFile: path.join(app.DATA_DIR, 'scenarios.json'),
  isOffHours: (ts, id) => app.isOffHours(ts, id ? app.siteOfId(id) : MAIN_SITE), // horaires du site de la centrale ou du terminal
  offHoursFor: (dev, ts) => app.deviceOffHours(dev.cfg, ts),
  devices: () => app.devices, hasRelay: app.hasRelay, switchDevice: app.switchDevice, cameras: () => app.cameras, snapshot: app.cameraSnapshot, notifier: app.notifier,
  alarms: () => app.alarms.list(), terminals: () => [...app.access.terminals.values()].map((t) => ({ id: t.cfg.id, name: t.cfg.name })),
  typeLabels: app.TYPE_LABEL, sensors: () => app.sensors, siteOf: (cam) => app.localSites.of(cam.cfg) });
app.scenarios.recentCameras = () => app.intrusions?.recentCameras();
app.scenarios.start();
};
