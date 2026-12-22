// Historique d'énergie (Economies.history), sans réseau : périodes, totaux par jour et par mois, sites, comparaison donnée
// seulement avec des mesures complètes, équipement retiré.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { Economies } = require('../../modules/energie/service/economies.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

const now = new Date(2026, 11, 12, 20, 0).getTime();
const key = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dir = mkdtempSync(join(tmpdir(), 'yax-hist-'));
const devices = new Map([
  ['clim', { cfg: { id: 'clim', name: 'Climatiseur', type: 'ac', building: 'A', room: 'Bureau' } }],
  ['lampe', { cfg: { id: 'lampe', name: 'Lampe', type: 'light' } }]
]);
const sites = { list: () => [{ id: 'principal' }, { id: 'maison' }], of: (c) => c?.site || 'principal', tariff: (s) => (s === 'maison' ? null : 100), name: (s) => s };
const aujourdhui = { clim: [{ ts: new Date(2026, 11, 12, 10, 0).getTime(), energyWh: 500, avgPower: 6000 }], lampe: [] };
const mk = (s = null) => {
  const e = new Economies({ config: { currency: 'FCFA', tariffPerKwh: 100 }, file: join(dir, 'eco.json'), store: { history: (id) => aujourdhui[id] || [] },
    devices: () => devices, isOffHours: () => false, sites: s });
  return e;
};
const jour = (wh, offWh, n = 288) => ({ wh, offWh, onMin: 60, n });

const e = mk();
for (let i = 1; i <= 59; i++) e.state.days[key(i)] = { clim: jour(i <= 29 ? 900 : 1000, 100), lampe: jour(100, 0) };
let h = e.history('30d', now);
check('30 jours : 30 barres, la dernière est aujourd’hui', h.buckets.length === 30 && h.buckets.at(-1).key === key(0), h.buckets.length);
check('aujourd’hui : lu dans les mesures en cours', h.buckets.at(-1).d.clim[0] === 500, h.buckets.at(-1));
check('jour passé : énergie et hors horaires par équipement', h.buckets[0].d.clim[0] === 900 && h.buckets[0].d.clim[1] === 100 && h.buckets[0].d.lampe[0] === 100, h.buckets[0]);
const c = h.devices.find((d) => d.id === 'clim');
check('comparaison : journées complètes, aujourd’hui exclu', c.cmp.ok && c.cmp.wh === 29 * 900 && c.cmp.prevWh === 29 * 1000, c.cmp);
check('jours d’avant, dans l’ordre des barres (courbe du cumul)', h.previous.length === 29 && h.previous[0].clim === 1000 && h.previous.every((d) => d.lampe === 100), h.previous?.slice(0, 2));
check('lieu et tarif de l’équipement', c.building === 'A' && c.room === 'Bureau' && c.tariff === 100, c);
h = e.history('7d', now);
check('7 jours : 7 barres, 6 jours complets comparés', h.buckets.length === 7 && h.devices.find((d) => d.id === 'clim').cmp.wh === 6 * 900);

e.state.days[key(40)] = { clim: jour(1000, 100, 100), lampe: jour(100, 0, 100) };
for (let i = 41; i <= 52; i++) e.state.days[key(i)] = {};
h = e.history('30d', now);
check('mesures incomplètes avant : pas de comparaison', h.devices.every((d) => d.cmp.ok === false), h.devices.map((d) => d.cmp));

h = e.history('12m', now);
check('12 mois : 12 barres, la dernière est le mois en cours', h.buckets.length === 12 && h.buckets.at(-1).key === '2026-12' && h.buckets[0].key === '2026-01', h.buckets.map((b) => b.key));
check('12 mois : somme du mois', h.buckets.at(-1).d.clim[0] === 11 * 900 + 500, h.buckets.at(-1).d.clim);
check('12 mois : pas de comparaison', h.devices.every((d) => d.cmp === null) && h.previous.length === 0);
check('mois sans mesure : barre vide', Object.keys(h.buckets[0].d).length === 0);
check('début des mesures donné', h.since === key(59), h.since);

e.state.days[key(3)].ancien = jour(50, 0);
e.state.meta.ancien = { name: 'Radiateur', type: 'other', room: 'Hall', building: 'B' };
h = e.history('7d', now);
const r = h.devices.find((d) => d.id === 'ancien');
check('équipement retiré : gardé avec son nom et son lieu', r?.removed === true && r.name === 'Radiateur' && r.building === 'B', r);

const m = mk();
for (let i = 1; i <= 41; i++) m.state.days[key(i)] = { clim: jour(i <= 11 ? 900 : 1000, 0), lampe: jour(100, 0) };
h = m.history('month', now);
const mc = h.devices.find((d) => d.id === 'clim');
check('mois en cours : du 1er à aujourd’hui', h.buckets.length === 12 && h.buckets[0].key === '2026-12-01', h.buckets.map((b) => b.key));
check('mois en cours : mêmes jours du mois précédent (1er au 11)', h.days === 11 && h.previous.length === 11 && mc.cmp.ok && mc.cmp.wh === 11 * 900 && mc.cmp.prevWh === 11 * 1000, [h.days, mc.cmp]);
h = m.history('month', new Date(2026, 11, 1, 9, 0).getTime());
check('le 1er du mois : rien à comparer', h.days === 0 && h.buckets.length === 1 && h.previous.length === 0, [h.days, h.buckets.length]);
// 31 mars face à février (28 jours) : la comparaison s'arrête au 28
const mars = new Date(2027, 2, 31, 9, 0).getTime();
for (let d = new Date(2027, 1, 1); d < new Date(2027, 2, 31); d.setDate(d.getDate() + 1)) m.state.days[`2027-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`] = { clim: jour(1000, 0) };
h = m.history('month', mars);
const c3 = h.devices.find((d) => d.id === 'clim');
check('mois précédent plus court : 28 jours de chaque côté', h.days === 28 && c3.cmp.wh === 28000 && c3.cmp.prevWh === 28000, [h.days, c3.cmp]);

devices.get('lampe').cfg.site = 'maison';
const f = mk(sites);
for (let i = 1; i <= 9; i++) f.state.days[key(i)] = { clim: jour(900, 0), lampe: jour(100, 0) };
h = f.history('7d', now, 'maison');
check('site : seuls ses équipements', h.devices.map((d) => d.id).join() === 'lampe' && !h.buckets[0].d.clim, h.devices);
check('site sans tarif : tarif absent, pas zéro', h.devices[0].tariff === null, h.devices[0]);
h = f.history('7d', now);
check('sans site choisi : tous les sites', h.devices.length === 2);

// 1 jour : une barre par heure commencée, hier sur la même durée
const t0 = new Date(2026, 11, 12).getTime(), H = 3600000;
const tr = [];
for (let m = 0; m < 24 * 60; m += 5) {
  tr.push({ ts: t0 - 86400000 + m * 60000, energyWh: 10, avgPower: 120 });
  tr.push({ ts: t0 + m * 60000, energyWh: m < 120 ? 20 : 30, avgPower: 240 });
}
const g = new Economies({ config: { currency: 'FCFA', tariffPerKwh: 100 }, file: join(dir, 'eco1.json'),
  store: { history: (id, from) => (id === 'clim' ? tr.filter((b) => b.ts >= from).sort((x, y) => x.ts - y.ts) : []) }, devices: () => devices, isOffHours: () => false, sites: null });
h = g.history('1d', t0 + 3 * H + 30 * 60000);
check('1 jour : une barre par heure commencée', h.period === '1d' && h.buckets.length === 4 && h.buckets[3].ts === t0 + 3 * H, h.buckets.map((b) => b.key));
check('1 jour : énergie de l’heure (kWh = puissance moyenne en kW)', h.buckets[0].d.clim[0] === 240 && h.buckets[2].d.clim[0] === 360, h.buckets.map((b) => b.d.clim));
check('1 jour : hier sur les mêmes heures', h.previous.length === 4 && h.previous[0].clim === 120 && h.previous[3].clim === 60, h.previous);
check('1 jour : comparaison seulement avec des mesures complètes', h.devices.find((d) => d.id === 'clim').cmp.ok === true, h.devices);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
