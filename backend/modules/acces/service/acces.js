'use strict';
// Contrôle d'accès
const { AccessManager } = require('./access-manager');
const { Attendance } = require('./pointage');
const { PhotoLinks } = require('./photo-mobile');
const { checkWeek } = require('../../energie/service/calendrier');
const { MAIN } = require('../../sites/service/sites-locaux');

exports.demarrer = (app) => {
// ---------- Contrôle d'accès (terminaux biométriques, base des utilisateurs) ----------
app.access = new AccessManager({
  config: app.config, save: app.saveConfig, logEvent: app.logEvent, dataDir: app.DATA_DIR, port: Number(process.env.PORT) || app.config.port || 3000, onEvent: (t, e) => { app.attendance?.record(e); app.scenarios?.onAccess(t, e); },
  isTaken: (id) => app.devices.has(id) || app.cameras.has(id) || app.alarms.has(id),
  onRemoveUser: (id) => app.attendance.forget(id)
});
app.photoLinks = new PhotoLinks();
app.attendance = new Attendance({
  config: app.config, save: app.saveConfig, dataDir: app.DATA_DIR,
  calendar: (site) => app.localSites.calendar(site || MAIN),
  siteOf: (terminalId) => app.access.terminals.get(terminalId)?.cfg.site || MAIN,
  users: () => app.access.vault.users,
  checkWeek // horaires de pointage : une journée ne passe pas minuit (pas de plage de nuit)
});
// Passages déjà au journal (mise à jour depuis une version sans pointage)
for (const e of app.access.journal) app.attendance.record(e);
// Rapport du contrôle d'accès sur N jours : PDF, ou classeur du journal précédé d'une synthèse
app.accessReport = function accessReport(days, format, now = Date.now()) {
  const rapport = require('./rapport-acces'), since = now - days * 86400000, site = app.siteIdentity(null);
  const siteOf = (e) => app.access.terminals.get(e.terminal)?.cfg.site || MAIN;
  const d = rapport.collect(app.access.rowsSince(since), { since, now, offHours: (e) => app.isOffHours(e.ts, siteOf(e)) });
  if (format === 'pdf') return { buffer: rapport.buildPdf(d, site) };
  return { buffer: app.access.exportWorkbook(days, rapport.sheets(d, site)) };
};
};
