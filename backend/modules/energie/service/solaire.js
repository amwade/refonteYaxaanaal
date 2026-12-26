'use strict';
// Production solaire : un compteur de production par site (config.solar, data/solaire/), mesuré comme un compteur général mais tenu à part.
// Ses kWh ne s'ajoutent jamais à une consommation, ni aux économies, ni au bilan : ils ne servent qu'ici et dans le graphique.
const path = require('path');
const { Meters, WINDOW_MS, phasesOf } = require('./compteurs');

const NAME = 'Production solaire';
const httpError = (status, message) => Object.assign(new Error(message), { status });
const kwh = (wh) => Math.round(wh / 10) / 100;

// Puissance crête de l'installation (kWc) : facultative ; vide = non renseignée
function checkPeak(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' || typeof v === 'string' ? Number(String(v).trim().replace(',', '.') || NaN) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 100000) throw httpError(400, 'Puissance crête invalide (en kWc, plus de 0)');
  return Math.round(n * 100) / 100;
}

// Tranches de [from, maintenant], celle en cours comprise
const windows = (meters, m, from) => [...m.windows.filter((w) => w.ts >= from), ...(m.current && m.current.ts >= from ? [meters.record(m.current)] : [])];

// Autoconsommation du jour = production moins énergie réinjectée dans le réseau, mesurée par le compteur général du site.
// Donnée seulement si le compteur général mesure la réinjection pendant toute la mesure solaire (à une tranche près) : sinon la part manquante
// passerait pour de l'énergie consommée sur place. Les compteurs cumulés comblent un trou au milieu de la journée.
function selfUse(produced, solar, meter) {
  const back = meter.filter((w) => w.ret != null);
  if (!back.length) return { selfUse: null, injectedKwh: null };
  const sum = (list) => list.reduce((a, w) => a + w.ret, 0);
  const out = { selfUse: null, injectedKwh: kwh(sum(back)) };
  if (produced === null || !solar.length) return out;
  const first = solar[0].ts, last = solar[solar.length - 1].ts;
  if (back[0].ts > first + WINDOW_MS || back[back.length - 1].ts < last - WINDOW_MS) return out;
  const used = Math.max(0, produced - sum(back.filter((w) => w.ts >= first)));
  out.selfUse = { kwh: kwh(used), pct: produced > 0 ? Math.round((used / produced) * 100) : null };
  return out;
}

exports.selfUse = selfUse;
exports.checkPeak = checkPeak;
exports.NAME = NAME;

exports.fonctions = (app) => {
app.solarOfSite = (site) => app.solar.list().find((c) => app.localSites.of(c) === site) || null;
app.solarOfLink = (id) => (app.config.solar || []).find((c) => c.host === `lien:${id}`) || null;

// La source de production suit les mêmes règles de site que les autres appareils (droits par site, journal, rattachement, retrait d'un site)
const find = (id) => (app.config.solar || []).find((c) => c.id === id) || null;
const { cfgOfId, siteTargets, siteItems, setSite } = app;
app.cfgOfId = (id) => cfgOfId(id) || find(id);
app.siteTargets = (id) => { const own = find(id); return own ? [...siteTargets(id), own] : siteTargets(id); };
app.siteItems = () => [...siteItems(), ...(app.config.solar || []).map((c) => ({ id: c.id, kind: 'solar', kindLabel: NAME, name: c.name, building: '', room: '', site: app.localSites.of(c) }))];
app.setSite = (id, site) => {
  const own = find(id), there = own && app.solarOfSite(site || 'principal');
  if (there && there !== own) throw httpError(409, `Ce site a déjà une production solaire : ${there.name}`);
  return setSite(id, site);
};

// Vue d'une source ; réduite (supervision, sans session) : ni adresse, ni boîtier, ni marque, ni détail d'erreur
app.solarView = function solarView(site, full, now = Date.now()) {
  const cfg = app.solarOfSite(site);
  if (!cfg) return { configured: false };
  const m = app.solar.get(cfg.id), v = app.solar.view(cfg.id, now), d = new Date(now), day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = windows(app.solar, m, day), month = windows(app.solar, m, new Date(d.getFullYear(), d.getMonth(), 1).getTime());
  // Sans énergie cumulée donnée par le module, les tranches valent 0 Wh : ce n'est pas une production nulle, elle est inconnue
  const energy = (list) => (list.length && (m.lastTotal !== null || list.some((w) => w.ms != null)) ? list.reduce((a, w) => a + w.wh, 0) : null);
  const produced = energy(today), made = energy(month);
  const general = app.meters.list().find((c) => app.localSites.of(c) === site);
  const use = general ? selfUse(produced, today, windows(app.meters, app.meters.get(general.id), day)) : { selfUse: null, injectedKwh: null };
  return {
    configured: true, id: cfg.id, name: cfg.name, online: v.online, state: v.state, lastSeen: v.lastSeen,
    powerKw: v.online && m.power != null ? Math.round(m.power / 10) / 100 + 0 : null, // + 0 : jamais « -0 »
    todayKwh: produced === null ? null : kwh(produced), monthKwh: made === null ? null : kwh(made),
    peakKwp: cfg.peakKwp ?? null, phaseCount: phasesOf(cfg), ...use, battery: null, // aucune batterie n'est prise en charge
    ...(full ? { ...app.meterModule(cfg, m.info), lastError: v.lastError } : {})
  };
};
};

exports.demarrer = (app) => {
app.solar = new Meters({ config: app.config, save: app.saveConfig, dataDir: app.DATA_DIR, client: app.meterClient, logEvent: app.logEvent,
  linkState: (cfg) => (app.isLink(cfg.host) ? app.liens.state(app.linkIdOf(cfg.host)) : null), currency: () => app.config.currency || 'FCFA',
  key: 'solar', folder: 'solaire', stateFile: path.join('solaire', 'etat.json'), prefix: 'solaire' });
// Alerte « injoignable » : dans la même liste que celles des compteurs. Le module est écrit dans l'alerte, car la table des modules du
// service d'envoi ne connaît pas les sources de production.
const alerts = app.meters.alerts.bind(app.meters), moduleOf = app.moduleOf;
app.meters.alerts = (now) => [...alerts(now), ...app.solar.alerts(now).map((a) => ({ ...a, module: 'energie' }))];
app.moduleOf = (id) => (app.solar.has(id) ? 'energie' : moduleOf(id));
app.solar.tick();
setInterval(() => app.solar.tick(), app.pollMs);
};
