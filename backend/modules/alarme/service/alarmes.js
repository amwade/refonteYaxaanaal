'use strict';
// Centrales d'alarme
const { AlarmManager } = require('./alarm-manager');

exports.demarrer = (app) => {
// ---------- Centrales d'alarme ----------
app.alarms = new AlarmManager({
  config: app.config, save: app.saveConfig, logEvent: app.logEvent, pollSeconds: app.config.alarmPollSeconds || 3, onChange: (ev) => { app.intrusions?.onAlarm(ev); app.scenarios?.onAlarm(ev); }, // le lien de zone d'abord : il pose les caméras déjà prises
  isTaken: (id) => app.devices.has(id) || app.cameras.has(id) || app.access.has(id)
});
};
