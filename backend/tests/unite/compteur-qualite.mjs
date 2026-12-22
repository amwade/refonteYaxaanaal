// Compteur général : phrases du rapport sur le facteur de puissance, le déséquilibre, l'énergie non suivie, l'heure chargée ;
// profil par heure, courbe et déséquilibre de Meters.
process.env.TZ = 'Africa/Dakar';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const rapport = require('../../modules/energie/service/rapport-compteur.js');
const { Meters } = require('../../modules/energie/service/compteurs.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const now = Date.now();
const prof = Array.from({ length: 24 }, (_, h) => ({ hour: h, n: 20, avgKw: h >= 19 && h < 23 ? 40 : 15, maxKw: 50 }));
const base = () => ({ name: 'Compteur général', label: 'décembre 2026', complete: true, currency: 'FCFA', prevLabel: 'novembre 2026', days: [], prev: { coverage: 90, kwh: 11000 },
  contract: { subscribedKw: 60, peakStart: '19:00', peakEnd: '23:00', peakPrice: 184.65, offPrice: 111.91, fixedPerKw: 4093, alertPct: 90, pfMin: null, imbalanceMaxPct: null },
  period: { kwh: 12000, peakKwh: 4000, offKwh: 8000, cost: 2000000, peakCost: 700000, offCost: 900000, fixedCost: 245000, maxKw: 64, maxTs: now, exceed: 6, coverage: 96, pf: 0.91, imbAvg: 6, imbMax: 12 },
  week: { maxKw: 58, maxTs: now - 86400000 }, profile: prof, tracked: 7000 });
let t = rapport.interpret(base(), now).join('\n');
check('facteur de puissance moyen donné, sans jugement sans seuil', /Facteur de puissance moyen du mois : 0,91/.test(t) && !/minimum réglé/.test(t), t);
check('déséquilibre donné, sans jugement sans seuil', /6 % en moyenne, 12 % au plus fort\./.test(t), t);
check('énergie non suivie avec la mention « équipements suivis seulement »', /58 % du compteur général ; 5[\s\u202f\u00a0]000 kWh ne sont pas suivis \(équipements suivis seulement\)/.test(t), t);
check('heure la plus chargée', /Heure la plus chargée : 19 h à 20 h, 40 kW/.test(t), t);
check('maximum des 7 jours', /7 derniers jours de la période : 58 kW/.test(t), t);
const d = base(); d.contract.pfMin = 0.95; d.contract.imbalanceMaxPct = 5;
t = rapport.interpret(d, now).join('\n');
check('seuils réglés : facteur sous le minimum, déséquilibre au-dessus du maximum', /sous le minimum réglé de 0,95/.test(t) && /au-dessus du maximum réglé de 5 %/.test(t), t);
const e = base(); e.tracked = 20000;
check('équipements suivis au-dessus du compteur : mesures à contrôler', /mesures à contrôler/.test(rapport.interpret(e, now).join('\n')));
const f = base(); f.tracked = null; f.period.pf = null; f.period.imbAvg = null;
t = rapport.interpret(f, now).join('\n');
check('valeurs absentes : aucune phrase inventée', !/Facteur de puissance|Déséquilibre|suivis/.test(t), t);
check('PDF et classeur (profil par heure) construits', rapport.buildPdf(base(), { name: 'Site' }, now).length > 1000 && rapport.sheets(base(), { name: 'Site' }, now).some((x) => x.name === 'Profil par heure'));

// Meters : déséquilibre, profil, courbe
const m0 = Object.create(Meters.prototype);
check('déséquilibre : écart maximal à la moyenne', m0.imbalance([{ a: 100 }, { a: 90 }, { a: 110 }]) === 10);
check('déséquilibre : rien sous 1 A de moyenne', m0.imbalance([{ a: 0.5 }, { a: 0.1 }, { a: 0.9 }]) === null);
check('déséquilibre : rien sans trois phases', m0.imbalance([{ a: 10 }]) === null);
const W = 600000, t0 = new Date(2026, 11, 9, 0, 0).getTime();
const m = { windows: Array.from({ length: 144 }, (_, i) => ({ ts: t0 + i * W, avgW: i % 6 === 0 ? 20000 : 10000, maxW: 25000, wh: 1, peakWh: 0, span: W })), current: null };
const prof2 = m0.profile(m, t0, t0 + 86400000, t0 + 86400000);
check('profil : 24 heures, moyenne et maximum', prof2.length === 24 && prof2[3].n === 6 && prof2[3].avgKw === 11.67 && prof2[3].maxKw === 20, prof2[3]);
const c = m0.curve(m, t0, t0 + 3600000, t0 + 3600000);
check('courbe : une valeur par tranche de 10 min', c.length === 6 && c[0].avgKw === 20 && c[0].maxKw === 25, c);
const trou = { windows: [{ ts: t0, avgW: 5000, maxW: 6000, wh: 1, peakWh: 0, span: 1000 }], current: null };
check('courbe : tranche à peine commencée non mesurée', m0.curve(trou, t0, t0 + 600000, t0 + 600000)[0].avgKw === null);
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
