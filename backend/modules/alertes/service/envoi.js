'use strict';
// Alertes envoyées par Telegram et e-mail
const path = require('path');
const { Notifier } = require('./notifications');

exports.demarrer = (app) => {
;

// ---------- Alertes envoyées hors de l'écran (Telegram, e-mail) ----------
// Module d'une alerte, pour le choix de chaque destinataire
app.moduleOf = (id) => (app.devices.has(id) || id === 'courant' || String(id).startsWith('objectif:') || app.sensors?.has(id) || app.meters?.has(id) ? 'energie' : app.cameras.has(id) ? 'video' : app.alarms.has(id) ? 'alarme'
  : app.access.has(id) || String(id).startsWith('zk-') ? 'acces' : '');
// Alertes des autres sites (console centrale) : seulement pour les destinataires qui ont coché « Alertes des autres sites »
app.notifier = new Notifier({ config: app.config, save: app.saveConfig, logEvent: app.logEvent, moduleOf: app.moduleOf, getAlerts: () => [...app.alerts(false), ...(app.sites ? app.sites.notifyAlerts() : [])], // jamais de nom de personne
  stateFile: path.join(app.DATA_DIR, 'notifications.json'), siteIds: () => app.localSites.list().map((x) => x.id), siteName: () => (app.localSites.multi ? app.localSites.list().map((x) => x.name).join(', ') : app.config.siteName) });
app.notifier.start();
};
