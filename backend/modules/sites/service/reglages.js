'use strict';
// Paramètres du site
const { checkWeek, fromOccupancy } = require('../../energie/service/calendrier');
const tarifs = require('../../energie/service/tarifs');
const { MAIN: MAIN_SITE, SITE_KINDS, checkTariff, checkObjective } = require('./sites-locaux');
const { loadImage } = require('../../../core/pdf');

const LOGO_MAX = 500 * 1024;
// Interfaces proposées à un poste qui n'a encore rien choisi (config.ui) ; null : celle de la page
const UIS = ['home', 'nexus', 'business'];
// ID client, adresse, téléphone, ville et type (facultatifs) : texte simple, vide pour effacer
function checkIdentity(b, httpError) {
  const out = {};
  if ('clientId' in b) {
    if (b.clientId !== null && typeof b.clientId !== 'string') throw httpError(400, 'ID client invalide');
    const v = String(b.clientId ?? '').trim().replace(/\s+/g, ' ');
    if (v && !/^[\p{L}\d][\p{L}\d ._/-]{0,29}$/u.test(v)) throw httpError(400, 'ID client invalide (lettres, chiffres, espaces, . _ / - ; 30 signes au plus)');
    out.clientId = v;
  }
  if ('address' in b) {
    const v = String(b.address || '').trim().replace(/\s+/g, ' ');
    if (v.length > 160) throw httpError(400, "Adresse trop longue (160 caractères au plus)");
    out.address = v;
  }
  if ('phone' in b) {
    const v = String(b.phone || '').trim().replace(/\s+/g, ' ');
    if (v && !/^[0-9+().\s-]{6,24}$/.test(v)) throw httpError(400, 'Téléphone invalide (chiffres, espaces, + ( ) - . ; 6 à 24 signes)');
    out.phone = v;
  }
  if ('city' in b) {
    if (b.city !== null && typeof b.city !== 'string') throw httpError(400, 'Ville invalide');
    const v = String(b.city ?? '').trim().replace(/\s+/g, ' ');
    if (v.length > 60) throw httpError(400, 'Ville trop longue (60 caractères au plus)');
    out.city = v;
  }
  if ('kind' in b) {
    const v = b.kind === '' ? null : b.kind;
    if (v !== null && !(typeof v === 'string' && Object.hasOwn(SITE_KINDS, v))) throw httpError(400, 'Type de site inconnu : résidentiel, professionnel ou établissement public');
    out.kind = v;
  }
  return out;
}
// Logo : JPEG ou PNG que le générateur de PDF sait lire ; renvoie { type, data } (data en base64)
function checkLogo(buf, httpError) {
  if (!buf.length) throw httpError(400, 'Image vide');
  if (buf.length > LOGO_MAX) throw httpError(413, 'Logo trop lourd (500 Ko au plus)');
  let img;
  try { img = loadImage(buf); } catch (e) { throw httpError(400, e.message); }
  return { type: img.kind === 'jpeg' ? 'jpeg' : 'png', data: buf.toString('base64') };
}

exports.fonctions = (app) => {
// ---------- Paramètres du site (modifiables dans le back-office) ----------
app.siteConfig = function siteConfig() {
  return { bucketMinutes: app.BUCKET_MIN, pollIntervalSeconds: app.config.pollIntervalSeconds || 10, retentionDays: app.config.retentionDays || 30,
    tariffPerKwh: app.localSites.tariff(MAIN_SITE), manualTariff: app.config.tariffPerKwh ?? null,
    tariffPlan: app.config.tariffPlan || null, tariffInfo: app.localSites.tariffInfo(MAIN_SITE), tariffCatalog: tarifs.CATALOG, objectiveKwh: app.config.objectiveKwh ?? null, currency: app.config.currency || 'FCFA', occupancy: app.config.occupancy,
    siteName: app.config.siteName || 'Site principal', power: app.power ? app.power.limits() : null, calendar: app.calendar.publicView(), today: app.calendar.today(),
    sites: app.localSites.publicView(), hosted: app.HOSTED, ui: UIS.includes(app.config.ui) ? app.config.ui : null };
};
;
// Horaires d'occupation dans l'ancienne forme { start, end, days } → semaine type
app.parseOccupancy = function parseOccupancy(o = {}) {
  if (!app.HHMM.test(o.start || '') || !app.HHMM.test(o.end || '')) throw app.httpError(400, "Horaires d'occupation invalides (HH:MM)");
  if (app.hm(o.start) >= app.hm(o.end)) throw app.httpError(400, "L'heure de fin doit suivre l'heure de début");
  const days = [...new Set((Array.isArray(o.days) ? o.days : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (!days.length) throw app.httpError(400, 'Cochez au moins un jour ouvré');
  return fromOccupancy({ start: o.start, end: o.end, days }); // mêmes horaires chaque jour ouvré
};
// Nom déjà pris par un autre site de la passerelle
app.siteNameTaken = function siteNameTaken(name, id) { return app.localSites.list().some((x) => x.id !== id && x.name.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr')); };
;
// Réglages d'un autre site que le premier : nom, horaires, tarif, objectif (monnaie et courant restent ceux de la passerelle).
// Tout est vérifié d'abord ; apply() écrit et renvoie la liste des changements.
app.checkLocalSite = function checkLocalSite(id, b) {
  const st = app.localSites.raw(id), cal = app.localSites.calendar(id);
  let name = null, week = null, tariff, plan, objective;
  const ident = checkIdentity(b, app.httpError);
  if ('siteName' in b) { name = app.cleanSiteName(b.siteName); if (app.siteNameTaken(name, id)) throw app.httpError(409, 'Un site porte déjà ce nom'); }
  if ('occupancy' in b) week = app.parseOccupancy(b.occupancy);
  if ('week' in b) week = checkWeek(b.week);
  if ('tariffPerKwh' in b) tariff = checkTariff(b.tariffPerKwh);
  if ('objectiveKwh' in b) objective = checkObjective(b.objectiveKwh);
  if ('tariffPlan' in b) plan = tarifs.checkPlan(b.tariffPlan);
  return { name: st.name, apply() {
    const changed = [];
    if (name && name !== st.name) { st.name = name; changed.push('nom du site'); }
    if (week && JSON.stringify(cal.cal.week) !== JSON.stringify(week)) { cal.setWeek(week); changed.push("horaires d'ouverture"); }
    if (tariff !== undefined && (st.tariffPerKwh ?? null) !== tariff) { st.tariffPerKwh = tariff; changed.push('tarif du kWh'); }
    if (plan !== undefined && JSON.stringify(st.tariffPlan ?? null) !== JSON.stringify(plan)) { st.tariffPlan = plan; changed.push('abonnement Senelec'); }
    if (objective !== undefined && (st.objectiveKwh ?? null) !== objective) { st.objectiveKwh = objective; changed.push('objectif du mois'); }
    if (ident.clientId !== undefined && (st.clientId || '') !== ident.clientId) { st.clientId = ident.clientId; changed.push('ID client'); }
    if (ident.address !== undefined && (st.address || '') !== ident.address) { st.address = ident.address; changed.push('adresse'); }
    if (ident.phone !== undefined && (st.phone || '') !== ident.phone) { st.phone = ident.phone; changed.push('téléphone'); }
    if (ident.city !== undefined && (st.city || '') !== ident.city) { st.city = ident.city; changed.push('ville'); }
    if (ident.kind !== undefined && (st.kind || null) !== ident.kind) { st.kind = ident.kind; changed.push('type du site'); }
    return changed;
  } };
};
// b.site : site réglé (absent ou « principal » : le premier, réglages de la passerelle)
app.applySiteSettings = function applySiteSettings(b, by) {
  const target = b.site && b.site !== MAIN_SITE ? String(b.site) : null;
  if (target && !app.localSites.raw(target)) throw app.httpError(400, 'Site inconnu');
  if (target) {
    const own = {}, rest = {};
    for (const [k, v] of Object.entries(b)) if (k !== 'site') (['siteName', 'occupancy', 'week', 'tariffPerKwh', 'tariffPlan', 'objectiveKwh', 'clientId', 'address', 'phone', 'city', 'kind'].includes(k) ? own : rest)[k] = v;
    const chk = app.checkLocalSite(target, own); // erreur ici : rien n'est écrit
    if (Object.keys(rest).length) app.applySiteSettings(rest, by); // monnaie, courant : réglages de la passerelle
    const changed = chk.apply();
    if (!changed.length) return;
    app.saveConfig();
    app.objectiveChanged();
    app.logEvent('site', 'site', `Paramètres du site ${chk.name} modifiés`, changed.join(', '), by);
    return;
  }
  const next = {}, changed = [];
  if ('siteName' in b) {
    const v = app.cleanSiteName(b.siteName);
    if (app.siteNameTaken(v, MAIN_SITE)) throw app.httpError(409, 'Un site porte déjà ce nom');
    next.siteName = v;
  }
  if ('occupancy' in b) next.week = app.parseOccupancy(b.occupancy);
  if ('week' in b) next.week = checkWeek(b.week);
  if ('tariffPerKwh' in b) next.tariffPerKwh = checkTariff(b.tariffPerKwh);
  if ('objectiveKwh' in b) next.objectiveKwh = checkObjective(b.objectiveKwh);
  if ('tariffPlan' in b) next.tariffPlan = tarifs.checkPlan(b.tariffPlan);
  const ident = checkIdentity(b, app.httpError);
  if (ident.clientId !== undefined) next.clientId = ident.clientId;
  if (ident.address !== undefined) next.siteAddress = ident.address;
  if (ident.phone !== undefined) next.sitePhone = ident.phone;
  if (ident.city !== undefined) next.siteCity = ident.city;
  if (ident.kind !== undefined) next.siteKind = ident.kind;
  if ('ui' in b) { // interface par défaut : toute la passerelle, réservée à l'administrateur (vérifié par la route)
    if (b.ui !== null && !UIS.includes(b.ui)) throw app.httpError(400, 'Interface inconnue (home, nexus ou business)');
    next.ui = b.ui;
  }
  if ('currency' in b) {
    const c = String(b.currency || '').trim();
    if (!c || c.length > 8) throw app.httpError(400, 'Monnaie requise (8 caractères au plus)');
    next.currency = c;
  }
  if ('power' in b) {
    const p = b.power || {}, cur = app.power.limits();
    const num = (k, min, max, msg) => { const v = k in p ? Number(p[k]) : cur[k]; if (!Number.isFinite(v) || v < min || v > max) throw app.httpError(400, msg); return Math.round(v); };
    const lowV = num('lowV', 150, 229, 'Seuil de sous-tension invalide (150 à 229 V)');
    const highV = num('highV', 231, 290, 'Seuil de surtension invalide (231 à 290 V)');
    const restartDelaySec = num('restartDelaySec', 0, 1800, 'Attente avant le premier redémarrage invalide (0 à 30 min)');
    const restartStepSec = num('restartStepSec', 5, 600, 'Intervalle entre deux redémarrages invalide (5 s à 10 min)');
    next.power = { lowV, highV, restartDelaySec, restartStepSec };
  }
  // horaires appliqués après toutes les vérifications
  if (next.week) {
    if (JSON.stringify(app.calendar.cal.week) !== JSON.stringify(next.week)) { app.calendar.setWeek(next.week); changed.push("horaires d'ouverture"); }
    delete next.week;
  }
  const LABEL = { clientId: 'ID client', siteAddress: 'adresse', sitePhone: 'téléphone', siteName: 'nom du site', occupancy: "horaires d'occupation", tariffPerKwh: 'tarif du kWh', objectiveKwh: 'objectif du mois', tariffPlan: 'abonnement Senelec', currency: 'monnaie', power: 'courant électrique', siteCity: 'ville', siteKind: 'type du site', ui: 'interface par défaut' };
  for (const [k, v] of Object.entries(next)) if (JSON.stringify(app.config[k] ?? (k === 'clientId' || k === 'siteAddress' || k === 'sitePhone' || k === 'siteCity' ? '' : null)) !== JSON.stringify(v)) { app.config[k] = v; changed.push(LABEL[k]); }
  if (!changed.length) return;
  app.saveConfig();
  app.objectiveChanged();
  app.logEvent('site', 'site', app.localSites.multi ? `Paramètres du site ${app.config.siteName || 'Site principal'} modifiés` : 'Paramètres du site modifiés', changed.join(', '), by);
};
};

exports.demarrer = (app) => {
;
// Objectif réglé : progression et alertes recalculées sans attendre
// En-tête des rapports : identité et repères d'un site (site null avec plusieurs sites : ensemble, sans adresse ; ID client et logo seulement si tous les sites ont le même)
app.siteIdentity = function siteIdentity(site) {
  const ls = app.localSites, all = ls.list();
  const one = site || (all.length > 1 ? null : all[0].id);
  const count = (list) => (list || []).filter((cfg) => !one || ls.of(cfg) === one).length;
  const counts = { devices: count(app.config.devices), cameras: count(app.config.cameras), alarms: count(app.config.alarms), terminals: count(app.config.accessTerminals) };
  if (!one) {
    const ids = all.map((s) => ls.identity(s.id)), commun = (f) => (ids.every((x) => f(x) === f(ids[0])) ? ids[0] : null);
    return { name: all.map((s) => s.name).join(' · '), clientId: commun((x) => x.clientId)?.clientId || '', address: '', phone: '', logo: commun((x) => x.logo?.data)?.logo || null, hours: '', plan: '', price: '', counts };
  }
  const info = ls.tariffInfo(one), price = ls.tariff(one), cur = app.config.currency || 'FCFA';
  return { name: ls.name(one), ...ls.identity(one), hours: ls.calendar(one).publicView().weekText, plan: info ? info.text : '',
    price: price != null ? `${Number(price).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${cur} par kWh` : '', counts };
};
app.setSiteLogo = function setSiteLogo(site, buf, by) {
  const id = site && site !== MAIN_SITE ? String(site) : null;
  const st = id ? app.localSites.raw(id) : null;
  if (id && !st) throw app.httpError(400, 'Site inconnu');
  const logo = buf ? checkLogo(buf, app.httpError) : null;
  if (st) { if (logo) st.logo = logo; else delete st.logo; } else if (logo) app.config.siteLogo = logo; else delete app.config.siteLogo;
  app.saveConfig();
  app.logEvent('site', 'site', `Logo du site ${st ? st.name : app.config.siteName || 'Site principal'} ${logo ? 'remplacé' : 'retiré'}`, '', by);
};
app.objectiveChanged = () => { app.economies.updateObjectives(); app.historyCache.clear(); };
app.cleanSiteName = (v) => {
  const n = String(v || '').trim().replace(/\s+/g, ' ');
  if (!n || n.length > 60) throw app.httpError(400, 'Nom du site requis (60 caractères au plus)');
  return n;
};
;
app.HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
;

app.NO_STORE = { 'Cache-Control': 'no-store' };
};
