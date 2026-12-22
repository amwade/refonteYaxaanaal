// Cartes Woyofal et grille tarifaire de Paramètres du site (onglet Énergie), dans un navigateur simulé :
// carte des recharges seulement pour un site prépayé, chiffres du mois, conseil, grille réservée à l'administrateur.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const require = createRequire(import.meta.url);
const tarifs = require('../../backend/modules/energie/service/tarifs.js');
const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0, base = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };
const donnees = JSON.parse(readFileSync(new URL('./admin-donnees.json', import.meta.url), 'utf8'));

const vue = {
  site: 'principal', siteName: "Site d'essai", currency: 'FCFA',
  category: { code: 'DPP', name: 'Domestique petite puissance', limits: [150, 250], bands: [
    { tranche: 1, from: 0, to: 150, price: 82, vat: 0, perKwh: 85.14 }, { tranche: 2, from: 150, to: 250, price: 136.49, vat: 0, perKwh: 139.9 }, { tranche: 3, from: 250, to: null, price: 136.49, vat: 18, perKwh: 165 }] },
  params: { redevance: 429, communalTaxPct: 2.5, stampFrom: 100000, minRecharge: 1000, thirdAtSecond: true, version: 1, custom: false },
  month: { ym: '2026-12', start: 0, end: 1, daysLeft: 12, cumKwh: 120, tranche: 1, nextPerKwh: 85.14, roomKwh: 30, first: false, spent: 11000,
    recharges: [{ id: 'r1', at: Date.now() - 86400000, amount: 11000, kwh: 120, cumAfter: 120, tranche: 1, parts: [], fee: 429 }] },
  history: [{ ym: '2026-11', recharges: 2, amount: 20000, kwh: 210, tranche: 2 }],
  reading: null,
  advice: { daily: 5, dailyDays: 14, source: 'compteur', marginDays: 2, daysLeft: 12, kind: 'normal', notes: ['Saisissez le crédit restant lu sur le compteur (code 801) pour connaître les jours de crédit et le montant juste.'],
    minimum: { kwh: 70, amount: 6200 }, untilTranche: { kwh: 30, amount: 2700 } }
};
const grille = { grid: tarifs.builtin(), builtin: tarifs.builtin(), custom: false, outdated: false };
const prepaye = { meter: 'woyofal', category: 'DPP', custom: false };

async function ouvrir({ plan, role = 'admin', recharges = vue }) {
  const erreurs = [];
  const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.map((x) => x?.stack || x).join(' '))).on('warn', () => {});
  const dom = new JSDOM(sansScripts('../admin/index.html'), { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://127.0.0.1/#settings', virtualConsole: vc });
  const w = dom.window;
  w.setInterval = () => 0;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.CSS = { escape: (s) => String(s) };
  w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
  w.Chart = class { static defaults = { font: {} }; constructor(ctx, cfg) { this.data = cfg.data; } update() {} destroy() {} };
  w.URL.createObjectURL = () => 'blob:essai';
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLElement.prototype.scrollTo = () => {};
  w.localStorage.setItem('yax.parametres.onglet', 'energie');
  const sites = structuredClone(donnees['local-sites']);
  if (plan) sites.sites[0].tariffPlan = plan;
  const me = structuredClone(donnees['auth/me']);
  if (me.user) me.user.role = role;
  w.fetch = async (url, o = {}) => {
    const route = String(url).replace(/^\/api\/?/, '').split('?')[0];
    const cle = `${o.method || 'GET'} ${route}`;
    const r = route === 'local-sites' ? sites : route === 'auth/me' ? me : route === 'tariff-grid' ? grille : route === 'recharges' ? recharges : donnees[cle] ?? donnees[route];
    return r === undefined ? { status: 404, ok: false, json: async () => ({ error: 'Introuvable' }) } : { status: 200, ok: true, json: async () => structuredClone(r) };
  };
  w.eval(lire('../pages/theme.js'));
  w.eval(lire('../dist-essai/admin.js'));
  await attendre(400);
  return { w, d: w.document, erreurs };
}
const txt = (d, s) => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();

{
  const { w, d, erreurs } = await ouvrir({ plan: null });
  check('site non prépayé : pas de carte des recharges', !d.getElementById('recharges-card'));
  check('la grille tarifaire est proposée à l’administrateur', Boolean(d.getElementById('grille-card')));
  check('grille : une ligne par catégorie à tranches', d.querySelectorAll('#grille-card tbody tr').length >= 4, String(d.querySelectorAll('#grille-card tbody tr').length));
  base = erreurs.length;
  w.close();
}
{
  const { w, d, erreurs } = await ouvrir({ plan: prepaye });
  const c = d.getElementById('recharges-card');
  check('site prépayé : carte des recharges affichée', Boolean(c));
  check('cumul du mois et tranche écrits', /120/.test(txt(d, '#rch-etat')) && /1/.test(txt(d, '#rch-etat')), txt(d, '#rch-etat'));
  check('conseil : minimum à acheter', /6[\s  ]?200/.test(txt(d, '#rch-conseil')), txt(d, '#rch-conseil'));
  check('mois précédent listé', /novembre 2026/.test(txt(d, '#recharges-card')), txt(d, '#recharges-card').slice(-200));
  check('jauge avec valeur lisible', Boolean(d.querySelector('.rch-jauge')));
  // Le navigateur simulé signale déjà quelques erreurs sans ces cartes (formulaires de recherche) : on compare à l'ouverture d'un site non prépayé
  check('aucune erreur de plus que sans la carte', erreurs.length <= base, `${erreurs.length} contre ${base}`);
  w.close();
}
console.log(`${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
