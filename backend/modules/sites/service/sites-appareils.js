'use strict';
// Calendrier du site et rattachement des appareils aux sites
const { Calendar } = require('../../energie/service/calendrier');
const { LocalSites, MAIN: MAIN_SITE } = require('./sites-locaux');

exports.fonctions = (app) => {
app.isOffHours = function isOffHours(ts, site = MAIN_SITE) { return app.localSites.calendar(site).isOffHours(ts); };
;
// Configuration d'un appareil d'après son identifiant (module, capteur, caméra, centrale, terminal), pour connaître son site
app.cfgOfId = function cfgOfId(id) {
  return app.devices.get(id)?.cfg || (app.config.sensors || []).find((x) => x.id === id) || (app.config.cameras || []).find((x) => x.id === id)
    || (app.config.alarms || []).find((x) => x.id === id) || (app.config.accessTerminals || []).find((x) => x.id === id) || (app.config.meters || []).find((x) => x.id === id) || null;
};
// Configurations d'un appareil (objet vivant et entrée de config.json, s'ils diffèrent) : pour changer son site
app.siteTargets = function siteTargets(id) {
  const pick = (list) => (Array.isArray(list) ? list.filter((x) => x.id === id) : []);
  return [...new Set([app.devices.get(id)?.cfg, app.cameras.get(id)?.cfg, app.alarms?.alarms?.get(id)?.cfg, app.access?.terminals?.get(id)?.cfg,
    ...pick(app.config.devices), ...pick(app.config.cameras), ...pick(app.config.alarms), ...pick(app.config.accessTerminals), ...pick(app.config.sensors), ...pick(app.config.meters)].filter(Boolean))];
};
;
// site : identifiant vérifié par localSites.check() (null = premier site)
app.setSite = function setSite(id, site) {
  const list = app.siteTargets(id);
  for (const c of list) { if (site) c.site = site; else delete c.site; }
  return list.length > 0;
};
;
// Tous les appareils de la passerelle, avec leur site (rattachement en groupe, retrait d'un site)
app.siteItems = function siteItems() {
  const one = (kind, kindLabel, c, extra = {}) => ({ id: c.id, kind, kindLabel, name: c.name, building: c.building || '', room: c.room || c.location || '', site: app.localSites.of(c), ...extra });
  return [
    ...app.config.devices.map((c) => one('device', app.TYPE_LABEL[c.type] || app.TYPE_LABEL.other, c)),
    ...(app.config.sensors || []).map((c) => one('sensor', 'Capteur', c)),
    ...(app.config.cameras || []).map((c) => one('camera', 'Caméra', c)),
    ...(app.config.alarms || []).map((c) => one('alarm', "Centrale d'alarme", c)),
    ...(app.config.accessTerminals || []).map((c) => one('terminal', "Terminal d'accès", c)),
    ...(app.config.meters || []).map((c) => one('meter', 'Compteur général', c))
  ];
};
};

exports.demarrer = (app) => {
;

// ---------- Horaires d'occupation : calendrier du site (lib/calendrier.js) ----------
// Horaires par jour de la semaine, jours fériés, périodes particulières (ramadan, vacances). Ancienne config (occupancy) convertie.
app.hm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
app.calendar = new Calendar(app.config);
if (!Array.isArray(app.config.calendar?.week)) { delete app.config.calendar; app.calendar.invalidate(); app.saveConfig(); }
else app.calendar.invalidate();
if (app.calendar.prune()) app.saveConfig();
// Sites de cette passerelle (lib/sites-locaux.js) : chacun ses horaires et son tarif ; un appareil sans site suit le premier
app.localSites = new LocalSites({ config: app.config, calendar: app.calendar });
for (const x of app.localSites.extra) if (app.localSites.calendar(x.id).prune()) app.saveConfig();
;
app.siteOfId = (id) => app.localSites.of(app.cfgOfId(id));
};
