// Objectif de consommation du mois, sans réseau : progression, rythme de fin de mois, alertes à 80 % et au dépassement,
// objectif gardé pour les mois passés, sites.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { Economies } = require('../../modules/energie/service/economies.js');
const { LocalSites } = require('../../modules/sites/service/sites-locaux.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

const now = new Date(2026, 11, 12, 20, 0).getTime();
const dir = mkdtempSync(join(tmpdir(), 'yax-obj-'));
const devices = new Map([['clim', { cfg: { id: 'clim', name: 'Climatiseur', type: 'ac' } }]]);
const jour = (wh) => ({ clim: { wh, offWh: 0, onMin: 60, n: 288 } });
const config = { currency: 'FCFA', tariffPerKwh: 100 };
let aujourdhui = 2000, n = 0;
const mk = (extra = {}) => {
  const e = new Economies({ config, file: join(dir, `eco${n++}.json`), isOffHours: () => false, devices: () => devices,
    store: { history: () => [{ ts: new Date(2026, 11, 12, 10, 0).getTime(), energyWh: aujourdhui, avgPower: 100 }] }, ...extra });
  for (let i = 1; i <= 11; i++) e.state.days[`2026-12-${String(i).padStart(2, '0')}`] = jour(5000);
  return e;
};
const titres = (e) => e.objectiveAlerts(now).map((a) => a.title);

let e = mk();
e.updateObjectives(now);
check('sans objectif : rien', e.progress(now) === null && titres(e).length === 0 && e.month('2026-12', now).objective === null);
config.objectiveKwh = 200;
e.updateObjectives(now);
let p = e.progress(now);
check('consommation du mois et part', p.wh === 57000 && p.targetWh === 200000 && p.pct === 28, p);
check('rythme : 11 journées à 5 kWh, aujourd’hui compté une journée, 19 jours restants', p.projectedWh === 55000 + 5000 + 19 * 5000, p.projectedWh);
check('sous 80 % : aucune alerte', titres(e).length === 0, titres(e));
aujourdhui = 9000;
check('journée plus forte que la moyenne : comptée telle quelle', e.progress(now).projectedWh === 55000 + 9000 + 19 * 5000, e.progress(now).projectedWh);
aujourdhui = 2000;
config.objectiveKwh = 70;
e.updateObjectives(now);
let a = e.objectiveAlerts(now);
check('à 81 % : alerte 80 %', a.length === 1 && a[0].title === 'Objectif de décembre : 80 % atteint' && a[0].level === 'warning' && a[0].quiet === true, a);
check('texte : chiffres et rythme, sans appareil ni adresse', a[0].text === '57 kWh consommés sur un objectif de 70 kWh (81 %). Au rythme actuel : environ 155 kWh en fin de mois.', a[0].text);
config.objectiveKwh = 50;
e.updateObjectives(now);
check('dépassé : une seule alerte, sans celle des 80 %', titres(e).join() === 'Objectif de décembre dépassé', titres(e));
check('le mois suivant : plus d’alerte tant que rien n’est recalculé', e.objectiveAlerts(new Date(2027, 0, 1, 0, 1).getTime()).length === 0);

check('bilan du mois : objectif et part', JSON.stringify(e.month('2026-12', now).objective) === JSON.stringify({ targetWh: 50000, wh: 57000, pct: 114 }), e.month('2026-12', now).objective);
check('texte du bilan envoyé', e.reportMessage('2026-12', now).text.includes('Objectif du mois : 50 kWh, dépassé de 7 kWh (114 %)'));
check('historique du mois : progression', e.history('month', now).objective?.pct === 114 && e.history('30d', now).objective === null);
config.objectiveKwh = 500;
check('mois passé : l’objectif gardé ce mois-là, pas celui d’aujourd’hui', e.month('2026-12', new Date(2027, 0, 5).getTime()).objective.targetWh === 50000);
check('mois sans objectif gardé : aucun', e.month('2026-11', now).objective === null);
e = new Economies({ config, file: e.file, isOffHours: () => false, devices: () => devices, store: { history: () => [] } });
check('objectif gardé relu du fichier', e.state.targets['2026-12']?.principal === 50, e.state.targets);

const courte = mk({});
courte.state.days = { '2026-12-10': jour(5000), '2026-12-11': jour(5000) };
for (let i = 1; i <= 9; i++) courte.state.days[`2026-12-0${i}`] = {};
check('moins de 5 journées mesurées : pas de rythme', courte.progress(now).projectedWh === null, courte.progress(now));

const conf = { currency: 'FCFA', objectiveKwh: 60, localSites: [{ id: 'maison', name: 'Ma maison', objectiveKwh: 1000 }] };
devices.set('lampe', { cfg: { id: 'lampe', name: 'Lampe', type: 'light', site: 'maison' } });
const sites = new LocalSites({ config: conf, calendar: { publicView: () => ({}), today: () => ({}) } });
const s = mk({ config: conf, sites });
s.updateObjectives(now);
check('un objectif par site', s.progress(now, 'principal').targetWh === 60000 && s.progress(now, 'maison').targetWh === 1000000, [...s.objectives]);
check('alerte du seul site concerné', s.objectiveAlerts(now).map((x) => x.siteId).join() === 'principal', s.objectiveAlerts(now));
check('plusieurs sites sans choix : pas d’objectif d’ensemble', s.history('month', now).objective === null);

// Dans la liste des alertes de la passerelle : nom du site devant le titre quand il y en a plusieurs
const app = { devices: new Map(), cameras: new Map(), alarms: { alerts: () => [] }, access: { alerts: () => [] }, economies: mk({ config: { currency: 'FCFA', objectiveKwh: 50 } }), localSites: { multi: false }, cfgOfId: () => null };
require('../../modules/alertes/service/liste.js').fonctions(app);
const aujourdhuiReel = app.economies.progress(Date.now());
app.economies.objectives = new Map([['principal', { ...aujourdhuiReel, month: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`, wh: 60000 }]]);
let liste = app.alerts(false);
check('liste des alertes : l’objectif dépassé y est', liste.length === 1 && /dépassé/.test(liste[0].title) && liste[0].deviceId === 'objectif:principal', liste);
app.localSites = { multi: true, name: () => 'CPGE' };
liste = app.alerts(false);
check('plusieurs sites : nom du site devant le titre, une seule fois', liste[0].title.startsWith('CPGE · Objectif'), liste);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
