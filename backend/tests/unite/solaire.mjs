// Production solaire, sans réseau : puissance crête, autoconsommation et énergie réinjectée, vue d'une source, fichiers à part.
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const solaire = require('../../modules/energie/service/solaire.js');
const { Meters } = require('../../modules/energie/service/compteurs.js');
const { checkPeak, selfUse } = solaire;

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const at = (h, m = 0, d = 12) => new Date(2026, 11, d, h, m).getTime();
const refus = (v) => { try { checkPeak(v); return false; } catch (e) { return e.status === 400; } };

check('puissance crête : virgule, vide = non renseignée', checkPeak('3,25') === 3.25 && checkPeak(3) === 3 && checkPeak('') === null && checkPeak(null) === null);
check('puissance crête refusée', [0, -1, 'abc', true, ' ', 1e9, {}].every(refus));

// ---------- Autoconsommation ----------
const w = (h, m, o) => ({ ts: at(h, m), ...o });
const sol = [w(8, 0, { wh: 1000 }), w(8, 10, { wh: 1000 }), w(8, 20, { wh: 1000 })];
let r = selfUse(3000, sol, [w(8, 0, { ret: 100 }), w(8, 10, { ret: 200 }), w(8, 20, { ret: 0 })]);
check('production moins réinjection', r.selfUse.kwh === 2.7 && r.selfUse.pct === 90 && r.injectedKwh === 0.3, r);
r = selfUse(3000, sol, [w(8, 0, { wh: 5 }), w(8, 10, { wh: 5 }), w(8, 20, { wh: 5 })]);
check('réinjection non mesurée : rien', r.selfUse === null && r.injectedKwh === null, r);
r = selfUse(3000, sol, [w(8, 20, { ret: 100 })]);
check('compteur général mesuré plus tard : pas d\'autoconsommation', r.selfUse === null && r.injectedKwh === 0.1, r);
r = selfUse(3000, sol, [w(8, 0, { ret: 100 })]);
check('compteur général arrêté avant : pas d\'autoconsommation', r.selfUse === null, r);
r = selfUse(3000, sol, [w(7, 0, { ret: 500 }), w(8, 0, { ret: 100 }), w(8, 20, { ret: 0 })]);
check('réinjection d\'avant la mesure solaire : pas retirée de la production', r.selfUse.kwh === 2.9 && r.injectedKwh === 0.6, r);
r = selfUse(1000, sol, [w(8, 0, { ret: 2000 }), w(8, 20, { ret: 0 })]);
check('jamais négative', r.selfUse.kwh === 0 && r.selfUse.pct === 0, r);
r = selfUse(0, sol, sol.map((x) => ({ ts: x.ts, ret: 0 })));
check('production nulle : pas de pourcentage', r.selfUse.kwh === 0 && r.selfUse.pct === null && r.injectedKwh === 0, r);
r = selfUse(null, [], [w(8, 0, { ret: 10 })]);
check('production inconnue : réinjection seule', r.selfUse === null && r.injectedKwh === 0.01, r);

// ---------- Vue et fichiers ----------
const dir = mkdtempSync(join(tmpdir(), 'yax-solaire-'));
const config = { devices: [], meters: [], solar: [] };
const commun = { config, save: () => {}, dataDir: dir, client: () => ({}) };
const app = {
  config, DATA_DIR: dir, saveConfig: () => {}, logEvent: () => {}, pollMs: 1e9, isLink: () => false, meterClient: () => ({ call: async () => { throw new Error('sans réseau'); } }),
  localSites: { of: (c) => c.site || 'principal' }, meterModule: () => ({ host: 'x', brand: 'Shelly' }), moduleOf: (id) => (id === 'cam' ? 'video' : ''),
  cfgOfId: () => null, siteTargets: () => [], siteItems: () => [{ id: 'lampe' }], meters: new Meters(commun)
};
app.setSite = (id, site) => { for (const c of app.siteTargets(id)) { if (site) c.site = site; else delete c.site; } return true; };
const minuterie = globalThis.setInterval; globalThis.setInterval = () => 0; // aucun relevé régulier dans l'essai
solaire.fonctions(app); solaire.demarrer(app);
globalThis.setInterval = minuterie;

check('sans source : non configurée', JSON.stringify(app.solarView('principal', true)) === '{"configured":false}');
app.solar.add({ id: 'solaire-toit', name: 'Toit', host: 'x', phases: 1, peakKwp: 3 });
app.meters.add({ id: 'compteur-a', name: 'Compteur', host: 'y' });
const s = app.solar.get('solaire-toit'), g = app.meters.get('compteur-a');
let v = app.solarView('principal', false, at(9));
check('source jamais lue : absences, pas des zéros', v.configured && v.powerKw === null && v.todayKwh === null && v.monthKwh === null && v.selfUse === null && v.injectedKwh === null && !v.online, v);
for (let t = at(8), wh = 0, ret = 0; t <= at(9); t += 60000, wh += 50, ret += 5) {
  app.solar.sample(s, { 'pm1:0': { apower: 3000, voltage: 230, current: 13, aenergy: { total: 7000 + wh } } }, t);
  app.meters.sample(g, { 'em:0': { total_act_power: -200 }, 'emdata:0': { total_act: 100, total_act_ret: 900 + ret } }, t);
}
s.online = g.online = true;
v = app.solarView('principal', false, at(9));
check('jour, mois, puissance', v.online && v.powerKw === 3 && v.todayKwh === 3 && v.monthKwh === 3 && v.peakKwp === 3 && v.phaseCount === 1 && v.battery === null, v);
check('autoconsommation d\'après le compteur général', v.selfUse?.kwh === 2.7 && v.selfUse.pct === 90 && v.injectedKwh === 0.3, v);
check('vue réduite : sans adresse, marque ni erreur', !('host' in v) && !('brand' in v) && !('lastError' in v));
check('vue complète', app.solarView('principal', true, at(9)).brand === 'Shelly' && 'lastError' in app.solarView('principal', true, at(9)));
s.power = -0.4;
check('puissance infime : 0, jamais -0', Object.is(app.solarView('principal', false, at(9)).powerKw, 0));
s.power = 3000;
v = app.solarView('principal', false, at(0, 5, 13));
check('nouveau jour sans relevé : pas de production du jour', v.todayKwh === null && v.monthKwh === 3 && v.powerKw === null, v);
s.lastTotal = null;
check('module sans énergie cumulée : production inconnue, pas 0', app.solarView('principal', false, at(9)).todayKwh === null);
check('données à part : data/solaire', existsSync(join(dir, 'solaire', 'solaire-toit.jsonl')) && existsSync(join(dir, 'solaire', 'etat.json')) && !existsSync(join(dir, 'compteurs', 'solaire-toit.jsonl')));
check('jamais dans les compteurs généraux ni leur bilan', app.meters.list().length === 1 && !app.meters.report(at(0), at(23)).some((x) => x.id === 'solaire-toit'));

// ---------- Sites, alertes ----------
check('appareil du site : fiche, liste, module', app.cfgOfId('solaire-toit')?.name === 'Toit' && app.siteItems().some((x) => x.kind === 'solar') && app.siteItems()[0].id === 'lampe' && app.moduleOf('solaire-toit') === 'energie' && app.moduleOf('cam') === 'video');
app.solar.add({ id: 'solaire-b', name: 'B', host: 'z', phases: 1, site: 'annexe' });
let e409 = null; try { app.setSite('solaire-b', null); } catch (e) { e409 = e.status; }
check('rattachement à un site déjà pourvu : 409', e409 === 409 && app.cfgOfId('solaire-b').site === 'annexe');
app.setSite('solaire-toit', 'autre');
check('rattachement à un site libre', app.solarOfSite('autre')?.id === 'solaire-toit' && !app.solarOfSite('principal'));
s.online = false; s.lastError = 'pas de réponse';
const a = app.meters.alerts().filter((x) => x.deviceId === 'solaire-toit');
check('alerte « injoignable » du module énergie', a.length === 1 && a[0].title === 'Toit injoignable' && a[0].module === 'energie', a);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
