'use strict';
// Hors horaires : depuis quand un équipement marche en dehors des heures d'ouverture

exports.fonctions = (app) => {
;
// Hors horaires pour un équipement : ses horaires propres s'il en a (planning « custom »), sinon ceux de son site.
// Alertes et scénarios seulement ; les économies restent comptées sur les horaires du site (estimation prudente).
// Un équipement protégé marche en continu : jamais « hors horaires »
app.deviceOffHours = function deviceOffHours(cfg, ts) { if (cfg.guard) return false; const own = app.plannings ? app.plannings.ownHours(cfg, ts) : null; return own === null ? (app.isOffHours(ts, app.localSites.of(cfg)) || Boolean(app.plannings?.inPause(cfg, ts))) : !own; };
;
// Dernier passage du relais à l'état donné, lue dans le journal (premier relevé après un démarrage) ; null si le
// journal ne la connaît pas ou dit l'inverse (changement pendant que la passerelle était arrêtée)
app.lastSwitch = function lastSwitch(id, on) {
  for (let i = app.events.length - 1; i >= 0; i--) {
    const e = app.events[i];
    if (e.deviceId === id && (e.kind === 'on' || e.kind === 'off')) return e.kind === (on ? 'on' : 'off') ? e : null;
  }
  return null;
};
app.lastSwitchTs = (id, on) => app.lastSwitch(id, on)?.ts ?? null;
;
// Début de la période hors horaires en cours pour un équipement (« en marche hors horaires depuis 18:30 »), jamais avant
// `floor` (allumé plus tard : on renvoie alors `floor` tel quel) ni plus de 7 jours en arrière. Pas de 15 min, puis minute
// par minute ; les plages sont à la minute, la fermeture est donc la minute qui suit le dernier instant ouvert trouvé.
app.offHoursSince = function offHoursSince(cfg, now, floor) {
  const min = Math.max(floor || 0, now - 7 * 86400000), STEP = 15 * 60000;
  let t = now;
  while (t - STEP > min && app.deviceOffHours(cfg, t - STEP)) t -= STEP;
  for (let x = t - 60000; ; x -= 60000) {
    if (x <= min) return min;
    if (x <= t - STEP || !app.deviceOffHours(cfg, x)) return Math.floor(x / 60000) * 60000 + 60000;
  }
};
;
// Heure d'allumage inconnue : la fermeture ne compte que si elle a eu lieu après le premier relevé « en marche » de la
// passerelle (sinon l'équipement a pu être allumé plus tard) ; null plutôt qu'une heure inventée
app.deviceOffSince = function deviceOffSince(dev, cfg, now) {
  const floor = dev.stateSince ?? dev.seenSince;
  if (!floor) return null;
  const t = app.offHoursSince(cfg, now, floor);
  return dev.stateSince == null && t <= floor ? null : t;
};
};

exports.demarrer = (app) => {
;
app.startOfDay = (offsetDays = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offsetDays); return d.getTime(); };
};
