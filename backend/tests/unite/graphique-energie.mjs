// Graphique de consommation, sans réseau : barres des trois périodes, source choisie, valeurs absentes, comparaison sur la même durée, coût.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const graphique = require('../../modules/energie/service/graphique.js');
const { Meters } = require('../../modules/energie/service/compteurs.js');
const { Economies, dayKey } = require('../../modules/energie/service/economies.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)?.slice(0, 600)}`}`); };
const at = (m, d, h = 0, mn = 0) => new Date(2026, m - 1, d, h, mn).getTime();
const presque = (a, b, e = 0.02) => a !== null && Math.abs(a - b) <= e;

// ---------- Barres ----------
let f = graphique.frame('day', at(12, 16, 9, 30));
check('jour : 12 barres de 2 h depuis minuit', f.bars.length === 12 && f.bars[0].ts === at(12, 16) && f.bars[11].end === at(12, 17) && f.before[0].ts === at(12, 15));
f = graphique.frame('week', at(12, 16, 9)); // mercredi
check('semaine : du lundi au dimanche', f.bars.length === 7 && f.bars[0].ts === at(12, 14) && f.bars[6].end === at(12, 21) && f.before[0].ts === at(12, 7));
check('semaine vue un dimanche : la même', graphique.frame('week', at(12, 20, 23)).bars[0].ts === at(12, 14) && graphique.frame('week', at(12, 21)).bars[0].ts === at(12, 21));
f = graphique.frame('month', at(3, 31, 9));
check('mois : une barre par jour, mois précédent plus court', f.bars.length === 31 && f.before.length === 28 && f.before[0].ts === at(2, 1));
f = graphique.frame('month', at(1, 5));
check('janvier : décembre de l\'année d\'avant', f.before.length === 31 && f.before[0].ts === new Date(2025, 11, 1).getTime());

// ---------- Compteur général ----------
const dir = mkdtempSync(join(tmpdir(), 'yax-graph-'));
const config = { meters: [], solar: [], currency: 'FCFA' };
const commun = { config, save: () => {}, dataDir: dir, client: () => ({}) };
const meters = new Meters(commun), solar = new Meters({ ...commun, key: 'solar', folder: 'solaire', stateFile: 'solaire.json', prefix: 'solaire' });
meters.add({ id: 'compteur-a', name: 'Compteur du bâtiment', host: 'x', site: 'annexe' });
solar.add({ id: 'solaire-a', name: 'Panneaux', host: 'y', site: 'annexe' });
const M = meters.get('compteur-a'), S = solar.get('solaire-a');
const remplir = (m, a, b, w) => { for (let t = a; t < b; t += 600000) { const h = new Date(t).getHours(), wh = w(t) / 6; m.windows.push({ ts: t, avgW: w(t), maxW: w(t), wh, peakWh: h >= 19 && h < 23 ? wh : 0, span: 590000 }); } };
const T = {}; // prix du second site, posé plus loin
const magasin = new Map();
const store = { history: (id, a) => (magasin.get(id) || []).filter((b) => b.ts >= a) };
const devices = new Map([['clim', { cfg: { id: 'clim', name: 'Clim' } }], ['lampe', { cfg: { id: 'lampe', name: 'Lampe' } }], ['neuf', { cfg: { id: 'neuf', name: 'Jamais raccordé' } }]]);
const sites = { of: (c) => c?.site || 'principal', has: (s) => ['principal', 'annexe'].includes(s), tariff: (s) => (s === 'principal' ? 100 : T.annexe ?? null), list: () => [{ id: 'principal' }, { id: 'annexe' }], name: (s) => s };
const economies = new Economies({ config, file: join(dir, 'economies.json'), store, devices: () => devices, sites, isOffHours: (ts) => { const h = new Date(ts).getHours(); return h < 8 || h >= 18; } });
const app = { config, meters, localSites: sites, economies, solarOfSite: (s) => solar.list().find((c) => c.site === s) || null, solar };
graphique.fonctions(app);
let t0 = 0; // un cache de 30 s : chaque appel de l'essai a sa propre heure
const chart = (q, now) => app.energyChart(q, now + (t0 += 1));
const refus = (q) => { try { chart(q, at(12, 16, 9)); return null; } catch (e) { return e.status; } };

check('refus : site, période, source inconnus (400)', refus({ site: 'x' }) === 400 && refus({ period: 'an' }) === 400 && refus({ source: 'x' }) === 400);
check('refus : pas de compteur ni de solaire sur ce site (404)', refus({ source: 'meter' }) === 404 && refus({ source: 'solar' }) === 404);

// Hier 1 kW toute la journée, aujourd'hui 1,5 kW jusqu'à 9 h 30
remplir(M, at(12, 15), at(12, 16), () => 1000); remplir(M, at(12, 16), at(12, 16, 9, 30), () => 1500);
let r = chart({ site: 'annexe' }, at(12, 16, 9, 30));
check('auto : compteur général du site', r.source === 'meter' && r.name === 'Compteur du bâtiment' && r.period === 'day' && r.currency === 'FCFA' && r.from === at(12, 16) && r.to === at(12, 17), r);
check('barres : mesurées, en cours, à venir', r.bars[0].kwh === 3 && r.bars[4].kwh === 2.25 && r.bars[4].future === false && r.bars[5].kwh === null && r.bars[5].future === true, r.bars);
check('hors horaires null pour un compteur, pointe donnée', r.bars[0].offKwh === null && r.bars[0].peakKwh === 0);
check('total, part mesurée, rien ne manque depuis minuit', r.kwh === 14.25 && r.coverage === 100 && r.since === null, r);
check('hier sur la même durée : +50 %', r.previous.kwh === 9.5 && r.previous.coverage === 100 && r.cmpPct === 50, r);
check('sans prix : pas de montant', r.cost === null, r.cost);
T.annexe = 100;
check('prix du kWh du site', chart({ site: 'annexe' }, at(12, 16, 9, 31) + 60000).cost === 1425);
meters.setContract('compteur-a', { peakPrice: 200, offPrice: 50, subscribedKw: 10, fixedPerKw: 1000 });
r = chart({ site: 'annexe' }, at(12, 15, 23, 59));
check('prix de pointe et hors pointe de l\'abonnement, sans prime fixe', r.cost === 4 * 200 + 20 * 50 && r.bars[9].peakKwh === 1 && r.bars[10].peakKwh === 2 && r.bars[11].peakKwh === 1, { c: r.cost, b: r.bars.map((b) => b.peakKwh) });
check('hier sans mesure : pas d\'écart', r.previous.kwh === null && r.previous.coverage === 0 && r.cmpPct === null, r.previous);

// Mesures commencées à 6 h : dit, et pas de comparaison
M.windows = M.windows.filter((w) => w.ts < at(12, 16) || w.ts >= at(12, 16, 6));
r = chart({ site: 'annexe' }, at(12, 16, 9, 30) + 120000);
check('mesures depuis 6 h : dit, barres d\'avant absentes et non nulles', r.since === at(12, 16, 6) && r.bars[0].kwh === null && r.bars[0].future === false && r.coverage < 40, r);
check('moins de 80 % de la durée : pas d\'écart', r.cmpPct === null && r.previous.kwh > 9, r);

r = chart({ site: 'annexe', source: 'solar' }, at(12, 16, 12));
check('solaire sans mesure : null partout', r.source === 'solar' && r.kwh === null && r.coverage === 0 && r.cost === null && r.since === null, r);
remplir(S, at(12, 16), at(12, 16, 12), (t) => (new Date(t).getHours() >= 6 ? 2000 : 0));
r = chart({ site: 'annexe', source: 'solar' }, at(12, 16, 12) + 60000);
check('solaire : production, ni montant, ni pointe, ni hors horaires', r.kwh === 12 && r.name === 'Panneaux' && r.cost === null && r.bars[3].kwh === 4 && r.bars[3].peakKwh === null && r.bars[3].offKwh === null && r.bars[0].kwh === 0, r);
check('le compteur ne change pas avec le solaire', chart({ site: 'annexe', source: 'meter' }, at(12, 16, 9, 30) + 240000).kwh === 5.25);

// ---------- Équipements suivis ----------
const mesures = (id, a, b, w) => { const l = magasin.get(id) || []; for (let t = a; t < b; t += 300000) l.push({ ts: t, energyWh: w / 12, avgPower: w }); magasin.set(id, l); };
mesures('clim', at(12, 15), at(12, 16, 9, 30), 1200); mesures('lampe', at(12, 15), at(12, 16, 9, 30), 120);
r = chart({ source: 'devices' }, at(12, 16, 9, 30));
check('équipements suivis : énergie, hors horaires, pas de pointe', r.source === 'devices' && r.name === 'Équipements suivis' && presque(r.kwh, 12.54) && presque(r.bars[0].offKwh, 2.64) && r.bars[4].offKwh === 0 && r.bars[0].peakKwh === null, r);
check('même consommation qu\'hier : 0 %', r.cmpPct === 0 && r.coverage === 100 && r.cost === 1254, r);
check('auto sans compteur général : équipements', chart({}, at(12, 16, 9, 30) + 40000).source === 'devices');
check('équipements d\'un autre site : pas comptés', chart({ site: 'annexe', source: 'devices' }, at(12, 16, 9, 30)).kwh === null);
magasin.set('lampe', magasin.get('lampe').filter((b) => b.ts >= at(12, 16)));
r = chart({ source: 'devices' }, at(12, 16, 9, 30) + 80000);
check('un équipement sans mesure hier : pas d\'écart', r.cmpPct === null && r.previous.kwh > 0, r.previous);

// Semaine et mois : journées closes d'après les résumés du bilan, sans mesures détaillées
magasin.clear();
const jour = (m, d, wh, n = 288) => { economies.state.days[dayKey(at(m, d))] = { clim: { wh, offWh: wh / 4, onMin: 60, n } }; };
for (let d = 1; d <= 30; d++) jour(11, d, 1000);
for (let d = 1; d <= 15; d++) jour(12, d, 2000);
mesures('clim', at(12, 16), at(12, 16, 12), 500);
r = chart({ source: 'devices', period: 'month' }, at(12, 16, 12));
check('mois : 31 barres, résumés et journée en cours', r.bars.length === 31 && r.bars[0].kwh === 2 && r.bars[0].offKwh === 0.5 && r.bars[15].kwh === 6 && r.bars[16].future && r.kwh === 36, r);
check('mois précédent sur les mêmes jours complets : +100 %', r.previous.kwh === 15 && r.previous.coverage === 100 && r.cmpPct === 100, r.previous);
r = chart({ source: 'devices', period: 'week' }, at(12, 16, 12));
check('semaine : lundi à dimanche', r.bars.length === 7 && r.kwh === 10 && r.bars[0].kwh === 2 && r.bars[3].kwh === null, r);
check('semaine : mercredi dernier sans mesure, moins de 80 % de la durée : pas d\'écart', chart({ source: 'devices', period: 'week' }, at(12, 16, 13)).cmpPct === null);
jour(12, 14, 2000, 20); jour(12, 15, 2000, 20); jour(12, 7, 2000, 20);
check('journées mesurées à moins de 80 % : pas d\'écart', chart({ source: 'devices', period: 'month' }, at(12, 16, 12) + 60000).cmpPct !== null && chart({ source: 'devices', period: 'week' }, at(12, 15, 0, 1)).cmpPct === null);
for (let d = 1; d <= 30; d++) jour(11, d, 1);
check('période précédente presque nulle : pas de pourcentage', chart({ source: 'devices', period: 'month' }, at(12, 16, 12) + 120000).cmpPct === null);
r = chart({ source: 'devices', period: 'month' }, at(1, 1, 0, 0) + 365 * 86400000);
check('premier instant du mois : rien de mesuré, aucune erreur', r.kwh === null && r.coverage === 0 && r.cmpPct === null && r.bars.filter((b) => !b.future).length === 1, r);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
