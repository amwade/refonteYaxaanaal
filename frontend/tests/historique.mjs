// Historique d'énergie et répartition (page Domotique et énergie) dans un navigateur simulé : totaux, coût, périodes,
// regroupements, bâtiment choisi, comparaison seulement avec des mesures complètes, erreur et absence de mesure.
import { JSDOM, VirtualConsole } from 'jsdom';
import { lire, sansScripts } from './comparaison.mjs';

const attendre = (ms = 60) => new Promise((ok) => setTimeout(ok, ms));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${detail}`}`); };

const jour = (i) => new Date(2026, 11, 12 - 29 + i).getTime();
const appareil = (id, name, building, room, tariff, cmp) => ({ id, name, type: 'ac', building, room, removed: false, site: 'principal', tariff, cmp });
const historique = {
  period: '30d', currency: 'FCFA', since: '2026-10-14',
  devices: [appareil('clim', 'Climatiseur', 'Bâtiment A', 'Bureau', 100, { wh: 29000, prevWh: 58000, ok: true }),
    appareil('frigo', 'Réfrigérateur', 'Bâtiment B', 'Cantine', 100, { wh: 14500, prevWh: 14500, ok: true })],
  buckets: Array.from({ length: 30 }, (_, i) => ({ key: `j${i}`, ts: jour(i), d: { clim: [1000, 100], frigo: [500, 300] } })),
  previous: Array.from({ length: 29 }, () => ({ clim: 2000, frigo: 500 }))
};
let reponse = historique;
const mois = {
  period: 'month', currency: 'FCFA', since: '2026-10-14', days: 11,
  devices: [appareil('clim', 'Climatiseur', 'Bâtiment A', 'Bureau', 100, { wh: 9000, prevWh: 10000, ok: true })],
  buckets: Array.from({ length: 12 }, (_, i) => ({ key: `m${i}`, ts: new Date(2026, 11, 1 + i).getTime(), d: { clim: [1000, 0] } }))
};
const api = (route, url) => {
  if (route === 'energy/history') return url.includes('period=month') ? mois : reponse;
  if (route === 'config') return { bucketMinutes: 5, tariffPerKwh: 100, currency: 'FCFA', siteName: 'Essai', occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] } };
  if (route === 'auth/me') return { user: null };
  if (route === 'devices') return historique.devices.map((d) => ({ ...d, relay: true, online: true, output: false, typeLabel: 'Climatiseur' }));
  if (route === 'video') return { installed: false, running: false };
  if (route.endsWith('/history') || ['cameras', 'alarms', 'sensors'].includes(route)) return [];
  return undefined;
};

const erreurs = [];
const console_ = new VirtualConsole().on('jsdomError', (e) => erreurs.push(e.message)).on('error', (...a) => erreurs.push(a.join(' '))).on('warn', () => {});
const dom = new JSDOM(sansScripts('../index.html'), { runScripts: 'outside-only', url: 'http://127.0.0.1/#devices', virtualConsole: console_ });
const w = dom.window, d = w.document;
w.setInterval = () => 0;
w.matchMedia = () => ({ matches: false, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.CSS = { escape: (s) => String(s) };
w.HTMLCanvasElement.prototype.getContext = function () { return { canvas: this, createLinearGradient: () => ({ addColorStop() {} }) }; };
w.Chart = class { static defaults = { font: {} }; constructor(ctx, cfg) { this.data = cfg.data; } update() {} destroy() {} };
w.fetch = async (url) => {
  const r = api(String(url).replace(/^\/api\/?/, '').split('?')[0], String(url));
  if (r === 'coupé') throw new w.TypeError('réseau');
  return r === undefined ? { status: 404, ok: false, json: async () => ({ error: 'Introuvable' }) } : { status: 200, ok: true, json: async () => structuredClone(r) };
};
w.eval(lire('../pages/theme.js'));
w.eval(lire('../dist-essai/supervision.js'));
await attendre(200);

const txt = (s) => (d.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim();
const bouton = (zone, nom) => [...d.querySelectorAll(`${zone} .seg button`)].find((b) => b.textContent.trim() === nom);
const lignes = () => [...d.querySelectorAll('#rep-card li .rep-n b')].map((b) => b.textContent);

check('tableau de bord : consommé ce mois, coût', txt('#k-month-box').includes('Consommé en décembre') && txt('#k-month') === '12,0' && /1\s200 FCFA/.test(txt('#k-month-c')), txt('#k-month-box'));
check('tableau de bord : écart sur les mêmes jours', txt('#k-month-s') === '10 % de moins que les mêmes jours de novembre', txt('#k-month-s'));
check('total et coût sur 30 jours', txt('#hist-card .eh-stats').includes('45,0 kWh') && /4\s500 FCFA/.test(txt('#hist-card .eh-stats')), txt('#hist-card .eh-stats'));
check('hors horaires', txt('#hist-card .eh-stats').includes('12,0 kWh'), txt('#hist-card .eh-stats'));
check('écart avec la période précédente : −40 %', txt('#hist-card .eh-stats').includes('−40 %'), txt('#hist-card .eh-stats'));
check('courbe du cumul : les deux périodes', d.querySelectorAll('#hist-card .eh-l path').length === 2 && txt('#hist-card .eh-cumul .eh-leg').includes('43,5 kWh') && txt('#hist-card .eh-cumul .eh-leg').includes('72,5 kWh'), txt('#hist-card .eh-cumul'));
check('30 barres', d.querySelectorAll('#hist-card .eh-b > span').length === 30);
check('répartition par équipement, le plus gros en premier', lignes().join() === 'Climatiseur,Réfrigérateur', lignes());
bouton('#rep-card', 'Bâtiment').click(); await attendre();
check('répartition par bâtiment avec part', lignes().join() === 'Bâtiment A,Bâtiment B' && txt('#rep-card li').includes('67 %'), txt('#rep-card li'));
d.querySelector('#hist-card .eh-b').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await attendre();
check('clavier : valeur du dernier jour lue', txt('#hist-card .eh-lect').includes('12 décembre'), txt('#hist-card .eh-lect'));

const select = d.querySelector('#site-pill select');
select.value = [...select.options].find((o) => o.textContent.includes('Bâtiment B')).value;
select.dispatchEvent(new w.Event('change', { bubbles: true })); await attendre();
check('bâtiment choisi : totaux de ce bâtiment', txt('#hist-card .eh-stats').includes('15,0 kWh') && txt('#hist-card .card-h p') === 'Bâtiment B', txt('#hist-card .eh-stats'));
check('bâtiment choisi : son écart (0 %)', txt('#hist-card .eh-stats').includes('0 %') && !txt('#hist-card .eh-stats').includes('−40 %'), txt('#hist-card .eh-stats'));

reponse = { ...historique, period: '7d', buckets: historique.buckets.slice(-7), devices: historique.devices.map((x) => ({ ...x, cmp: { ...x.cmp, ok: false } })) };
bouton('#hist-card', '7 jours').click(); await attendre(200);
check('mesures incomplètes : une seule courbe', d.querySelectorAll('#hist-card .eh-l path').length === 1, d.querySelectorAll('#hist-card .eh-l path').length);
check('mesures incomplètes : pas de pourcentage', txt('#hist-card .eh-stats').includes('pas de comparaison') && !txt('#hist-card .eh-stats').includes('%'), txt('#hist-card .eh-stats'));
const h0 = new Date(2026, 11, 12, 0).getTime();
reponse = { period: '1d', currency: 'FCFA', since: '2026-10-14', days: 1, devices: historique.devices.map((x) => ({ ...x, cmp: { wh: 3000, prevWh: 6000, ok: true } })),
  buckets: [0, 1, 2, 3].map((h) => ({ key: `0${h}`, ts: h0 + h * 3600000, d: { clim: [1000, 0], frigo: [500, 0] } })),
  previous: [0, 1, 2, 3].map(() => ({ clim: 2000, frigo: 1000 })) };
bouton('#hist-card', '1 jour').click(); await attendre(200);
check('1 jour : quatre barres par heure', d.querySelectorAll('#hist-card .eh-b > span').length === 4 && txt('#hist-card .eh-t').includes('Par heure'), txt('#hist-card .eh-t'));
check('1 jour : courbe de puissance moyenne en kW', txt('#hist-card .eh-cumul .eh-t') === 'Puissance moyenne par heure' && txt('#hist-card .eh-cumul .eh-y').includes('kW') && !txt('#hist-card .eh-cumul .eh-y').includes('kWh'), txt('#hist-card .eh-cumul'));
check('1 jour : repères en heures et comparaison à hier', txt('#hist-card .eh-x').includes('00 h') && txt('#hist-card .eh-stats').includes('Par rapport à hier') && txt('#hist-card .eh-stats').includes('−50 %'), txt('#hist-card .eh-stats'));
reponse = 'coupé';
bouton('#hist-card', '12 mois').click(); await attendre(200);
check('erreur : message et bouton Réessayer', txt('#hist-card .eh-vide').includes("n'a pas pu être lu") && txt('#hist-card .eh-vide button') === 'Réessayer', txt('#hist-card'));
reponse = { ...historique, period: '12m', buckets: [{ key: '2026-12', ts: jour(29), d: {} }], devices: [] };
d.querySelector('#hist-card .eh-vide button').click(); await attendre(200);
check('aucune mesure', txt('#hist-card .eh-vide') === 'Aucune mesure sur cette période.', txt('#hist-card'));
check('aucune mesure : répartition masquée', d.querySelector('#rep-card').hidden);
check('aucune erreur dans la page', !erreurs.length, erreurs.slice(0, 3).join(' | '));

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
