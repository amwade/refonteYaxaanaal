// Données du compteur général au pas demandé, sans réseau : tranches de 5 min gardées à côté de celles de 10, regroupement, CSV, classeur, refus.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const { Meters } = require('../../modules/energie/service/compteurs.js');
const x = require('../../modules/energie/service/compteur-export.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const at = (h, m = 0, d = 12) => new Date(2026, 11, d, h, m).getTime();
const erreur = (f) => { try { f(); return null; } catch (e) { return e; } };
const proche = (a, b, e = 0.01) => Math.abs(a - b) <= e;

// ---------- Pas ----------
check('pas : minutes, jours, 1 440 min = 1 jour', x.parseStep('5').minutes === 5 && x.parseStep('60').minutes === 60 && x.parseStep('1440').days === 1 && x.parseStep('7d').days === 7);
const mauvais = ['', '0', '3', '7', '1445', '0d', '32d', '-5', '5.5', 'abc', '1h', null, undefined];
check('pas refusés (400)', mauvais.every((v) => erreur(() => x.parseStep(v))?.status === 400), mauvais.filter((v) => erreur(() => x.parseStep(v))?.status !== 400));
check('libellés', ['5', '60', '90', '1d', '7d'].map((v) => x.stepLabel(x.parseStep(v))).join('|') === '5 min|1 h|1 h 30|1 jour|7 jours');

// ---------- Mesures : 9 h à 11 h le 12 (triphasé), relevé toutes les 10 s, 12 kW puis 18 kW de 9 h 05 à 9 h 10, coupure de 10 h 20 à 10 h 40 ----------
const dir = mkdtempSync(join(tmpdir(), 'yax-export-')), config = { meters: [] };
const mk = (fine = true) => new Meters({ config, save: () => {}, dataDir: dir, client: () => ({}), fine });
const meters = mk();
meters.add({ id: 'c', name: 'Compteur général', host: 'x', phases: 3 });
const m = meters.get('c');
const kw = (t) => (t >= at(9, 5) && t < at(9, 10) ? 18 : 12);
let wh = 0;
for (let t = at(9); t <= at(11); t += 10000) {
  if (!(t > at(10, 20) && t < at(10, 40))) {
    const p = kw(t) * 1000, ph = (k, v) => ({ [`${k}_act_power`]: p / 3, [`${k}_voltage`]: v, [`${k}_current`]: p / 3 / 230 });
    meters.sample(m, { 'em:0': { total_act_power: p, total_aprt_power: p * 1.1, ...ph('a', 230), ...ph('b', 231), ...ph('c', 229) }, 'emdata:0': { total_act: wh } }, t);
  }
  wh += (kw(t) * 1000 * 10) / 3600;
}
const fines = meters.closed(m, at(0), at(24), 5 * 60000);
check('tranches de 5 min gardées à part, 10 min inchangées', m.windows.every((w) => w.ts % 600000 === 0) && fines.length === 21 && m.fineSince === at(9), [m.windows.length, fines.length]);
const lire = (step, from = at(0), to = at(24), now = at(11)) => x.aggregate(meters, m, { from, to, step: x.parseStep(step) }, now);
let r = lire('5');
check('5 min : puissance de chaque tranche', r[0].avgKw === 12 && r[1].start === at(9, 5) && r[1].avgKw === 18 && r[1].end === at(9, 10) && r[2].avgKw === 12, r.slice(0, 3));
check('5 min : énergie et phases', proche(r[1].kwh, 1.5, 0.05) && r[1].phases.length === 3 && r[1].phases[0].kw === 6 && r[1].phases[1].v === 231 && proche(r[1].kva, 19.8), r[1]);
r = lire('15');
check('15 min : moyenne de trois tranches, maximum gardé', r[0].start === at(9) && r[0].end === at(9, 15) && proche(r[0].avgKw, 14, 0.02) && r[0].maxKw === 18 && r[0].pct === 100, r[0]);
check('coupure : aucune ligne inventée', !r.some((g) => g.start === at(10, 30) && g.pct === 100) && lire('5').every((g) => g.start < at(10, 25) || g.start >= at(10, 40)), r.map((g) => [new Date(g.start).toTimeString().slice(0, 5), g.pct]));
r = lire('60');
check('1 h : deux lignes, part mesurée de l\'heure coupée', r.length === 2 && r[0].pct === 100 && r[1].pct < 100 && r[1].pct >= 50 && proche(r[0].kwh, 12.5, 0.1), r);
const total = (list) => list.reduce((a, g) => a + g.kwh, 0);
check('même énergie à 5 min, 15 min, 1 h et 1 jour', [lire('5'), lire('15'), lire('60'), lire('1d')].every((l, _, t) => proche(total(l), total(t[0]), 0.03)), ['5', '15', '60', '1d'].map((s) => total(lire(s))));
r = lire('1d');
check('1 jour : une ligne, de minuit à minuit', r.length === 1 && r[0].start === at(0) && r[0].end === at(24), r);

// ---------- Pas libre ----------
const jours = (d) => ({ ts: d, avgW: 5000, maxW: 6000, wh: 1000, peakWh: 0, span: 590000 });
const m2 = { cfg: { phases: 1 }, windows: Array.from({ length: 10 }, (_, i) => jours(at(10, 0, 1 + i))), fineSince: null };
r = x.aggregate(meters, m2, { from: at(0, 0, 1), to: at(0, 0, 11), step: x.parseStep('3d') }, at(0, 0, 20));
check('3 jours : comptés depuis le début de la période', r.map((g) => new Date(g.start).getDate()).join() === '1,4,7,10' && r[0].kwh === 3 && r[3].end === at(0, 0, 11), r.map((g) => [g.start, g.kwh]));
r = x.aggregate(meters, { ...m2, windows: [jours(at(23, 50)), jours(at(0, 0, 13))] }, { from: at(0), to: at(24, 0, 13), step: x.parseStep('420') }, at(12, 0, 14));
check('7 h : comptées depuis minuit, la dernière s\'arrête à minuit', r.length === 2 && r[0].start === at(21) && r[0].end === at(24) && r[1].start === at(0, 0, 13), r);
r = x.aggregate(meters, m2, { from: at(9, 30, 1), to: at(12, 0, 1), step: x.parseStep('60') }, at(0, 0, 20));
check('sans détail par phase ni kVA : absents', r[0].phases === null && r[0].kva === null, r[0]);

// ---------- CSV ----------
const q = (step, from = at(0), to = at(24)) => ({ from, to, step: x.parseStep(step) });
const texte = (step, mm = m) => x.csv(x.columns(mm, x.parseStep(step)), x.read(meters, mm, q(step), at(11))).toString('utf8');
let l = texte('15').split('\r\n');
check('CSV : BOM, « ; », début et fin, part mesurée, phases', l[0].startsWith('\ufeffDébut de la tranche;Fin de la tranche;Puissance moyenne (kW)') && l[0].includes(';Mesures (% de la tranche);Puissance L1 (kW)'), l[0]);
check('CSV : date et virgule décimale', /^12\/12\/2026 09:00;12\/12\/2026 09:15;\d+(,\d+)?;18;/.test(l[1]) && l[1].split(';').length === l[0].split(';').length, l[1]);
check('CSV d\'un jour : colonne Jour, sans heure', texte('1d').split('\r\n')[0].startsWith('\ufeffJour;Puissance') && texte('1d').split('\r\n')[1].startsWith('12/12/2026;'));
check('colonnes d\'origine sans pas', x.columns(m, { minutes: 10 }, true).map((c) => c[0]).slice(0, 7).join(';') === 'Début de la tranche;Puissance moyenne (kW);Puissance maximale (kW);Énergie (kWh);Dont heures de pointe (kWh);Puissance apparente (kVA);Déséquilibre des courants (%)');
const mono = x.columns(m2, x.parseStep('60')).map((c) => c[0]);
check('monophasé : une phase, pas de déséquilibre', mono.at(-3) === 'Puissance L (kW)' && !mono.some((h) => h.includes('Déséquilibre')) && mono.filter((h) => h.startsWith('Tension')).length === 1, mono);

// ---------- Refus expliqués ----------
let e = erreur(() => x.read(meters, m2, q('15', at(0, 0, 1), at(0, 0, 11)), at(11)));
check('pas fin sans tranche de 5 min : 409, autre pas proposé', e?.status === 409 && /Choisissez 10 min, 1 h ou 1 jour/.test(e.message), e?.message);
e = erreur(() => x.read(meters, m, q('60', at(0, 0, 1), at(0, 0, 2)), at(11)));
check('aucune mesure sur la période : 409', e?.status === 409 && /Aucune mesure/.test(e.message), e?.message);

// ---------- Classeur ----------
const parties = (buf) => { const out = {}; for (let i = 0; buf.readUInt32LE(i) === 0x04034b50;) { const n = buf.readUInt16LE(i + 26), z = buf.readUInt32LE(i + 18), a = i + 30 + n + buf.readUInt16LE(i + 28); out[buf.toString('utf8', i + 30, i + 30 + n)] = buf.readUInt16LE(i + 8) ? inflateRawSync(buf.subarray(a, a + z)) : buf.subarray(a, a + z); i = a + z; } return out; };
const site = { name: 'École A & B', clientId: 'CL-001', address: 'Thiès' };
let z = parties(x.workbook(meters, m, q('15'), site, at(11)));
const f1 = String(z['xl/worksheets/sheet1.xml']), f2 = String(z['xl/worksheets/sheet2.xml']);
check('classeur : synthèse avec le client, puis les mesures', f1.includes('École A &amp; B') && f1.includes('ID client : CL-001') && f2.includes('une ligne par 15 min') && (f2.match(/<row /g) || []).length === lire('15').length + 3, (f2.match(/<row /g) || []).length);
check('classeur : deux graphiques', Object.keys(z).filter((k) => /charts\/chart\d+\.xml/.test(k)).length === 2, Object.keys(z));
const s = x.monthSheet(meters, m2, q('15'), 'Essai', at(11));
check('feuille du mois sans mesure à ce pas : dite, jamais d\'échec', !s.rows.length && s.subtitle.includes('aucune mesure à ce pas'), s.subtitle);

// ---------- Redémarrage, conservation, retrait ----------
const f = meters.fineFile('c'), vieux = { ...jours(Date.now() - 401 * 86400000) };
writeFileSync(f, `${JSON.stringify(vieux)}\n${readFileSync(f, 'utf8')}{"ts":17`);
const apres = mk();
check('relues après redémarrage, plus de 400 jours et ligne coupée retirées', apres.get('c').fineSince === at(9) && apres.closed(apres.get('c'), 0, Infinity, 300000).length === 21, apres.get('c').fineSince);
const sans = new Meters({ config: { meters: [{ id: 's', name: 'S', host: 'x' }] }, save: () => {}, dataDir: dir, client: () => ({}) });
for (let t = at(9); t <= at(9, 30); t += 60000) sans.sample(sans.get('s'), { 'em:0': { total_act_power: 1000 } }, t);
check('production solaire (sans l\'option) : pas de tranche de 5 min', sans.get('s').fineSince === null && !require('node:fs').existsSync(sans.fineFile('s')) && sans.get('s').windows.length === 3);
apres.remove('c');
check('compteur retiré : ses deux fichiers aussi', !require('node:fs').existsSync(f) && !require('node:fs').existsSync(apres.file('c')));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
