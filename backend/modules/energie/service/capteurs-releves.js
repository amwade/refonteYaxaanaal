'use strict';
// Capteurs relayés par les modules
const { SensorManager } = require('./capteurs');

exports.fonctions = (app) => {
// ---------- Capteurs Bluetooth relayés par les modules (lib/capteurs.js) ----------
// Un élément par module (adresse) : un 2PM relaie ses capteurs une seule fois, nommé d'après ses équipements
app.sensorModules = function sensorModules() {
  const m = new Map();
  for (const d of app.devices.values()) {
    if (!m.has(d.cfg.host)) m.set(d.cfg.host, { host: d.cfg.host, client: d.client, online: false, names: [] });
    const x = m.get(d.cfg.host);
    x.online = x.online || Boolean(d.online);
    x.names.push(d.cfg.name);
  }
  return [...m.values()].map(({ names, ...x }) => ({ ...x, name: names.join(', ') }));
};
};

exports.demarrer = (app) => {
;
app.sensors = new SensorManager({ config: app.config, save: app.saveConfig, dataDir: app.DATA_DIR, bucketMinutes: app.BUCKET_MIN, retentionDays: app.config.retentionDays || 30,
  logEvent: app.logEvent, modules: app.sensorModules, taken: (id) => app.devices.has(id) || app.cameras.has(id) || app.alarms.has(id) || app.access.has(id) });
app.sensors.onUpdate = (cfg) => app.scenarios?.onSensor(cfg); // scénarios déclenchés par un capteur
app.pollAll();
setInterval(app.pollAll, app.pollMs);
};
