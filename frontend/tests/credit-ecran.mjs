// Carte « Compteur prépayé » du tableau de bord : supervision (kWh et dates) et vue d'ensemble du back-office (lien pour noter une recharge).
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms = 80) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };
const donnees = JSON.parse(readFileSync(new URL('./admin-donnees.json', import.meta.url), 'utf8'));
const jour = 86400000;

const resume = (o = {}) => ({
  active: true, site: 'principal', category: { code: 'DPP', name: 'Domestique petite puissance', limits: [150, 250] },
  month: { ym: '2026-12', cumKwh: 120.5, tranche: 1, daysLeft: 12, recharges: 2, spent: 10000, nextPerKwh: 84.05, roomKwh: 29.5, first: false, redevance: 429 }, currency: 'FCFA', forecast: { daysLeft: 12.4, dailyKwh: 4.1, useKwh: 50.8, source: 'compteur', balanceKwh: 12.4, needKwh: 58, amount: 6200, marginDays: 2, cumAfter: 178.5, tranche: 2 },
  credit: { kwh: 12.4, readKwh: 20, readAt: Date.now() - 2 * jour, ageDays: 2, old: false, days: 3.1 },
  next: { by: Date.now() + 1.2 * jour, inDays: 1.2, urgent: false, marginDays: 2 },
  tips: ["Pour tenir jusqu'au 1er du mois prochain : au moins 58 kWh.", 'Il reste 29,5 kWh à acheter avant la tranche 2.'], ...o
});

function fenetre(hash, html, script, routes) {
  const erreurs = [];
  const vc = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', () => {}).on('warn', () => {});
  const dom = new JSDOM(sansScripts(html), { runScripts: 'outside-only', pretendToBeVisual: true, url: `http://127.0.0.1/${hash}`, virtualConsole: vc });
  const w = dom.window;
  w.setInterval = () => 0;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.CSS = { escape: (s) => String(s) };
  w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
  w.Chart = class { static defaults = { font: {} }; constructor(c, f) { this.data = f.data; } update() {} destroy() {} };
  w.URL.createObjectURL = () => 'blob:essai';
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLElement.prototype.scrollTo = () => {};
  w.fetch = async (url, o = {}) => {
    const route = String(url).replace(/^\/api\/?/, '').split('?')[0];
    const r = routes(route, o);
    return r === undefined ? { status: 404, ok: false, json: async () => ({ error: 'Introuvable' }) } : { status: 200, ok: true, json: async () => structuredClone(r) };
  };
  w.eval(lire('../pages/theme.js'));
  w.eval(lire(script));
  return { w, d: w.document, erreurs };
}
const txt = (d, s) => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();

async function supervision(summary) {
  const base = { bucketMinutes: 5, tariffPerKwh: 100, currency: 'FCFA', siteName: 'Essai', occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] } };
  const { w, d, erreurs } = fenetre('', '../index.html', '../dist-essai/supervision.js', (route) => (route === 'config' ? base : route === 'auth/me' ? { user: null }
    : route === 'recharges/summary' ? summary : route === 'video' ? { installed: false } : route === 'energy/today' ? { wh: 0, offWh: 0, hours: [] }
      : route === 'savings/summary' ? { label: 'décembre 2026', savedWh: 0, savedCost: null, cuts: 0 }
        : route.endsWith('/history') || ['devices', 'cameras', 'alarms', 'sensors', 'meters'].includes(route) ? [] : undefined));
  await attendre(400);
  return { w, d, erreurs, carte: d.getElementById('credit-card') };
}

let p = await supervision({ active: false });
check('supervision, site hors prépaiement : aucune carte', !p.carte);
p.w.close();
p = await supervision(resume());
check('supervision : plus de carte Compteur prépayé (la bande et la carte Recharges Woyofal restent)', !p.carte && !p.d.getElementById('credit-card'));
const rc = txt(p.d, '#recharges-card-sup');
check('supervision : carte Recharges Woyofal (jauge, achats, tranche, prochain kWh, redevance)', /Recharges Woyofal/.test(rc) && /120,5 kWh achetés/.test(rc) && /10[\s\u202f\u00a0]000 FCFA payés/.test(rc) && /1 sur 3 \(seuils : 150 et 250 kWh\)/.test(rc) && /84,05 FCFA, taxe communale comprise ; 29,5 kWh avant la tranche suivante/.test(rc) && /déjà payée ce mois-ci/.test(rc) && p.d.querySelector('#recharges-card-sup .rch-jauge .rch-fill'));
check('supervision : avancement du mois, seulement pour le mois en cours', /Mois écoulé : jour \d+ sur 31/.test(rc) === (new Date().getFullYear() === 2026 && new Date().getMonth() === 11), rc.slice(0, 400));
check('supervision : prévision jusqu\'au 1er du mois prochain', /Prévision jusqu'au 1er janvier/.test(rc) && /12,4 jours/.test(rc) && /50,8 kWh/.test(rc) && /au moins 58,0 kWh, environ 6[\s\u202f\u00a0]200 FCFA/.test(rc) && /178,5 kWh en tout ce mois-ci, tranche 2 sur 3/.test(rc), rc);
// Bande d'alerte en tête du tableau de bord, seulement quand le crédit est bas
p = await supervision(resume());
check('crédit suffisant : pas de bande d\'alerte', !p.d.querySelector('.credit-band'));
p.w.close();
p = await supervision(resume({ low: true, credit: { kwh: 4.3, readKwh: 20, readAt: Date.now() - 2 * jour, ageDays: 2, old: false, days: 1.4 }, next: { by: Date.now() + 0.2 * jour, inDays: 0.2, urgent: true, marginDays: 2 } }));
check('crédit bas : bande avec les jours de crédit, la date et le conseil', /environ 1,4 jour de crédit/.test(txt(p.d, '.credit-band')) && /À recharger maintenant/.test(txt(p.d, '.credit-band')) && /au moins 58 kWh/.test(txt(p.d, '.credit-band')), txt(p.d, '.credit-band'));
check('bande : une seule fin de phrase', !/\.\./.test(txt(p.d, '.credit-band')), txt(p.d, '.credit-band'));
check('supervision : la bande n\'a ni lien ni bouton de saisie', !p.d.querySelector('.credit-band a'));
p.w.close();
p = await supervision(resume({ low: true, credit: null, next: null, reading: { kwh: 12, at: Date.now() - 3600000 }, tips: [] }));
check('crédit bas sans consommation mesurée : la bande donne la lecture', /12,0 kWh restants à la lecture/.test(txt(p.d, '.credit-band')), txt(p.d, '.credit-band'));
p.w.close();

// Vue d'ensemble du back-office
async function apercu(plan, summary) {
  const sites = structuredClone(donnees['local-sites']);
  if (plan) sites.sites[0].tariffPlan = plan;
  const { w, d, erreurs } = fenetre('#overview', '../admin/index.html', '../dist-essai/admin.js', (route, o) => {
    const cle = `${o.method || 'GET'} ${route}`;
    return route === 'local-sites' ? sites : route === 'config' ? { ...donnees.config, tariffPlan: plan, ...(donnees.config.sites ? { sites: sites.sites } : {}) } : route === 'recharges/summary' ? summary : donnees[cle] ?? donnees[route];
  });
  await attendre(500);
  return { w, d, erreurs, carte: d.querySelector('.ov-credits .credit-card') };
}
let a = await apercu(null, { active: false });
check('vue d\'ensemble, site hors prépaiement : aucune carte', !a.carte);
a.w.close();
a = await apercu({ code: 'DPP', meter: 'woyofal', custom: false }, resume({ tips: ["Pour tenir jusqu'au 1er du mois prochain : au moins 58 kWh (environ 6 200 FCFA)."] }));
check('vue d\'ensemble, site prépayé : carte avec crédit et date', Boolean(a.carte) && /12,4 kWh/.test(txt(a.d, '.ov-credits')) && /Avant le /.test(txt(a.d, '.ov-credits')), txt(a.d, '.ov-credits'));
check('vue d\'ensemble : une seule carte réunit Compteur prépayé et Recharges Woyofal', a.d.querySelectorAll('.ov-credits > section').length === 1 && /Compteur prépayé/.test(txt(a.d, '.ov-credits > section h2')) && /Crédit et conseils d'achat/.test(txt(a.d, '.ov-credits')) && /Recharges Woyofal/.test(txt(a.d, '.ov-credits')) && /Prévision jusqu'au 1er janvier/.test(txt(a.d, '.ov-credits')) && /84,05 FCFA, taxe communale comprise/.test(txt(a.d, '.ov-credits')) && a.d.querySelectorAll('.ov-credits .card .card').length === 0 && !/Achats de décembre/.test(txt(a.d, '.ov-credits')), txt(a.d, '.ov-credits').slice(0, 300));
check('vue d\'ensemble : pas de bande quand le crédit suffit', !a.d.querySelector('.credit-band'));
check('vue d\'ensemble : montants du conseil et lien pour noter une recharge', /6[\s  ]?200 FCFA/.test(txt(a.d, '.ov-credits')) && a.d.querySelector('.ov-credits a[href="#settings"]')?.textContent === 'Noter une recharge');
a.w.close();
a = await apercu({ code: 'DPP', meter: 'woyofal', custom: false }, resume({ next: { by: Date.now() + 0.2 * jour, inDays: 0.2, urgent: true, marginDays: 2 } }));
check('vue d\'ensemble, crédit presque épuisé : « À recharger maintenant » en orange', /À recharger maintenant/.test(txt(a.d, '.ov-credits')) && Boolean(a.d.querySelector('.ov-credits .warn-t')), txt(a.d, '.ov-credits'));
a.w.close();
a = await apercu({ code: 'DPP', meter: 'woyofal', custom: false }, resume({ credit: null, next: null, tips: [] }));
check('vue d\'ensemble, sans lecture : « Non renseigné », aucune ligne de date inventée', /Non renseigné/.test(txt(a.d, '.ov-credits')) && !/Prochaine recharge|Date inconnue/.test(txt(a.d, '.ov-credits')), txt(a.d, '.ov-credits'));
a.w.close();
a = await apercu({ code: 'DPP', meter: 'woyofal', custom: false }, resume({ credit: null, next: null, reading: { kwh: 6, at: Date.now() - 3600000 }, tips: [] }));
check('vue d\'ensemble, lecture sans consommation mesurée : lecture montrée, pas de crédit estimé', /6,0 kWh lus le/.test(txt(a.d, '.ov-credits')) && /ne peut pas être estimé/.test(txt(a.d, '.ov-credits')), txt(a.d, '.ov-credits'));
a.w.close();
a = await apercu({ code: 'DPP', meter: 'woyofal', custom: false }, resume({ low: true }));
check('vue d\'ensemble, crédit bas : bande avec le bouton Noter une recharge', /Compteur prépayé/.test(txt(a.d, '.credit-band')) && a.d.querySelector('.credit-band a[href="#settings"]')?.textContent === 'Noter une recharge', txt(a.d, '.credit-band'));
a.w.close();

// Compte limité à certains sites : le serveur rend `counts: null` pour le contrôle d'accès, la vue d'ensemble doit s'afficher
{
  const acces = { ...(donnees.access || { terminals: [], detected: [] }), counts: null };
  const { w, d, erreurs } = fenetre('#overview', '../admin/index.html', '../dist-essai/admin.js', (route, o) => (route === 'access' ? acces : route === 'local-sites' ? donnees['local-sites'] : donnees[`${o.method || 'GET'} ${route}`] ?? donnees[route]));
  await attendre(500);
  check('compte limité (totaux d\'accès absents) : la vue d\'ensemble s\'affiche', d.querySelectorAll('#page-overview .ov-stat, #page-overview dl > div, #page-overview .stat').length > 0 || /Équipements en ligne/.test(txt(d, '#page-overview')), txt(d, '#page-overview').slice(0, 200));
  check('compte limité : aucune erreur dans la page', !erreurs.some((e) => /counts|null/.test(String(e))), erreurs.slice(0, 2).join(' | '));
  w.close();
}

console.log(`${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
