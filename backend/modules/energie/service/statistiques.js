'use strict';
// Profil du jour et statistiques par équipement

exports.fonctions = (app) => {
;

// ---------- Calculs ----------
// Profil du jour (bandeau de la supervision, affichage mural) : énergie heure par heure et sa part hors horaires (même règle
// que offHoursTodayWh : horaires de l'équipement, tranches au-dessus du seuil de marche), pointe sur 5 min (somme des
// puissances moyennes d'une même tranche), comparaison avec le même jour de la semaine précédente à la même heure.
// La comparaison n'est donnée que si chaque équipement mesuré aujourd'hui l'était aussi ce jour-là (80 % des tranches) :
// sinon l'écart viendrait d'un équipement ajouté ou d'une passerelle arrêtée, pas de la consommation.
// site : équipements d'un site seulement (null : tous)
app.energyToday = function energyToday(now = Date.now(), site = null) {
  const mid = app.startOfDay(0), slot = app.BUCKET_MIN * 60000, week = 7 * 86400000;
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, wh: 0, offWh: 0, n: 0 }));
  const sums = new Map();
  const slots = Math.floor((now - mid) / slot); // tranches terminées depuis minuit
  let cur = 0, prev = 0, compared = 0, missing = 0;
  for (const dev of app.devices.values()) {
    const cfg = dev.cfg, thr = cfg.onThresholdW ?? 3;
    if (site != null && app.localSites.of(cfg) !== site) continue;
    const today = app.store.history(cfg.id, mid);
    for (const b of today) {
      const x = hours[new Date(b.ts).getHours()], e = b.energyWh || 0;
      x.wh += e; x.n += 1;
      if ((b.avgPower || 0) >= thr && app.deviceOffHours(cfg, b.ts + slot / 2)) x.offWh += e;
      sums.set(b.ts, (sums.get(b.ts) || 0) + (b.avgPower || 0));
    }
    if (slots < 12) continue; // moins d'une heure écoulée : comparaison sans intérêt
    const done = today.filter((b) => !b.partial);
    if (done.length < slots * 0.8) continue;
    const before = app.store.history(cfg.id, mid - week).filter((b) => b.ts < now - week);
    if (before.length < slots * 0.8) { missing += 1; continue; }
    compared += 1;
    cur += today.filter((b) => b.ts < now).reduce((a, b) => a + (b.energyWh || 0), 0);
    prev += before.reduce((a, b) => a + (b.energyWh || 0), 0);
  }
  let peak = null;
  for (const [ts, w] of sums) if (!peak || w > peak.w) peak = { w, ts };
  const total = hours.reduce((a, x) => a + x.wh, 0), off = hours.reduce((a, x) => a + x.offWh, 0);
  return {
    hours: hours.map(({ h, wh, offWh, n }) => ({ h, wh: app.round(wh), offWh: app.round(Math.min(offWh, wh)), measured: n > 0 })),
    wh: app.round(total), offWh: app.round(off),
    peak: peak && peak.w > 0 ? { w: app.round(peak.w), ts: peak.ts } : null,
    compare: compared && !missing && prev >= 50 ? { wh: app.round(cur), prevWh: app.round(prev), pct: Math.round(((cur - prev) / prev) * 100) } : null
  };
};
 // site → { at, body }

app.deviceStats = function deviceStats(id) {
  const onThreshold = app.devices.get(id)?.cfg.onThresholdW ?? 3;
  const now = Date.now();
  const today = app.store.history(id, app.startOfDay(0));
  const yesterday = app.store.history(id, app.startOfDay(-1)).filter((b) => b.ts < app.startOfDay(0));
  const sum = (rows) => rows.reduce((a, b) => a + (b.energyWh || 0), 0);
  const onMin = (rows) => Math.round(rows.filter((b) => (b.avgPower || 0) >= onThreshold)
    .reduce((a, b) => a + (b.partial ? Math.min(app.BUCKET_MIN, (now - b.ts) / 60000) : app.BUCKET_MIN), 0));
  const cfg = app.devices.get(id)?.cfg || { id };
  const off = (rows) => rows.filter((b) => app.deviceOffHours(cfg, b.ts + (app.BUCKET_MIN * 60000) / 2));
  const last24 = app.store.history(id, now - 24 * 3600000);
  return {
    todayWh: sum(today),
    yesterdaySameTimeWh: sum(yesterday.filter((b) => b.ts <= now - 24 * 3600000)),
    yesterdayWh: sum(yesterday),
    onMinutesToday: onMin(today),
    offHours24hWh: sum(off(last24).filter((b) => (b.avgPower || 0) >= onThreshold)),
    offHours24hMin: onMin(off(last24)),
    offHoursTodayWh: sum(off(today).filter((b) => (b.avgPower || 0) >= onThreshold))
  };
};
};

exports.demarrer = (app) => {
;
app.energyCache = new Map();
app.historyCache = new Map(); // « période|site » → historique, 60 s
;

app.round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
app.nfr = (x) => Number(x).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
};
