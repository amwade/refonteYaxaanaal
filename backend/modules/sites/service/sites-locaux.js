// Sites de cette passerelle : une même passerelle peut suivre plusieurs lieux (un établissement et une maison, deux bâtiments
// éloignés), chacun avec son nom, ses horaires d'occupation (lib/calendrier.js) et son tarif du kWh. Le hors horaires, les
// alertes, les économies, les coupures de courant et le bilan mensuel se calculent site par site.
//
// Premier site : la passerelle elle-même (config.siteName, config.calendar, config.tariffPerKwh), identifiant « principal ».
// Les autres : config.localSites = [{ id, name, calendar, occupancy, tariffPerKwh, addedAt }].
// Chaque appareil (module, capteur, caméra, centrale, terminal) porte `site: <id>` ; sans site, ou site inconnu : le premier.
// À ne pas confondre avec la console centrale (lib/sites.js), qui réunit plusieurs passerelles.
'use strict';
const { Calendar } = require('../../energie/service/calendrier');
const tarifs = require('../../energie/service/tarifs');

const MAIN = 'principal';
// Type d'un site, choisi par une personne (jamais déduit du nom ni de l'abonnement)
const SITE_KINDS = { residential: 'Résidentiel', professional: 'Professionnel', public: 'Établissement public' };
const ALWAYS = () => Array.from({ length: 7 }, () => [['00:00', '24:00']]); // « toujours occupé » : jamais hors horaires
const httpError = (status, message) => Object.assign(new Error(message), { status });
const cleanName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
function checkTariff(v) {
  if (v === null || v === '' || v === undefined) return null;
  const t = Number(v);
  if (!Number.isFinite(t) || t < 0 || t > 100000) throw httpError(400, 'Tarif du kWh invalide');
  return t;
}

// Objectif de consommation du mois, en kWh (vide : aucun)
function checkObjective(v) {
  if (v === null || v === '' || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1 || n > 10000000) throw httpError(400, 'Objectif du mois invalide (1 kWh au moins)');
  return Math.round(n * 10) / 10;
}

class LocalSites {
  // calendar : calendrier du premier site (celui de server.js, partagé)
  constructor({ config, calendar }) {
    this.config = config;
    this.mainCal = calendar;
    this.cals = new Map();
    this.measure = () => ({}); // consommation mesurée du site, posée au démarrage (tranche et heures de pointe)
    if (!Array.isArray(config.localSites)) config.localSites = [];
  }
  get extra() { return this.config.localSites; }
  get multi() { return this.extra.length > 0; }
  mainName() { return this.config.siteName || 'Site principal'; }
  list() { return [{ id: MAIN, name: this.mainName(), main: true }, ...this.extra.map((s) => ({ id: s.id, name: s.name, main: false }))]; }
  raw(id) { return this.extra.find((s) => s.id === id) || null; }
  has(id) { return id === MAIN || Boolean(this.raw(id)); }
  // Site d'un appareil (sa configuration) : son champ site s'il désigne un site existant, sinon le premier
  of(cfg) { const id = cfg?.site; return id && this.raw(id) ? id : MAIN; }
  name(id) { return this.raw(id)?.name || this.mainName(); }
  calendar(id) {
    const s = this.raw(id);
    if (!s) return this.mainCal;
    let c = this.cals.get(id);
    if (!c || c.config !== s) { c = new Calendar(s); c.invalidate(); this.cals.set(id, c); }
    return c;
  }
  // Prix du kWh retenu : celui de l'abonnement Senelec s'il est choisi, sinon le prix unique saisi
  tariff(id) { const info = this.tariffInfo(id); return info ? info.price : this.manualTariff(id); }
  manualTariff(id) { const s = this.raw(id); return (s ? s.tariffPerKwh : this.config.tariffPerKwh) ?? null; }
  plan(id) { const s = this.raw(id); return (s ? s.tariffPlan : this.config.tariffPlan) || null; }
  tariffInfo(id) {
    const plan = this.plan(id);
    if (!plan) return null;
    const info = tarifs.effective(plan, this.measure(this.raw(id) ? id : MAIN));
    return info && { ...info, text: tarifs.describe(plan, info) };
  }
  // ID client, adresse, téléphone et logo du site (en-tête des rapports) : jamais d'invention, vide si non renseigné
  identity(id) {
    const s = this.raw(id), c = this.config;
    return { clientId: (s ? s.clientId : c.clientId) || '', address: (s ? s.address : c.siteAddress) || '', phone: (s ? s.phone : c.sitePhone) || '', logo: (s ? s.logo : c.siteLogo) || null };
  }
  // Ville et type du site : à part de identity(), qui ne sert qu'à l'en-tête des rapports
  place(id) {
    const s = this.raw(id), c = this.config, k = s ? s.kind : c.siteKind, kind = Object.hasOwn(SITE_KINDS, k) ? k : null;
    return { city: (s ? s.city : c.siteCity) || '', kind, kindLabel: kind && SITE_KINDS[kind] };
  }
  objective(id) { const s = this.raw(id); return (s ? s.objectiveKwh : this.config.objectiveKwh) ?? null; }
  // Site choisi dans un formulaire : vide ou « principal » → rien à écrire (premier site) ; inconnu → 400
  check(id) {
    if (id === undefined || id === null || id === '' || id === MAIN) return null;
    if (!this.raw(String(id))) throw httpError(400, 'Site inconnu');
    return String(id);
  }
  publicView(now = Date.now()) {
    return this.list().map((s) => {
      const cal = this.calendar(s.id);
      return { ...s, tariffPerKwh: this.tariff(s.id), manualTariff: this.manualTariff(s.id), tariffPlan: this.plan(s.id), tariffInfo: this.tariffInfo(s.id), objectiveKwh: this.objective(s.id), clientId: this.identity(s.id).clientId, address: this.identity(s.id).address, phone: this.identity(s.id).phone, hasLogo: Boolean(this.identity(s.id).logo), ...this.place(s.id), calendar: cal.publicView(), today: cal.today(now) };
    });
  }

  // ---------- Modifications (back-office) ----------
  // hours : « same » (copie des horaires, jours fériés et périodes du premier site) ou « always » (toujours occupé)
  add({ name, hours = 'same', tariffPerKwh }) {
    const n = cleanName(name);
    if (!n || n.length > 60) throw httpError(400, 'Nom du site requis (60 caractères au plus)');
    if (this.list().some((s) => s.name.toLocaleLowerCase('fr') === n.toLocaleLowerCase('fr'))) throw httpError(409, 'Un site porte déjà ce nom');
    const main = this.mainCal.cal;
    const calendar = hours === 'always' ? { week: ALWAYS(), holidays: [], periods: [] }
      : JSON.parse(JSON.stringify({ week: main.week, holidays: main.holidays, periods: main.periods }));
    const base = slug(n) || 'site';
    let id = base;
    for (let k = 2; this.has(id) || id === 'local'; k++) id = `${base}-${k}`;
    const tariff = tariffPerKwh === undefined ? this.config.tariffPerKwh ?? null : checkTariff(tariffPerKwh);
    const s = { id, name: n, calendar, tariffPerKwh: tariff, addedAt: Date.now() };
    // sans prix saisi : le même abonnement que le premier site
    if ((tariffPerKwh === undefined || tariffPerKwh === null) && this.config.tariffPlan) s.tariffPlan = JSON.parse(JSON.stringify(this.config.tariffPlan));
    this.extra.push(s);
    this.calendar(id); // résumé « occupancy » posé par le calendrier
    return s;
  }
  rename(id, name) {
    const s = this.raw(id);
    if (!s) throw httpError(404, 'Site inconnu');
    const n = cleanName(name);
    if (!n || n.length > 60) throw httpError(400, 'Nom du site requis (60 caractères au plus)');
    if (this.list().some((x) => x.id !== id && x.name.toLocaleLowerCase('fr') === n.toLocaleLowerCase('fr'))) throw httpError(409, 'Un site porte déjà ce nom');
    s.name = n;
  }
  setTariff(id, v) { const s = this.raw(id); if (!s) throw httpError(404, 'Site inconnu'); s.tariffPerKwh = checkTariff(v); }
  // used : nombre d'appareils encore rattachés (un site n'est retiré que vide)
  remove(id, used) {
    const s = this.raw(id);
    if (!s) throw httpError(id === MAIN ? 409 : 404, id === MAIN ? 'Le premier site ne se retire pas' : 'Site inconnu');
    if (used) throw httpError(409, `${used} appareil${used > 1 ? 's sont encore rattachés' : ' est encore rattaché'} à ce site : changez-${used > 1 ? 'les' : 'le'} de site d'abord`);
    this.config.localSites = this.extra.filter((x) => x.id !== id);
    this.cals.delete(id);
    return s;
  }
}

module.exports = { LocalSites, MAIN, SITE_KINDS, checkTariff, checkObjective };
