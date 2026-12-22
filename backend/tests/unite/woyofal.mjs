// Prépaiement Woyofal, sans réseau : calcul d'une recharge (tranches du mois civil, redevance, taxe), journal, conseil d'achat,
// et grille tarifaire modifiable qui vaut pour tous les sites qui la suivent.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const tarifs = require('../../modules/energie/service/tarifs.js');
const { credit, cost, amountFor, Recharges } = require('../../modules/energie/service/woyofal.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK   ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const near = (a, b, e = 0.011) => Math.abs(a - b) <= e;
const refus = (f) => { try { f(); return 0; } catch (e) { return e.status; } };

tarifs.setGrid(null);
const g = tarifs.current(), dpp = tarifs.entry('DPP');

// Calcul d'une recharge
const a = credit(dpp, g, 0, 5000, true);
check('premier achat du mois : redevance retirée puis taxe communale', a.fee === 429 && near(a.kwh, (5000 - 429) / (82 * 1.025)), a);
check('achat suivant : pas de redevance', credit(dpp, g, 60, 5000, false).fee === 0);
const b = credit(dpp, g, 140, 3000, false);
check('recharge à cheval : 10 kWh en tranche 1, le reste en tranche 2', b.parts.length === 2 && b.parts[0].kwh === 10 && b.parts[0].tranche === 1 && b.parts[1].tranche === 2 && near(b.kwh, 10 + (3000 - 10 * 82 * 1.025) / (136.49 * 1.025)), b);
check('cumul déjà en tranche 2 : tout au prix de la tranche 2', credit(dpp, g, 200, 2000, false).parts.every((p) => p.tranche === 2));
const c = credit(dpp, g, 240, 5000, false);
check('au-delà de 250 kWh : prix de la tranche 2 avec TVA (Woyofal)', c.parts.at(-1).tranche === 3 && c.parts.at(-1).price === 136.49 && c.parts.at(-1).vat === 18, c);
check('réciproque : le montant de 150 kWh redonne 150 kWh', near(credit(dpp, g, 0, amountFor(dpp, g, 0, 150, true), true).kwh, 150, 0.02));
check('seuil en FCFA retrouvé d\'après 7infos (ancien prix 91,17 : 14 446 FCFA)', Math.round(150 * 91.17 * 1.025 + 429) === 14446);
check('montant sous la recharge minimale signalé, timbre au-delà de 100 000', credit(dpp, g, 0, 500, false).belowMin === true && credit(dpp, g, 0, 150000, false).stamp === true);
check('montant inférieur à la redevance : aucun kWh', credit(dpp, g, 0, 300, true).kwh === 0);
check('coût en tranches', near(cost(dpp, g, 0, 160), 150 * 82 * 1.025 + 10 * 136.49 * 1.025, 0.5));

// Grille modifiable
const saved = tarifs.checkGrid({ ...JSON.parse(JSON.stringify(g)), categories: g.categories.map((x) => (x.code === 'DPP' ? { ...x, prices: [70, 120, 150] } : x)), woyofal: { ...g.woyofal, redevance: 500, communalTaxPct: 3 } });
check('grille saisie : relue et marquée', saved.custom === true && saved.woyofal.redevance === 500 && saved.categories[0].prices[0] === 70, saved);
check('refus : seuils qui ne croissent pas, prix négatif, code en double', [
  () => tarifs.checkGrid({ ...saved, categories: [{ ...saved.categories[0], limits: [200, 100] }] }),
  () => tarifs.checkGrid({ ...saved, categories: [{ ...saved.categories[0], prices: [-1, 2, 3] }] }),
  () => tarifs.checkGrid({ ...saved, categories: [saved.categories[0], saved.categories[0]] }),
  () => tarifs.checkGrid({ categories: [] })].every((f) => refus(f) === 400));
const plan = tarifs.checkPlan({ code: 'DPP', meter: 'woyofal' });
const planCopie = { code: 'DPP', meter: 'woyofal', prices: [82, 136.49, 136.49], tranche: 1, vat: 0 }; // ancien format sans « custom »
const propre = tarifs.checkPlan({ code: 'DPP', prices: [99, 136.49, 159.36] });
check('abonnement sans prix saisi : suit la grille', plan.custom === false && propre.custom === true);
tarifs.setGrid(saved);
check('grille changée : le prix de tous les sites qui la suivent change', tarifs.effective(plan).price === 70 && tarifs.effective(planCopie).price === 70, [tarifs.effective(plan), tarifs.effective(planCopie)]);
check('prix saisi pour un site : il ne suit pas la grille', tarifs.effective(propre).price === 99);
check('la grille change le calcul des recharges (redevance et taxe)', credit(tarifs.entry('DPP'), tarifs.current(), 0, 5000, true).fee === 500);
check('grille plus ancienne que celle de la plateforme signalée', tarifs.outdated() === false && tarifs.isCustom() === true);
tarifs.setGrid(null);
check('retour à la grille de la plateforme', tarifs.effective(plan).price === 82 && !tarifs.isCustom());
tarifs.setGrid({ categories: 'abîmée' });
check('grille enregistrée abîmée : celle de la plateforme est gardée', tarifs.effective(plan).price === 82);

// Journal et conseil
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yax-woy-'));
const sites = { has: (s) => s === 'principal' || s === 'maison', name: (s) => s, plan: (s) => (s === 'principal' ? plan : null) };
const jour = (y, m, d, h = 12) => new Date(y, m, d, h).getTime();
let conso = { dailyKwh: 4, days: 14, source: 'compteur' };
const logs = [];
const r = new Recharges({ file: path.join(dir, 'recharges.json'), sites, consumption: () => conso, logEvent: (...x) => logs.push(x) });
const nov = jour(2026, 10, 10), dec = jour(2026, 11, 5), fin = jour(2026, 11, 27);

check('site sans prépaiement : 409, site inconnu : 400', refus(() => r.view('maison')) === 409 && refus(() => r.view('inconnu')) === 400);
r.addRecharge('principal', { at: nov, amount: 8000 }, 'essai', nov);
let v = r.view('principal', dec);
check('mois différent : le cumul repart de zéro, tranche 1', v.month.cumKwh === 0 && v.month.tranche === 1 && v.month.first === true && v.history[0].ym === '2026-11', v.month);
r.addRecharge('principal', { at: dec, amount: 10000 }, 'essai', dec);
r.addRecharge('principal', { at: dec + 3600000, amount: 8000, kwh: 90 }, 'essai', dec + 3600000);
v = r.view('principal', dec + 7200000);
const [r1, r2] = v.month.recharges;
check('première recharge du mois : redevance, deuxième : aucune', r1.fee === 429 && r2.fee === 0);
check('énergie du ticket prise pour le cumul, écart affiché', r2.kwh === 90 && r2.ticket === true && r2.gap !== null && v.month.cumKwh === r2.cumAfter, r2);
check('tranche et prix du prochain kWh suivent le cumul', v.month.tranche === 2 && v.month.nextPerKwh === 139.9 && v.month.roomKwh > 0, v.month);
check('journal : écrit sur le disque, relu au démarrage', new Recharges({ file: path.join(dir, 'recharges.json'), sites, consumption: () => conso }).entries.length === 3);
check('montant invalide, date trop ancienne : 400', refus(() => r.addRecharge('principal', { amount: 0 }, 'x')) === 400 && refus(() => r.addRecharge('principal', { amount: 1000, at: 1 }, 'x')) === 400);
check('traces au journal du site, sans nom', logs.length === 3 && logs.every((l) => l[1] === 'settings'));

// Conseil : fin de mois, cumul en tranche 2
r.addReading('principal', { kwh: 20, at: fin - 3600000 }, 'essai', fin);
v = r.view('principal', fin);
const ad = v.advice;
check('conseil : crédit estimé d\'après la lecture et la consommation', ad.balance && ad.balance.kwh > 10 && ad.creditDays > 1, ad);
check('conseil : minimum pour tenir jusqu\'au 1er avec la marge', near(ad.minimum.kwh, Math.max(0, 4 * (v.month.daysLeft + 2) - ad.balance.kwh)) && ad.minimum.amount > 0, ad.minimum);
check('fin de mois en tranche 2 : on conseille de reporter le reste après le 1er, avec l\'économie', ad.kind === 'defer' && ad.defer.saving > 0 && ad.defer.movableKwh > 0, ad);
check('forte consommation (au-delà de 150 kWh par mois) : reporter n\'économise rien, dit', (conso = { dailyKwh: 8, days: 14, source: 'compteur' }, r.view('principal', fin).advice.kind === 'normal' && r.view('principal', fin).advice.notes.some((n) => /ne fait pas économiser/.test(n))));
conso = { dailyKwh: null, days: 0, source: null };
check('sans consommation mesurée : pas de conseil inventé', r.view('principal', fin).advice.kind === 'none');
conso = { dailyKwh: 3, days: 5, source: 'equipements' };
check('équipements suivis seulement : mise en garde', r.view('principal', fin).advice.notes.some((n) => /équipements suivis/.test(n)));

// Résumé du tableau de bord
const DJ = 86400000;
check('résumé : site sans prépaiement', r.summary('maison', fin).active === false && refus(() => r.summary('inconnu', fin)) === 400);
const conso0 = conso;
conso = { dailyKwh: 4, days: 14, source: 'compteur' };
const lectures = r.entries.filter((e) => e.kind === 'reading');
r.entries = r.entries.filter((e) => e.kind !== 'reading');
let sm = r.summary('principal', fin);
check('résumé sans lecture du crédit : pas de crédit ni de date, conseil de noter la lecture', sm.active && sm.credit === null && sm.next === null && sm.reading === null && sm.tips.some((t) => /code 801/.test(t)), sm);
r.addReading('principal', { kwh: 20, at: fin - 2 * DJ }, 'essai', fin);
sm = r.summary('principal', fin);
check('crédit estimé = lecture moins consommation depuis la lecture (20 − 4 × 2 = 12 kWh, 3 jours)', sm.credit && Math.abs(sm.credit.kwh - 12) < 0.05 && Math.abs(sm.credit.days - 3) < 0.05, sm.credit);
check('prochaine recharge : crédit moins la marge de 2 jours, au plus tard 1 jour plus tard', sm.next && Math.abs(sm.next.inDays - 1) < 0.05 && Math.abs(sm.next.by - (fin + DJ)) < 3600000 && sm.next.urgent === false, sm.next);
r.addReading('principal', { kwh: 14, at: fin - 2 * DJ }, 'essai', fin);
r.entries = r.entries.filter((e) => !(e.kind === 'reading' && e.kwh === 20 && e.at === fin - 2 * DJ));
{
  const f = r.summary('principal', fin).forecast;
  check('prévision jusqu\'au 1er : consommation, achat minimal, cumul et tranche prévus', f && f.daysLeft > 0 && f.dailyKwh > 0 && Math.abs(f.useKwh - f.dailyKwh * f.daysLeft) < 0.1 && f.needKwh >= 0 && f.amount >= 0 && f.cumAfter >= 0 && [1, 2, 3].includes(f.tranche), f);
}
check('crédit bas : 3 jours de crédit estimé sous le seuil de 7 jours', r.summary('principal', fin).low === true);
check('moins de 3 jours de crédit : recharge urgente', r.summary('principal', fin).next.urgent === true, r.summary('principal', fin).next);
const argent = r.summary('principal', fin, true);
check('conseils : montants en FCFA seulement pour le back-office', sm.tips.length > 0 && !sm.tips.join(' ').includes('FCFA') && argent.tips.join(' ').includes('FCFA'), [sm.tips, argent.tips]);
check('résumé : quatre conseils au plus, rien de personnel', sm.tips.length <= 4 && !/password|token/i.test(JSON.stringify(sm)));
r.addReading('principal', { kwh: 200, at: fin - DJ }, 'essai', fin);
sm = r.summary('principal', fin);
check('crédit large : date de recharge lointaine, pas urgente', sm.next && sm.next.urgent === false && sm.next.inDays > 30, sm.next);
check('crédit large : pas d\'alerte de crédit bas', sm.low === false, sm.low);
conso = { dailyKwh: null, days: 0, source: null };
sm = r.summary('principal', fin);
check('sans consommation mesurée : ni crédit ni date inventés, la lecture reste affichée', sm.credit === null && sm.next === null && sm.reading?.kwh === 200, sm);
check('sans consommation mesurée : alerte seulement si la lecture passe sous 20 kWh', sm.low === false && (r.addReading('principal', { kwh: 12, at: fin - DJ / 2 }, 'essai', fin), r.summary('principal', fin).low === true));
conso = conso0;
r.entries = [...r.entries.filter((e) => e.kind !== 'reading'), ...lectures];

// Simulation
check('simulation : montant → énergie', r.simulate('principal', { amount: 5000 }, fin).kwh > 0 && r.simulate('principal', { kwh: 20 }, fin).amount > 0);
check('simulation : refus', refus(() => r.simulate('principal', { amount: -1 }, fin)) === 400 && refus(() => r.simulate('principal', { kwh: 0 }, fin)) === 400);
const id = r.entries.find((e) => e.kind === 'recharge').id;
r.remove('principal', id, 'essai');
check('retrait d\'une entrée ; site retiré : journal effacé', r.entries.length === 3 && (r.forget('principal'), r.entries.length === 0));
fs.rmSync(dir, { recursive: true, force: true });

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
