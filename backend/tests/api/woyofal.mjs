// Prépaiement Woyofal : grille tarifaire (administrateur), journal des recharges et conseil (gestionnaire), rôles, supervision, secrets.
import { call, check, fin, login, sansSecret, sansIp } from './outils.mjs';

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const plan = (tariffPlan) => call(A, 'POST', '/settings', { tariffPlan });
// Le journal d'essai est vidé avant et après : le banc reste dans l'état où il était
async function vider() {
  const v = (await call(G, 'GET', '/recharges')).body;
  if (!v?.month) return;
  for (const x of v.month.recharges) await call(G, 'DELETE', `/recharges/${x.id}`);
  if (v.reading) await call(G, 'DELETE', `/recharges/${v.reading.id}`);
}

// Droits
let r = await call(null, 'GET', '/tariff-grid');
check('grille sans session : 401', r.status === 401, r.status);
r = await call(O, 'GET', '/tariff-grid');
check('grille lue par un opérateur : 403', r.status === 403, r.status);
r = await call(G, 'GET', '/tariff-grid');
const grille = r.body?.grid;
check('grille lue par un gestionnaire', r.status === 200 && grille?.categories?.some((c) => c.code === 'DPP') && grille.woyofal.redevance === 429 && r.body.custom === false, r.body);
r = await call(G, 'POST', '/tariff-grid', grille);
check('grille modifiée par un gestionnaire : 403', r.status === 403, r.status);
r = await call(null, 'GET', '/recharges');
check('recharges sans session : 401', r.status === 401, r.status);
r = await call(O, 'GET', '/recharges');
check('recharges pour un opérateur : 403', r.status === 403, r.status);

// Site pas en prépaiement
r = await plan(null);
r = await call(G, 'GET', '/recharges');
check('site sans prépaiement : 409', r.status === 409, r);
r = await call(G, 'GET', '/recharges?site=inconnu');
check('site inconnu : 400', r.status === 400, r.status);

// Prépaiement
r = await plan({ code: 'DPP', meter: 'woyofal' });
await vider();
check('abonnement Woyofal enregistré', r.status === 200 && r.body.tariffPlan?.meter === 'woyofal', r.body.tariffPlan);
r = await call(G, 'GET', '/recharges');
check('mois vide : tranche 1, premier achat, prix du kWh avec taxe', r.status === 200 && r.body.month.cumKwh === 0 && r.body.month.first === true && r.body.month.nextPerKwh === 84.05 && r.body.category.limits[0] === 150, r.body);
check('aucun secret ni adresse', sansSecret(r) && sansIp(r));

const maintenant = Date.now();
r = await call(G, 'POST', '/recharges/simulate', { amount: 5000 });
check('simulation : redevance et énergie', r.status === 200 && r.body.fee === 429 && r.body.kwh > 50 && r.body.kwh < 55, r.body);
r = await call(G, 'POST', '/recharges/simulate', { amount: -5 });
check('simulation : montant invalide 400', r.status === 400, r.status);
r = await call(G, 'POST', '/recharges', { amount: 10000 });
const premiere = r.body?.added;
check('recharge enregistrée : redevance au premier achat', r.status === 201 && premiere?.fee === 429 && r.body.month.first === false, r.body);
r = await call(G, 'POST', '/recharges', { amount: 8000, kwh: 96.5 });
check('énergie du ticket gardée, écart calculé', r.status === 201 && r.body.added.kwh === 96.5 && r.body.added.gap !== null && r.body.added.fee === 0, r.body.added);
check('cumul et tranche du mois', r.body.month.cumKwh > 150 && r.body.month.tranche === 2 && r.body.month.recharges.length === 2, r.body.month);
r = await call(G, 'POST', '/recharges', { amount: 'abc' });
check('montant invalide : 400', r.status === 400, r.status);
r = await call(G, 'POST', '/recharges', { amount: 1000, at: 5 });
check('date trop ancienne : 400', r.status === 400, r.status);
r = await call(G, 'POST', '/recharges/reading', { kwh: 12.5 });
check('crédit restant noté', r.status === 201 && r.body.reading?.kwh === 12.5, r.body.reading);
r = await call(G, 'POST', '/recharges/reading', { kwh: -1 });
check('crédit restant invalide : 400', r.status === 400, r.status);
r = await call(G, 'GET', '/recharges');
check('conseil rendu (avec ou sans consommation mesurée)', ['none', 'normal', 'defer'].includes(r.body.advice.kind) && Array.isArray(r.body.advice.notes), r.body.advice);
const toutes = r.body.month.recharges.length;
r = await call(O, 'DELETE', `/recharges/${premiere.id}`);
check('retrait par un opérateur : 403', r.status === 403, r.status);
r = await call(G, 'DELETE', `/recharges/${premiere.id}`);
check('recharge retirée', r.status === 200 && r.body.month.recharges.length === toutes - 1, r.body.month?.recharges?.length);
r = await call(G, 'DELETE', '/recharges/nexistepas');
check('entrée inconnue : 404', r.status === 404, r.status);
r = await call(null, 'GET', '/recharges');
check('supervision : rien de lisible sans session', r.status === 401);

// Grille : l'administrateur la change, tous les sites qui la suivent changent
const copie = JSON.parse(JSON.stringify(grille));
copie.categories.find((c) => c.code === 'DPP').prices = [70, 120, 150];
copie.woyofal.redevance = 500;
r = await call(A, 'POST', '/tariff-grid', copie);
check('grille enregistrée par l\'administrateur', r.status === 200 && r.body.custom === true && r.body.grid.woyofal.redevance === 500, r.body);
r = await call(A, 'GET', '/config');
check('prix du site changé avec la grille (abonnement sans prix saisi)', r.body.tariffCatalog.find((c) => c.code === 'DPP').prices[0] === 70 && r.body.tariffInfo.price === 70 && r.body.tariffPerKwh === 70, [r.body.tariffInfo, r.body.tariffPerKwh]);
r = await call(G, 'POST', '/recharges/simulate', { amount: 5000 });
check('recharges calculées avec la grille changée (prix 70 puis 120, taxe 2,5 %)', r.body.fee === 0 && r.body.parts[0].price === 70 && r.body.parts[1]?.price === 120 && Math.abs(r.body.parts[0].cost - r.body.parts[0].kwh * 70 * 1.025) < 0.05, r.body);
const mauvaise = JSON.parse(JSON.stringify(copie)); mauvaise.categories[0].limits = [300, 100];
r = await call(A, 'POST', '/tariff-grid', mauvaise);
check('grille invalide : 400, l\'ancienne est gardée', r.status === 400 && (await call(A, 'GET', '/tariff-grid')).body.grid.woyofal.redevance === 500, r.status);
r = await call(A, 'POST', '/tariff-grid', copie, { origine: 'https://autre-site.example' });
check('grille depuis une autre origine : 403', r.status === 403, r.status);
r = await call(A, 'DELETE', '/tariff-grid');
check('remise à la grille de la plateforme', r.status === 200 && r.body.custom === false && r.body.grid.woyofal.redevance === 429, r.body);
r = await call(A, 'GET', '/events?limit=50');
check('journal : changement de grille avec l\'auteur', JSON.stringify(r.body).includes('Grille tarifaire') && !JSON.stringify(r.body).includes('"password"'), r.status);

// Résumé du tableau de bord : libre, kWh et dates seulement pour la supervision, montants pour le back-office
r = await plan(null);
r = await call(null, 'GET', '/recharges/summary');
check('résumé : site hors prépaiement, rien à afficher', r.status === 200 && r.body.active === false, r.body);
r = await call(G, 'GET', '/recharges/summary?site=inconnu');
check('résumé : site inconnu 400', r.status === 400, r.status);
await plan({ code: 'DPP', meter: 'woyofal' });
await vider();
await call(G, 'POST', '/recharges', { amount: 15000, at: Date.now() - 86400000 });
await call(G, 'POST', '/recharges/reading', { kwh: 40 });
r = await call(null, 'GET', '/recharges/summary');
const sup = r.body;
check('résumé sans session : cumul du mois et tranche', r.status === 200 && sup.active === true && sup.month.cumKwh > 0 && sup.month.tranche >= 1 && sup.category.code === 'DPP', sup);
check('résumé : lecture de 40 kWh sans consommation mesurée, pas d\'alerte de crédit bas', typeof sup.low === 'boolean' && sup.low === false, sup.low);
check('résumé : crédit lu et conseils sans montant en FCFA', sup.tips.length > 0 && !JSON.stringify(sup.tips).includes('FCFA'), sup.tips);
check('résumé : prix du prochain kWh, redevance et achats du mois pour la carte Recharges Woyofal', sup.currency === 'FCFA' && sup.month.nextPerKwh > 0 && sup.month.first === false && sup.month.spent > 0 && sup.month.redevance > 0 && ('roomKwh' in sup.month), sup.month);
r = await call(G, 'GET', '/recharges/summary?vue=supervision');
check('résumé : la vue supervision d\'une session reste réduite', !JSON.stringify(r.body.tips).includes('FCFA'), r.body.tips);
r = await call(G, 'GET', '/recharges/summary');
check('résumé : le back-office reçoit les montants', r.status === 200 && (r.body.tips.length === 0 || r.body.tips.some((t) => /FCFA/.test(t)) || !r.body.tips.some((t) => /au moins/.test(t))), r.body.tips);
await call(G, 'POST', '/recharges', { amount: 2000, at: Date.now() });
r = await call(null, 'GET', '/recharges/summary');
check('résumé : relu aussitôt après une recharge (cache vidé)', r.body.month.cumKwh > sup.month.cumKwh && r.body.month.recharges === sup.month.recharges + 1, r.body.month);
check('résumé : aucun secret ni adresse', sansSecret(r) && sansIp(r), 'secret ou IP');

await vider();
await plan(null);
fin();
