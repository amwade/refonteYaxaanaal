// Anomalies de consommation : règles chiffrées, réglages, état (sans réseau)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url);
const A = require('../../modules/energie/service/anomalies');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };

const DAY = 86400000;
const noon = (ts) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime(); };
const now = new Date(2026, 11, 18, 10, 0).getTime();           // vendredi 18 déc. 2026, 10 h
const day = (n) => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n).getTime(); };
const key = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// jours : { 'AAAA-MM-JJ': { id: { wh, offWh, onMin, n } } } ; n = 288 tranches de 5 min
const mkDays = (id, from, to, f) => { const out = {}; for (let n = from; n >= to; n--) { const r = f(n, day(n)); if (r) out[key(day(n))] = { [id]: { n: 288, offWh: 0, ...r } }; } return out; };
const kW = (w, h) => ({ wh: w * h, onMin: h * 60 });

// ----- puissance -----
let days = mkDays('ac', 35, 1, (n) => kW(n <= 3 ? 1500 : 1000, 8));
let list = A.usable(days, 'ac', 5);
let r = A.rulePuissance(list, A.settings().rules.puissance, now);
check('puissance : hausse de 50 % sur 3 jours ouvre', r.state === 'open' && r.reference === 1000 && r.observed === 1500 && r.gapPct === 50, JSON.stringify(r));
check('puissance : coût mensuel estimé (500 W × 8 h × 30)', Math.round(r.monthlyKwh) === 120, r.monthlyKwh);
check('puissance : texte avec chiffres', /1\s?500 W.*1\s?000 W.*50 %/.test(r.text), r.text);
days = mkDays('ac', 35, 1, (n) => kW(n === 2 ? 1500 : 1000, 8));
r = A.rulePuissance(A.usable(days, 'ac', 5), A.settings().rules.puissance, now);
check('puissance : un seul jour haut ne déclenche rien', r.state === 'ok', JSON.stringify(r));
days = mkDays('ac', 35, 1, (n) => kW(n <= 3 ? 1200 : 1000, 8));
r = A.rulePuissance(A.usable(days, 'ac', 5), A.settings().rules.puissance, now);
check('puissance : +20 % sous le seuil de 25 % : rien', r.state === 'ok', JSON.stringify(r));
days = mkDays('ac', 5, 1, (n) => kW(n <= 3 ? 1500 : 1000, 8));
r = A.rulePuissance(A.usable(days, 'ac', 5), A.settings().rules.puissance, now);
check('puissance : référence trop courte, « pas assez de mesures »', r.state === 'wait' && /Pas assez de mesures/.test(r.text), JSON.stringify(r));
days = mkDays('ac', 35, 1, (n) => ({ ...kW(n <= 3 ? 1500 : 1000, 8), n: n === 2 ? 100 : 288 }));
r = A.rulePuissance(A.usable(days, 'ac', 5), A.settings().rules.puissance, now);
check('puissance : un jour à moins de 80 % de mesures est écarté, pas de décision', r.state !== 'open', JSON.stringify(r));
days = mkDays('ac', 35, 1, (n) => kW(n <= 3 ? 1500 : 1000, 8)); delete days[key(day(1))];
r = A.rulePuissance(A.usable(days, 'ac', 5), A.settings().rules.puissance, now);
check('puissance : hier manquant, rien', r.state === 'ok', JSON.stringify(r));

// ----- duree -----
days = mkDays('lamp', 60, 1, (n, d) => kW(100, new Date(d).getDay() === 4 && n === 1 ? 14 : 8));   // hier = jeudi 17
list = A.usable(days, 'lamp', 5);
check('duree : hier est un jeudi', new Date(day(1)).getDay() === 4);
r = A.ruleDuree(list, A.settings().rules.duree, now);
check('duree : 14 h au lieu de 8 h ouvre', r.state === 'open' && r.reference === 480 && r.observed === 840 && r.unit === 'min', JSON.stringify(r));
check('duree : texte avec les deux durées', /14 h 00.*8 h 00/.test(r.text), r.text);
days = mkDays('lamp', 60, 1, (n, d) => kW(100, new Date(d).getDay() === 4 && n === 1 ? 9 : 8));
r = A.ruleDuree(A.usable(days, 'lamp', 5), A.settings().rules.duree, now);
check('duree : 9 h contre 8 h : rien (moins de 50 % et de 2 h)', r.state === 'ok', JSON.stringify(r));
days = mkDays('lamp', 10, 1, (n, d) => kW(100, new Date(d).getDay() === 4 && n === 1 ? 14 : 8));
r = A.ruleDuree(A.usable(days, 'lamp', 5), A.settings().rules.duree, now);
check('duree : moins de 4 semaines comparables : « pas assez de mesures »', r.state === 'wait', JSON.stringify(r));

// ----- fond (compteur) -----
const win = (ts, avgW, span = 600000) => ({ ts, avgW, maxW: avgW, wh: 0, span });
const off = (ts) => { const h = new Date(ts).getHours(); return h >= 20 || h < 6; };
const windows = [];
for (let n = 17; n >= 1; n--) {
  const evening = day(n); const base = n <= 3 ? 1400 : 1000;       // nuits récentes à 1,4 kW au lieu de 1 kW
  for (let t = evening + 21 * 3600000; t < evening + 29 * 3600000; t += 600000) windows.push(win(t, base + (t % 1800000 === 0 ? 300 : 0)));
}
r = A.ruleFond(windows, A.settings().rules.fond, now, off);
check('fond : +40 % sur 3 nuits ouvre', r.state === 'open' && r.reference === 1000 && r.observed === 1400, JSON.stringify(r));
check('fond : coût mensuel positif', r.monthlyKwh > 90, r.monthlyKwh);
const flat = windows.map((w) => ({ ...w, avgW: 1000 }));
r = A.ruleFond(flat, A.settings().rules.fond, now, off);
check('fond : nuits stables, rien', r.state === 'ok', JSON.stringify(r));
const small = windows.map((w) => ({ ...w, avgW: w.avgW < 1100 ? 100 : 130 }));
r = A.ruleFond(small, A.settings().rules.fond, now, off);
check('fond : +30 % mais moins de 200 W d\'écart : rien', r.state === 'ok', JSON.stringify(r));
r = A.ruleFond(windows.slice(-30), A.settings().rules.fond, now, off);
check('fond : peu de nuits mesurées : « pas assez de mesures »', r.state === 'wait', JSON.stringify(r));

// ----- pic -----
const pw = [];
for (let n = 20; n >= 2; n--) for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m += 10) pw.push(win(day(n) + h * 3600000 + m * 60000, 20000));
pw.push(win(day(1) + 15 * 3600000, 30000));
r = A.rulePic(pw, now);
check('pic : 30 kW face à 20 kW ouvre (information)', r.state === 'open' && r.observed === 30 && r.reference === 20 && r.unit === 'kW', JSON.stringify(r));
r = A.rulePic(pw.slice(-100).concat([win(day(1) + 15 * 3600000, 30000)]), now);
check('pic : moins de 7 jours de compteur : « pas assez de mesures »', r.state === 'wait', JSON.stringify(r));
pw[pw.length - 1] = win(day(1) + 15 * 3600000, 19000);
check('pic : sous le maximum, rien', A.rulePic(pw, now).state === 'ok');

// ----- réglages -----
const s = A.settings({ rules: { puissance: { pct: 40 }, duree: { on: false } } });
check('réglages : valeur enregistrée prise, le reste par défaut', s.rules.puissance.pct === 40 && s.rules.puissance.days === 3 && s.rules.duree.on === false && s.rules.fond.on);
let err = null; try { A.checkSettings({ rules: { puissance: { pct: 2 } } }); } catch (e) { err = e; }
check('réglages : seuil hors limites refusé (400)', err && err.status === 400);
err = null; try { A.checkSettings({ rules: { inconnue: { on: true } } }); } catch (e) { err = e; }
check('réglages : règle inconnue refusée (400)', err && err.status === 400);
check('réglages : champ étranger ignoré', Object.keys(A.checkSettings({ rules: { pic: { pct: 10 } } }).rules.pic).length === 0);
check('médiane', A.median([3, 1, 2]) === 2 && A.median([1, 2, 3, 4]) === 2.5 && A.median([]) === null);

// ----- classe : ouverture, un seul message, résolution, ignorer -----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anom-'));
const events = [], sent = [];
const devs = new Map([['ac', { cfg: { id: 'ac', name: 'Climatiseur salle 3', onThresholdW: 3 }, online: true, status: { relay: true, output: true, apower: 0 } }]]);
const days2 = mkDays('ac', 35, 1, (n) => kW(n <= 3 ? 1500 : 1000, 8));
const mk = () => new A.Anomalies({ config: {}, file: path.join(dir, 'a.json'), devices: () => devs, meters: null, economies: { state: { days: days2 } }, sites: { of: () => 'principal', tariff: () => 100 },
  isOffHours: () => false, logEvent: (...a) => events.push(a), notify: (m) => sent.push(m) });
const an = mk();
an.run(now);
let l = an.list();
check('classe : une anomalie ouverte pour l\'équipement', l.items.length === 1 && l.items[0].status === 'open' && l.items[0].rule === 'puissance' && l.items[0].target === 'ac');
check('classe : coût mensuel en FCFA (120 kWh × 100)', l.items[0].monthlyCost === 12000, l.items[0].monthlyCost);
check('classe : un message envoyé, au niveau avertissement, module énergie', sent.length === 1 && sent[0].level === 'warning' && sent[0].module === 'energie');
check('classe : message sans adresse IP', !/\d+\.\d+\.\d+\.\d+/.test(JSON.stringify(sent)));
an.run(now + 3600000);
check('classe : second calcul, pas de nouveau message ni doublon', sent.length === 1 && an.list().items.length === 1);
check('classe : compteur de la supervision', an.count() === 1 && an.count('autre') === 0);
const id = l.items[0].id;
an.ignore(id, { days: 30, reason: 'Salle en travaux' }, 'Admin · poste');
check('classe : ignorée, sortie du compteur', an.count() === 0 && an.list().items[0].status === 'ignored' && an.list().items[0].ignoreReason === 'Salle en travaux');
an.run(now + 7200000);
check('classe : ignorée, pas rouverte au calcul suivant', an.list({ status: 'open' }).items.length === 0 && sent.length === 1);
an.reopen(id, 'Admin · poste');
check('classe : rouverte à la main', an.count() === 1);
check('classe : ignorer une durée inconnue refusé', (() => { try { an.ignore(id, { days: 5 }); } catch (e) { return e.status === 400; } })());
check('classe : anomalie inconnue 404', (() => { try { an.ignore('x', {}); } catch (e) { return e.status === 404; } })());
for (const k of Object.keys(days2)) days2[k].ac = { n: 288, wh: 8000, offWh: 0, onMin: 480 };   // retour à 1 kW
an.run(now + 86400000);
check('classe : retour à la référence, anomalie terminée', an.list().items[0].status === 'resolved' && an.count() === 0);
check('classe : état gardé sur disque', JSON.parse(fs.readFileSync(path.join(dir, 'a.json'), 'utf8')).items.length === 1);
const an2 = mk();
check('classe : relu au démarrage', an2.list().items.length === 1);
check('classe : journal des ouverture et fin', events.filter((e) => e[1] === 'anomaly').length === 2);

// ----- courbe d'une fiche -----
const se = an.series(id, now + 86400000);
check('courbe : unité W, au plus 36 jours, une valeur par jour', se.unit === 'W' && se.points.length > 20 && se.points.length <= 36 && se.points.every((x) => typeof x.ts === 'number'), se.points.length);
check('courbe : référence rendue et jours signalés', se.reference > 0 && se.points.some((x) => x.flagged), JSON.stringify(se.reference));
check('courbe : anomalie inconnue 404', (() => { try { an.series('x'); } catch (e) { return e.status === 404; } })());

// ----- allumé sans consommer -----
const sc = new A.Anomalies({ config: {}, file: path.join(dir, 'b.json'), devices: () => devs, meters: null, economies: { state: { days: {} } }, sites: { of: () => 'principal', tariff: () => 100 },
  isOffHours: () => false, logEvent: () => {}, notify: (m) => sent.push(m) });
const s0 = sent.length, set = sc.settings();
sc.watchIdle(now, set);
check('sansconso : début de suivi, rien avant 30 min', sc.list().items.length === 0);
sc.watchIdle(now + 20 * 60000, set);
check('sansconso : 20 min, rien', sc.list().items.length === 0);
sc.watchIdle(now + 31 * 60000, set);
check('sansconso : 31 min, anomalie ouverte et un message', sc.list().items.length === 1 && sent.length === s0 + 1);
sc.watchIdle(now + 40 * 60000, set);
check('sansconso : pas de doublon', sc.list().items.length === 1 && sent.length === s0 + 1);
devs.get('ac').status.apower = 800;
sc.watchIdle(now + 50 * 60000, set);
check('sansconso : la puissance revient, anomalie terminée', sc.list().items[0].status === 'resolved');
devs.get('ac').status.apower = 0; devs.get('ac').online = false;
sc.watchIdle(now + 60 * 60000, set); sc.watchIdle(now + 120 * 60000, set);
check('sansconso : module injoignable, jamais de décision', sc.list().items.length === 1 && sc.list().items[0].status === 'resolved');
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
