// Compteur général, sans réseau : tranches de 10 min, heures de pointe, coût, maximum, dépassements, alertes, abonnement.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { Meters, checkContract, isPeak, peakShare } = require('../../modules/energie/service/compteurs.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const at = (h, m = 0, d = 12) => new Date(2026, 11, d, h, m).getTime();
const refuse = (body) => { try { checkContract(body); return false; } catch (e) { return e.status === 400; } };

const c = checkContract({ subscribedKw: '50', peakPrice: '184,65', offPrice: 111.91, fixedPerKw: 4000 });
check('abonnement : virgule acceptée, heures de pointe par défaut 19:00 à 23:00', c.peakPrice === 184.65 && c.peakStart === '19:00' && c.alertPct === 90, c);
check('champ vide : non renseigné, les autres gardés', checkContract({ peakPrice: '' }, c).peakPrice === null && checkContract({ peakPrice: '' }, c).subscribedKw === 50);
check('valeurs refusées', refuse({ subscribedKw: 0 }) && refuse({ alertPct: 20 }) && refuse({ peakStart: '25:00' }) && refuse({ peakStart: '19:00', peakEnd: '19:00' }) && refuse({ offPrice: 'abc' }));
check('pointe : 19 h à 23 h', isPeak(at(19), c) && isPeak(at(22, 59), c) && !isPeak(at(23), c) && !isPeak(at(18, 59), c));
check('pointe à cheval sur minuit', isPeak(at(1), { peakStart: '22:00', peakEnd: '02:00' }) && !isPeak(at(3), { peakStart: '22:00', peakEnd: '02:00' }));
check('part en pointe d\'un intervalle', Math.abs(peakShare(at(18), at(20), c) - 0.5) < 0.01, peakShare(at(18), at(20), c));

const dir = mkdtempSync(join(tmpdir(), 'yax-cpt-'));
const config = { meters: [] };
const mk = () => new Meters({ config, save: () => {}, dataDir: dir, client: () => ({}) });
const meters = mk();
meters.add({ id: 'compteur-a', name: 'Compteur général', host: 'x' });
const m = meters.get('compteur-a');
m.online = true;
meters.setContract('compteur-a', { subscribedKw: 50, peakPrice: 200, offPrice: 100, fixedPerKw: 1000 });

// Relevés toutes les 10 s de 18 h 30 à 19 h 30 : 40 kW, puis 55 kW de 19 h 00 à 19 h 10, puis 40 kW
let wh = 1000, t = at(18, 30);
const kwAt = (x) => (x >= at(19) && x < at(19, 10) ? 55 : 40);
while (t <= at(19, 30)) {
  meters.sample(m, { 'em:0': { total_act_power: kwAt(t) * 1000 }, 'emdata:0': { total_act: wh } }, t);
  wh += (kwAt(t) * 1000 * 10) / 3600; t += 10000;
}
const p = meters.period(m, at(0), at(23, 59), at(19, 30));
check('énergie de la période', Math.abs(p.kwh - 42.5) < 0.2, p);
check('répartition pointe et hors pointe', Math.abs(p.peakKwh - 22.5) < 0.3 && Math.abs(p.offKwh - 20) < 0.3, p);
check('puissance maximale sur 10 min et son heure', p.maxKw === 55 && p.maxTs === at(19), p);
check('une tranche au-dessus de la souscription', p.exceed === 1, p);
check('coût : pointe + hors pointe + prime fixe', Math.abs(p.peakCost - 4500) < 60 && Math.abs(p.offCost - 2000) < 30 && p.fixedCost === 50000 && p.cost === p.peakCost + p.offCost + 50000, p);
check('sans prix : montants non calculés', (() => { meters.setContract('compteur-a', { peakPrice: '' }); const q = meters.period(m, at(0), at(23, 59), at(19, 30)); meters.setContract('compteur-a', { peakPrice: 200 }); return q.cost === null && q.peakCost === null && q.offCost > 0; })());

// Alertes : moyenne de la dernière minute
const run = (kw) => { m.samples = []; meters.sample(m, { 'em:0': { total_act_power: kw * 1000 } }, t); return meters.alerts(t).map((a) => a.level); };
check('sous le seuil : aucune alerte', run(40).length === 0);
check('à 92 % : alerte orange', run(46)[0] === 'warning');
check('au-dessus : alerte rouge', run(52)[0] === 'critical');
check('retour juste sous la souscription : encore rouge', run(49)[0] === 'critical');
check('plus bas : orange', run(46)[0] === 'warning');
check('à 88 % après une alerte : encore orange (écart de 3 points)', run(44)[0] === 'warning');
check('à 80 % : plus rien', run(40).length === 0);
m.online = false; m.lastError = 'Pas de réponse';
check('injoignable : alerte', meters.alerts(t)[0]?.title === 'Compteur général injoignable');

// Redémarrage : tranches relues, énergie mesurée pendant l'arrêt gardée d'après le compteur cumulé
meters.persist(true);
const again = mk(), m2 = again.get('compteur-a');
const before = again.period(m2, at(0), at(23, 59), at(19, 30)).kwh;
check('tranches fermées relues après redémarrage', before > 35, before);
again.sample(m2, { 'em:0': { total_act_power: 0 }, 'emdata:0': { total_act: wh + 5000 } }, at(20));
check('énergie pendant l\'arrêt comptée', again.period(m2, at(0), at(23, 59), at(20)).kwh - before > 4.9);
check('bilan : un compteur avec mesures', again.report(at(0), at(23, 59)).length === 1);
again.remove('compteur-a');
check('retrait : plus de compteur ni de mesures', config.meters.length === 0 && mk().list().length === 0);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
