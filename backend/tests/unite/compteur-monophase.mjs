// Compteur monophasé, sans réseau : choix du nombre de phases, composant lu, valeurs absentes, tranches, vue, modèle du module, rapport.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const { Meters, phasesOf, checkPhases, readStatus } = require('../../modules/energie/service/compteurs.js');
const rapport = require('../../modules/energie/service/rapport-compteur.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const at = (h, m = 0, d = 12) => new Date(2026, 11, d, h, m).getTime();
const refus = (v) => { try { checkPhases(v); return false; } catch (e) { return e.status === 400; } };

// ---------- Nombre de phases ----------
check('1 et 3 acceptés, en nombre ou en texte', checkPhases(1) === 1 && checkPhases('3') === 3);
check('autres valeurs refusées (400)', [2, 0, null, '', ' ', true, 'abc', undefined, [1]].every(refus), [2, 0, null, '', ' ', true, 'abc', undefined, [1]].filter((v) => !refus(v)));
check('compteur sans choix enregistré : triphasé', phasesOf({}) === 3 && phasesOf(null) === 3 && phasesOf({ phases: 1 }) === 1);

// ---------- Mesure lue ----------
const em1 = { 'em1:0': { voltage: 229.6, current: 10.456, act_power: 2400.4, aprt_power: 2500, pf: 0.96, freq: 50.02 }, 'em1data:0': { total_act_energy: 12345.6, total_act_ret_energy: 200 } };
let r = readStatus(em1, 1);
check('em1:0 et em1data:0', r.src === 'em1:0' && r.power === 2400.4 && r.total === 12345.6 && r.ret === 200 && r.phases.length === 1 && r.phases[0].kw === 2.4 && r.phases[0].kva === 2.5 && r.phases[0].pf === 0.96, r);
check('neutre toujours absent en monophasé', r.extra.neutralA === null && r.extra.totalA === 10.46, r.extra);
r = readStatus({ 'pm1:0': { voltage: 230, current: 1, apower: 210, aenergy: { total: 55 } } }, 1);
check('pm1:0 : ce que le module ne donne pas reste absent', r.src === 'pm1:0' && r.total === 55 && r.ret === null && r.va === null && r.phases[0].pf === null && r.phases[0].hz === null && r.phases[0].kva === null, r);
r = readStatus({ 'switch:0': { output: true, voltage: 230, current: 1, apower: 210, pf: 0.9, aenergy: { total: 55 } } }, 1);
check('switch:0 qui mesure la puissance', r?.src === 'switch:0' && r.phases[0].pf === 0.9, r);
check('switch:0 sans mesure : refusé', readStatus({ 'switch:0': { output: true } }, 1) === null);
r = readStatus({ 'em:0': { a_voltage: 231, a_current: 5, a_act_power: 1000, total_act_power: 1010, total_current: 5.1 }, 'emdata:0': { total_act: 77, total_act_ret: 3 } }, 1);
check('em:0 : première phase, total du module', r.src === 'em:0' && r.power === 1010 && r.phases.length === 1 && r.phases[0].v === 231 && r.phases[0].kw === 1 && r.total === 77 && r.ret === 3, r);
check('em1 avant pm1 et switch', readStatus({ 'switch:0': { apower: 5 }, 'pm1:0': { apower: 6 }, ...em1 }, 1).src === 'em1:0');
check('puissance null : pas une mesure de 0 W', readStatus({ 'em1:0': { act_power: null } }, 1) === null);
check('triphasé : em:0 seulement', readStatus(em1, 3) === null && readStatus({ 'pm1:0': { apower: 1 } }, 3) === null && readStatus({}, 3) === null && readStatus(null, 1) === null);
r = readStatus({ 'em:0': { a_voltage: 230, a_act_power: 500, total_act_power: 500 } }, 3);
check('une phase présente sur trois : reste triphasé', r.phases.length === 3 && r.phases[1].v === null && r.phases[1].kw === null, r.phases);

// ---------- Tranches ----------
const dir = mkdtempSync(join(tmpdir(), 'yax-mono-'));
const config = { meters: [] };
let rep = null, demandes = 0;
const client = () => ({ call: async (m) => { if (m === 'Shelly.GetDeviceInfo') { demandes++; if (!rep?.info) throw new Error('muet'); return rep.info; } return rep.status; } });
const mk = () => new Meters({ config, save: () => {}, dataDir: dir, client });
let meters = mk();
meters.add({ id: 'compteur-a', name: 'Compteur', host: 'x', phases: 1 });
let m = meters.get('compteur-a');
meters.setContract('compteur-a', { subscribedKw: 5, peakPrice: 200, offPrice: 100 });
let wh = 1000, ret = 10, t = at(18, 30);
const kwAt = (x) => (x >= at(19) && x < at(19, 10) ? 6 : 4);
while (t <= at(19, 30)) {
  meters.sample(m, { 'em1:0': { voltage: 230, current: 18, act_power: kwAt(t) * 1000, aprt_power: kwAt(t) * 1000 / 0.9 }, 'em1data:0': { total_act_energy: wh, total_act_ret_energy: ret } }, t);
  wh += (kwAt(t) * 1000 * 10) / 3600; ret += 1; t += 10000;
}
const p = meters.period(m, at(0), at(23, 59), at(19, 30));
check('énergie, pointe, maximum et dépassement', Math.abs(p.kwh - 4.33) < 0.05 && Math.abs(p.peakKwh - 2.33) < 0.05 && p.maxKw === 6 && p.exceed === 1, p);
check('coût d\'après les prix du compteur', Math.abs(p.cost - 667) < 12, p);
check('facteur de puissance moyen, pas de déséquilibre', Math.abs(p.pf - 0.9) < 0.02 && p.imbMax === null && p.imbAvg === null, p);
check('détail de la phase gardé dans chaque tranche', m.windows.every((w) => w.ph.length === 1 && w.ph[0][1] === 230 && w.ph[0][2] === 18) && m.windows[0].ph[0][0] === 4, m.windows[0]);
const courbe = meters.curve(m, at(18), at(19, 31), at(19, 30)), mesuree = courbe.find((x) => x.ts === at(19));
check('courbe monophasée : une phase, trou sans mesure', mesuree.phases.length === 1 && mesuree.phases[0].kw === 6 && mesuree.phases[0].v === 230 && courbe[0].phases === null && courbe[0].avgKw === null, courbe.slice(0, 2));
const st = meters.phaseStats(m, at(0), at(23, 59), at(19, 30));
check('chiffres de la phase', st.rows.length === 1 && st.rows[0].name === 'L' && st.rows[0].maxKw === 6 && st.rows[0].vMin === 230 && st.rows[0].maxA === 18 && st.rows[0].hours[3] === null, st);
m.cfg.phases = 3;
check('type changé : l\'ancien détail n\'est plus montré, le total reste', meters.curve(m, at(18), at(19, 31), at(19, 30)).every((x) => x.phases === null) && meters.phaseStats(m, at(0), at(23, 59)) === null && meters.curve(m, at(19), at(19, 10), at(19, 30))[0].avgKw === 6);
m.cfg.phases = 1;
check('énergie réinjectée gardée dans les tranches', m.windows.length === 6 && m.windows.every((w) => w.ret > 0) && !m.windows.some((w) => 'imb' in w), m.windows[0]);
m.online = true;
let v = meters.view('compteur-a', at(19, 30));
check('vue : une phase, déséquilibre et neutre absents', v.phaseCount === 1 && v.phases.length === 1 && v.extra.imbalancePct === null && v.extra.neutralA === null && v.powerKw === 4, v);

// Passage à trois phases : les compteurs cumulés viennent d'un autre composant
const avant = meters.period(m, at(0), at(23, 59), at(19, 31)).kwh;
m.cfg.phases = 3;
meters.sample(m, { 'em:0': { total_act_power: 9000 }, 'emdata:0': { total_act: 900000, total_act_ret: 5000 } }, at(19, 31));
check('changement de phases : aucune énergie inventée', meters.period(m, at(0), at(23, 59), at(19, 31)).kwh === avant && m.lastTotal === 900000, m.current);
meters.sample(m, { 'em:0': { total_act_power: 9000 }, 'emdata:0': { total_act: 900100, total_act_ret: 5000 } }, at(19, 31) + 40000);
check('puis l\'énergie reprend', Math.abs(meters.period(m, at(0), at(23, 59), at(19, 32)).kwh - avant - 0.1) < 0.02);
check('vue triphasée', meters.view('compteur-a', at(19, 32)).phaseCount === 3);

// État gardé par une version d'avant (sans composant) : la suite se compte sans trou
meters.saved = { 'compteur-b': { total: 500, ts: at(10) } };
meters.persist(true);
config.meters = [{ id: 'compteur-b', name: 'B', host: 'x' }];
meters = mk(); m = meters.get('compteur-b');
meters.sample(m, { 'em:0': { total_act_power: 100 }, 'emdata:0': { total_act: 700 } }, at(10, 5));
check('ancien état repris : énergie comptée, pas de réinjection inventée', m.current.wh === 200 && !('ret' in m.current), m.current);

// ---------- Relevé et modèle ----------
m.cfg.phases = 1;
rep = { status: { 'switch:0': { output: true } } };
await meters.poll('compteur-b', at(10, 6));
check('mesure absente : hors ligne, raison dite', !m.online && /mesure monophasée/.test(m.lastError), m.lastError);
rep = { status: em1 };
await meters.poll('compteur-b', at(10, 7));
check('modèle sans réponse : la mesure reste bonne', m.online && m.info === null && demandes === 1, { online: m.online, demandes });
await meters.poll('compteur-b', at(10, 8));
check('modèle pas redemandé à chaque relevé', demandes === 1, demandes);
m.infoAt = Date.now() - 6 * 60000; rep.info = { app: 'ProEM' };
await meters.poll('compteur-b', at(10, 9)); await meters.poll('compteur-b', at(10, 10));
check('modèle lu ensuite, une seule fois', m.info?.app === 'ProEM' && demandes === 2, demandes);
meters.reconnect('compteur-b');
check('nouvelle adresse : modèle oublié', m.info === null);

// ---------- Rapport ----------
const site = { name: 'Essai' };
const pdf = (d) => { // textes des pages (en hexadécimal, comme les autres rapports)
  const out = [];
  for (const x of rapport.buildPdf(d, site, at(12)).toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try { for (const h of inflateSync(Buffer.from(x[1], 'latin1')).toString('latin1').matchAll(/<([0-9a-f]+)> Tj/g)) out.push(Buffer.from(h[1], 'hex').toString('latin1')); } catch { /* image */ }
  }
  return out.join(' ');
};
const lire = () => { const d = rapport.collect(meters, 'compteur-b', '2026-12', at(12)); return { d, pages: pdf(d), feuilles: JSON.stringify(rapport.sheets(d, site, at(12))) }; };
const mono = lire();
m.cfg.phases = 3;
const tri = lire();
check('rapport monophasé : dit monophasé, sans déséquilibre', mono.d.phaseCount === 1 && /compteur\s+monophasé/.test(mono.pages) && !/Déséquilibre des courants \(/.test(mono.feuilles), mono.pages.length);
check('rapport triphasé inchangé', /compteur\s+triphasé/.test(tri.pages) && /Déséquilibre des courants \(/.test(tri.feuilles), tri.pages.length);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
