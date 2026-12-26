'use strict';
// Compteurs généraux : accès au module (réseau local, boîtier de site ou liaison par Internet) et relevés
const { ShellyClient } = require('../adapter/shelly');
const { PROTOCOL: LOCAL_KEY, LocalKeyClient } = require('../adapter/cle-locale');
const { PROTOCOL: ONLINE, CENTRES, OnlineClient } = require('../adapter/service-en-ligne');
const { Meters, DEFAULTS, peakShare } = require('./compteurs');
const donnees = require('./compteur-export');
const { entry } = require('./tarifs');
const { MODELS } = require('../../recherche/adapter/decouverte-appareils');

const DAY_MS = 86400000;
// Consommation mesurée d'un site, pour le prix du kWh de son abonnement : compteur général (mois en cours et mois précédent,
// part en pointe) ; sans compteur, part en pointe d'après les équipements des 30 derniers jours. Gardée 5 minutes.
function measureCache(app) {
  const cache = new Map();
  const read = (site, now) => {
    const d = new Date(now), month = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), prev = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
    const meter = app.meters.list().find((m) => app.localSites.of(m) === site);
    if (meter) {
      const live = app.meters.get(meter.id), cur = app.meters.period(live, month, now + 1, now), last = app.meters.period(live, prev, month, now);
      const both = cur.kwh + last.kwh;
      return { monthKwh: cur.coverage ? cur.kwh : null, prevKwh: last.coverage >= 80 ? last.kwh : null,
        peakShare: both > 1 ? (cur.peakKwh + last.peakKwh) / both : null };
    }
    let wh = 0, peak = 0;
    for (const dev of app.devices.values()) {
      if (app.localSites.of(dev.cfg) !== site) continue;
      for (const b of app.store.history(dev.cfg.id, now - 30 * DAY_MS)) {
        const e = b.energyWh || 0;
        wh += e; peak += e * peakShare(b.ts, b.ts + app.BUCKET_MIN * 60000, DEFAULTS);
      }
    }
    return { peakShare: wh > 0 ? peak / wh : null };
  };
  return (site) => {
    const now = Date.now(), hit = cache.get(site);
    if (hit && now - hit.at < 300000) return hit.value;
    const value = read(site, now);
    cache.set(site, { at: now, value });
    return value;
  };
}

exports.fonctions = (app) => {
app.meterClient = (cfg) => (app.isLink(cfg.host) ? app.liens.client(app.linkIdOf(cfg.host))
  : cfg.protocol === LOCAL_KEY ? new LocalKeyClient({ host: cfg.host, key: cfg.password, deviceId: cfg.deviceId, version: cfg.version, profile: cfg.profile, via: cfg.via })
  : cfg.protocol === ONLINE ? new OnlineClient({ centre: cfg.centre, accessId: cfg.accessId, secret: cfg.password, deviceId: cfg.deviceId })
  : new ShellyClient({ host: cfg.host, password: cfg.password, via: cfg.via }));
// Module d'un compteur (général ou solaire) : adresse, boîtier, marque, modèle et liaison. Vue complète seulement : la supervision ne
// montre ni marque ni information technique. Modèle inconnu de la table : null, jamais le code du fabricant.
app.meterModule = (cfg, info) => (cfg.protocol === ONLINE
  ? { host: null, internet: false, via: null, boxName: null, brand: 'Tuya', modelLabel: null, protocol: 'Service en ligne du fabricant', localKey: false, onlineService: true,
    centre: cfg.centre, centreLabel: CENTRES[cfg.centre]?.[0] || null, deviceId: cfg.deviceId }
  : cfg.protocol === LOCAL_KEY
  ? { host: cfg.host, internet: false, via: cfg.via || null, boxName: cfg.via ? app.boxName(cfg.via) : null, brand: 'Tuya', modelLabel: null,
    protocol: `Clé locale, version ${cfg.version}${cfg.via ? ', par boîtier de site' : ''}`, localKey: true, deviceId: cfg.deviceId }
  : { host: app.isLink(cfg.host) ? null : cfg.host, internet: app.isLink(cfg.host), via: cfg.via || null, boxName: cfg.via ? app.boxName(cfg.via) : null,
  brand: 'Shelly', modelLabel: MODELS[info?.app]?.[0] || null, protocol: app.isLink(cfg.host) ? 'WebSocket par Internet' : cfg.via ? 'HTTP par boîtier de site' : 'HTTP', localKey: false });
// Rapport mensuel d'un compteur : format « pdf » ou « xlsx », { file, name, type } ; step : pas de la feuille « Mesures » ajoutée au classeur
app.meterReportFile = function meterReportFile(id, ym, format, now = Date.now(), step = null) {
  const rapport = require('./rapport-compteur');
  const ymOk = app.economies.check(ym, now), site0 = app.localSites.of(app.meters.cfg(id));
  let trackedKwh = null;
  try { const t = app.economies.month(ymOk, now, site0).totals?.wh; trackedKwh = t == null ? null : t / 1000; } catch { /* sans bilan : pas de comparaison */ }
  const d = rapport.collect(app.meters, id, ymOk, now, { trackedKwh }), site = app.siteIdentity(app.localSites.of(app.meters.cfg(id)));
  const base = `yaxaanaal-compteur-${app.slugify(d.name)}-${d.ym}`;
  if (format === 'pdf') return { buffer: rapport.buildPdf(d, site, now), name: `${base}.pdf`, type: 'application/pdf' };
  const sheets = rapport.sheets(d, site, now);
  if (step) sheets.push(donnees.monthSheet(app.meters, app.meters.get(id), { from: d.from, to: d.to, step }, site.name, now));
  return { buffer: require('../../../core/xlsx').buildWorkbook(sheets), name: `${base}.xlsx`, type: app.XLSX_MIME };
};
// Données d'un compteur sur une période, une ligne par pas, en « csv » ou en « xlsx ». Sans pas : le CSV d'origine, par tranche de 10 min
app.meterDataFile = function meterDataFile(id, { from, to, step }, format, now = Date.now()) {
  const m = app.meters.get(id), q = { from, to, step: step || { minutes: 10 } };
  const day = (t) => new Date(t).toISOString().slice(0, 10), base = `yaxaanaal-compteur-${app.slugify(m.cfg.name)}-${day(from)}-${day(to - 1)}${step ? `-${donnees.stepLabel(step).replace(/\s/g, '')}` : ''}`;
  if (format === 'xlsx') return { buffer: donnees.workbook(app.meters, m, q, app.siteIdentity(app.localSites.of(m.cfg)), now), name: `${base}.xlsx`, type: app.XLSX_MIME };
  const rows = step ? donnees.read(app.meters, m, q, now) : donnees.aggregate(app.meters, m, q, now);
  return { buffer: donnees.csv(donnees.columns(m, q.step, !step), rows), name: `${base}.csv`, type: 'text/csv; charset=utf-8' };
};
// Rapport mensuel du courant (coupures, tensions) d'un site ou de toute la passerelle
app.powerReportFile = function powerReportFile(ym, site, format, now = Date.now()) {
  const rapport = require('./rapport-courant');
  const d = rapport.collect(app.power, app.economies.check(ym, now), site || null, now), id = app.siteIdentity(site || null);
  const base = `yaxaanaal-courant-${d.ym}`;
  if (format === 'pdf') return { buffer: rapport.buildPdf(d, id, now), name: `${base}.pdf`, type: 'application/pdf' };
  return { buffer: require('../../../core/xlsx').buildWorkbook(rapport.sheets(d, id, now)), name: `${base}.xlsx`, type: app.XLSX_MIME };
};
app.meterOfLink = (id) => (app.config.meters || []).find((m) => m.host === `lien:${id}`) || null;
// Vue d'un compteur : la supervision n'a ni adresse, ni boîtier, ni détail d'erreur
// Énergie du jour des équipements suivis du site (kWh), gardée 30 s : sert à dire ce que le compteur général compte en plus
const trackedCache = new Map();
function trackedToday(site) {
  const c = trackedCache.get(site);
  if (c && Date.now() - c.at < 30000) return c.v;
  let v = null;
  try { v = Math.round(app.energyToday(Date.now(), site).wh / 100) / 10; } catch { /* pas de mesure d'équipement */ }
  trackedCache.set(site, { at: Date.now(), v });
  return v;
}
app.meterView = function meterView(id, full) {
  const cfg = app.meters.cfg(id), v = { ...app.meters.view(id), site: app.localSites.of(cfg) };
  v.trackedKwh = trackedToday(v.site);
  v.shed = app.shedder ? { mode: app.shedder.settings(id).mode, count: app.shedder.activeCount(id) } : null;
  v.lastError = full ? v.lastError : null;
  v.link = v.link ? { state: v.link.state, since: v.link.since } : null;
  // since, fineSince : première tranche de 10 min et première tranche de 5 min gardées (choix du pas des données)
  if (full) { const m = app.meters.get(id); Object.assign(v, app.meterModule(cfg, m.info), { since: m.windows[0]?.ts ?? null, fineSince: m.fineSince }); }
  return v;
};
};

exports.demarrer = (app) => {
app.meters = new Meters({ config: app.config, save: app.saveConfig, dataDir: app.DATA_DIR, client: app.meterClient, logEvent: app.logEvent, fine: true,
  linkState: (cfg) => (app.isLink(cfg.host) ? app.liens.state(app.linkIdOf(cfg.host)) : null), currency: () => app.config.currency || 'FCFA',
  subscription: (cfg) => {
    const plan = app.localSites.plan(app.localSites.of(cfg));
    return plan?.peak == null ? {} : { peakPrice: plan.peak, offPrice: plan.off, fixedPerKw: entry(plan.code).fixedPerKw };
  } });
app.localSites.measure = measureCache(app);
app.meters.tick();
setInterval(() => app.meters.tick(), app.pollMs);
};
