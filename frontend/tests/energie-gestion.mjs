// Pages Énergie, gestion : Senelec et Woyofal, économies, factures, anomalies, groupe électrogène, solaire. Chaque action (requête et
// corps), chaque refus affiché, chaque droit. Lancer après : node tests/outils/construire.mjs client supervision
import { attendre, check, compte, fin, ouvrir, releve } from './outils/ecran.mjs';

const seulement = process.argv[2]; // node tests/energie-gestion.mjs tarifs : une partie
const partie = async (nom, faire) => { if (!seulement || seulement === nom) await faire(); };
// \s prend aussi les espaces fines des nombres : « 12 400 » se compare avec une espace simple
const lire = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const panneau = (e, titre) => e.$$('.panel').find((x) => x.querySelector('h2')?.textContent.trim() === titre);
const titres = (e) => e.$$('.main .panel h2, .main .section-head h2').map((h) => h.textContent.trim()).join(' | ');
const kpis = (e) => e.$$('.main .kpi').map(lire);
const bouton = (e, texte, dans = '#modal') => [...e.$(dans).querySelectorAll('button')].find((b) => lire(b) === texte);
const erreur = (e) => lire(e.$('#modal .form-erreur'));
const nombre = (e, libelle, v) => { const i = e.$(`.main input[aria-label="${libelle}"]`); e.remplir(i, v); return i.closest('form'); };
const ligne = (e, titre) => e.$$('.main .setting-row').find((r) => r.querySelector('b')?.textContent.trim() === titre);
const parti = (e, cle, n = 1) => e.jusqua(() => e.appels.filter((a) => a.cle === cle).length >= n);
const refus = (statut, error) => ({ statut, corps: { error } });
const JOUR = 86400000;

// Configuration du site avec un abonnement
const config = (plus = {}) => { const c = releve('/config'); return { ...c, ...plus, sites: [{ ...c.sites[0], ...plus }] }; };
const WOYOFAL = { tariffPlan: { code: 'DPP', meter: 'woyofal', prices: [82, 136.49, 136.49], tranche: 1, vat: 0, custom: false }, tariffPerKwh: 82, manualTariff: null, tariffInfo: { price: 82, text: 'Domestique petite puissance, tranche 1' } };

await partie('tarifs', async () => {
  const ym = new Date().toISOString().slice(0, 7), t = Date.now();
  const recharge = { id: 'r1', at: t - 3 * JOUR, amount: 5000, kwh: 55.2, ticket: true, gap: -0.8, cumAfter: 55.2 };
  const vue = { site: 'principal', category: { code: 'DPP', limits: [150, 250] }, params: { redevance: 429, minRecharge: 1000 }, month: { ym, cumKwh: 55.2, spent: 5000, tranche: 1, nextPerKwh: 84.05, roomKwh: 94.8, first: false, recharges: [recharge] }, reading: { kwh: 40, at: t - JOUR },
    advice: { daily: 6.2, dailyDays: 14, source: 'compteur', balance: { kwh: 33.8 }, creditDays: 5.4, minimum: { kwh: 24, amount: 2020 }, marginDays: 2, kind: 'normal', untilTranche: { kwh: 94.8, amount: 7968 }, notes: ['Note de la passerelle.'] }, history: [{ ym: '2026-11', recharges: 3, amount: 15000, kwh: 168.4, tranche: 2 }] };
  const resume = { active: true, low: false, credit: { kwh: 33.8, readKwh: 40, readAt: t - JOUR, days: 5.4 }, reading: { kwh: 40, at: t - JOUR }, next: null, tips: [], month: { ...vue.month, redevance: 429 }, category: vue.category, forecast: null, currency: 'FCFA' };
  const api = { 'GET /config': config(WOYOFAL), 'GET /recharges': vue, 'GET /recharges/summary': resume, 'POST /recharges/simulate': { kwh: 54.4, fee: 429, parts: [{ kwh: 50, tranche: 1 }, { kwh: 4.4, tranche: 2 }], belowMin: false, stamp: false },
    'POST /recharges': { ...vue, added: { id: 'r2', gap: 0.35 } }, 'POST /recharges/reading': vue, 'DELETE /recharges/:id': { ...vue, month: { ...vue.month, recharges: [] } } };

  let e = await ouvrir({ page: 'energy-tariffs', role: 'manager', api });
  await e.jusqua(() => titres(e).includes('Mois précédents'));
  check('prépayé : blocs de la maquette dans l\'ordre, puis le reste', titres(e) === 'Tarification | Recharge prépayée | Historique des recharges | Combien acheter | Achats du mois | Mois précédents', titres(e));
  check('prépayé : trois chiffres', kpis(e).length === 3 && kpis(e)[0].startsWith('Tarif configuré82 FCFA') && kpis(e)[1].startsWith('Coût du jour1 850 FCFA') && kpis(e)[2] === 'Crédit Woyofal33,8 kWhEstimé, environ 5,4 jours', kpis(e));
  check('prépayé : le tarif suit l\'abonnement, champ désactivé', e.$('input[aria-label="Tarif unitaire"]').disabled && lire(ligne(e, 'Abonnement Senelec')).includes('compteur Woyofal (prépayé)'));
  check('prépayé : gestionnaire sans grille tarifaire', !ligne(e, 'Grille tarifaire'));
  check('conseils : chiffres et notes de la passerelle', ['6,2 kWh par jour (14 jours, compteur principal)', 'au moins 2 020 FCFA', '94,8 kWh avant la tranche 2', 'Note de la passerelle.'].every((x) => lire(panneau(e, 'Combien acheter')).includes(x)), lire(panneau(e, 'Combien acheter')));
  check('historique : achat, énergie du ticket et écart', lire(e.$('.main tbody tr')).includes('5 000') && lire(e.$('.main tbody tr')).includes('55,20 kWh ticket') && lire(e.$('.main tbody tr')).includes('−0,80 kWh') && e.texte().includes('Un écart régulier'), lire(e.$('.main tbody tr')));
  check('mois précédents', e.texte().includes('Novembre 2026') && e.texte().includes('168,4 kWh'));

  e.cliquer('texte:Enregistrer une recharge'); await attendre(30);
  check('recharge : fenêtre de la maquette, champ Montant (FCFA) d\'abord', lire(e.$('#modal h2')) === 'Recharge Woyofal' && lire(e.$('#modal label')) === 'Montant (FCFA)');
  e.soumettre(); await attendre(20);
  check('recharge : montant vide refusé sans requête', erreur(e) === 'Saisissez le montant payé' && !e.appel('POST /recharges'));
  e.remplir('#modal [name=amount]', '5000'); await parti(e, 'POST /recharges/simulate');
  await e.jusqua(() => lire(e.$('#modal .aide')).includes('54,40 kWh'));
  check('recharge : aperçu calculé par la passerelle', e.appel('POST /recharges/simulate').corps.amount === 5000 && lire(e.$('#modal .aide')) === 'Environ 54,40 kWh après 429 FCFA de redevance (50,00 kWh en tranche 1, 4,40 kWh en tranche 2).', lire(e.$('#modal .aide')));
  e.remplir('#modal [name=at]', '2026-12-20T09:30'); e.remplir('#modal [name=kwh]', '54.75'); e.soumettre();
  await e.jusqua(() => !e.$('#modal').hasAttribute('open'));
  const rc = e.appel('POST /recharges');
  check('recharge : requête exacte, site compris', JSON.stringify(rc.corps) === JSON.stringify({ amount: 5000, at: new Date('2026-12-20T09:30').getTime(), kwh: 54.75 }) && rc.recherche === '?site=principal', rc);
  check('recharge : écart annoncé', e.doc.body.textContent.includes('écart avec le calcul : +0,35'));
  e.cliquer('texte:Noter le crédit lu'); await attendre(30); e.remplir('#modal [name=reading]', '38.5'); e.soumettre(); await parti(e, 'POST /recharges/reading');
  check('lecture du crédit : requête exacte', JSON.stringify(e.appel('POST /recharges/reading').corps) === '{"kwh":38.5}');
  await e.jusqua(() => !e.$('#modal').hasAttribute('open'));
  e.cliquer('texte:Retirer'); await attendre(20);
  check('retrait : confirmation sur place, rien d\'envoyé', !e.appel('DELETE /recharges/:id') && e.texte().includes('Confirmer le retrait'));
  e.cliquer('texte:Confirmer le retrait'); await e.jusqua(() => e.texte().includes('Aucune recharge enregistrée ce mois-ci.'));
  check('retrait : requête et tableau vide', e.appel('DELETE /recharges/:id').chemin === '/recharges/r1' && e.texte().includes('Aucune recharge enregistrée ce mois-ci.'));
  check('prépayé : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'energy-tariffs', role: 'manager', api: { ...api, 'POST /recharges': refus(400, 'Date invalide'), 'GET /recharges/summary': { ...resume, credit: null, reading: null } } });
  check('prépayé sans lecture : crédit absent, jamais inventé', kpis(e)[2] === 'Crédit Woyofal–Aucune lecture notée' && lire(panneau(e, 'Recharge prépayée')).includes('code 801'), kpis(e)[2]);
  e.cliquer('texte:Enregistrer une recharge'); await attendre(30); e.remplir('#modal [name=amount]', '5000'); e.soumettre(); await e.jusqua(() => erreur(e));
  check('recharge refusée : message du serveur, fenêtre ouverte', erreur(e) === 'Date invalide' && e.$('#modal').hasAttribute('open'));
  e.fermer();
  e = await ouvrir({ page: 'energy-tariffs', role: 'manager', api: { ...api, 'GET /recharges': refus(500, 'Journal illisible') } });
  check('recharges illisibles : erreur et nouvel essai', e.texte().includes('Journal illisible') && e.trouver('texte:Réessayer'));
  e.fermer();

  // Site à facture : ni crédit, ni recharge
  const facture = config({ tariffPlan: { ...WOYOFAL.tariffPlan, meter: 'facture', prices: [82, 136.49, 159.36], vat: 18, tranche: 2 }, tariffPerKwh: 136.49, manualTariff: 100, tariffInfo: { price: 136.49, text: 'Domestique petite puissance, tranche 2' } });
  e = await ouvrir({ page: 'energy-tariffs', role: 'admin', api: { 'GET /config': facture, 'POST /settings': facture } });
  check('à facture : aucun crédit, aucune recharge, rien demandé', !e.texte().includes('Crédit Woyofal') && titres(e) === 'Tarification | Facture Senelec' && !e.appels.some((a) => a.chemin === '/recharges'), titres(e));
  check('à facture : tarif à décimales et tranche', kpis(e)[0].includes('136,49 FCFA') && kpis(e)[0].includes('tranche 2') && kpis(e)[2] === 'Abonnement SenelecDPPFacturé après consommation', kpis(e));
  bouton(e, 'Modifier', '.main').click(); await attendre(30);
  check('abonnement : valeurs actuelles, prix de la grille', e.$('#modal [name=tariffCode]').value === 'DPP' && e.$('#modal [name=price3]').value === '159.36' && e.$('#modal [name=tranche]').value === '2' && lire(e.$('#modal')).includes('Prix utilisé : 136,49 FCFA par kWh'), lire(e.$('#modal')));
  e.remplir('#modal [name=meterKind]', 'woyofal'); await attendre(20);
  check('abonnement Woyofal : ni tranche 3, ni TVA', !e.$('#modal [name=price3]') && !e.$('#modal [name=vat]') && lire(e.$('#modal')).includes("Woyofal n'a pas de tranche 3"));
  e.remplir('#modal [name=tranche]', '1'); e.soumettre(); await parti(e, 'POST /settings');
  check('abonnement : requête exacte', JSON.stringify(e.appel('POST /settings').corps) === JSON.stringify({ site: 'principal', tariffPlan: { code: 'DPP', meter: 'woyofal', prices: [82, 136.49, 159.36], tranche: 1, vat: 18 } }), e.appel('POST /settings').corps);
  await e.jusqua(() => !e.$('#modal').hasAttribute('open'));
  bouton(e, 'Modifier', '.main').click(); await attendre(30); e.remplir('#modal [name=tariffCode]', ''); await attendre(20); e.soumettre(); await parti(e, 'POST /settings', 2);
  check('abonnement retiré : null envoyé', JSON.stringify(e.appel('POST /settings').corps) === '{"site":"principal","tariffPlan":null}', e.appel('POST /settings').corps);
  await e.jusqua(() => !e.$('#modal').hasAttribute('open'));
  const pointe = releve('/config').tariffCatalog.find((c) => c.kind === 'pointe');
  bouton(e, 'Modifier', '.main').click(); await attendre(30); e.remplir('#modal [name=tariffCode]', pointe.code); await attendre(20); e.soumettre(); await parti(e, 'POST /settings', 3);
  check('abonnement à pointe : deux prix de la grille', JSON.stringify(e.appel('POST /settings').corps.tariffPlan) === JSON.stringify({ code: pointe.code, off: pointe.off, peak: pointe.peak }), e.appel('POST /settings').corps);
  await e.jusqua(() => !e.$('#modal').hasAttribute('open'));

  // Grille tarifaire
  e.fermer();
  const grille = { ...releve('/tariff-grid'), custom: true, outdated: true }; grille.grid = { ...grille.grid, updatedAt: t };
  e = await ouvrir({ page: 'energy-tariffs', role: 'admin', api: { 'GET /tariff-grid': grille, 'POST /tariff-grid': ({ corps }) => (corps.woyofal.redevance === 1 ? refus(400, 'Redevance invalide') : grille), 'DELETE /tariff-grid': { ...grille, custom: false } } });
  e.cliquer('texte:Ouvrir la grille'); await e.jusqua(() => e.$('#modal [name=redevance]'));
  check('grille : modifiée, plus récente disponible', lire(e.$('#modal')).includes('Grille modifiée le') && lire(e.$('#modal')).includes('grille plus récente'), lire(e.$('#modal')).slice(0, 300));
  check('grille : toutes les catégories', e.$$('#modal tbody tr').length === grille.grid.categories.length);
  e.remplir('#modal [name=redevance]', '1'); e.soumettre(); await e.jusqua(() => erreur(e));
  check('grille : refus affiché', erreur(e) === 'Redevance invalide');
  e.remplir('#modal [name=redevance]', '500'); e.soumettre(); await e.jusqua(() => !e.$('#modal').hasAttribute('open'));
  const gr = e.appel('POST /tariff-grid').corps;
  check('grille : requête complète', gr.woyofal.redevance === 500 && gr.categories.length === grille.grid.categories.length && ['since', 'source', 'advice'].every((k) => k in gr) && gr.advice.lowDays === grille.grid.advice.lowDays, Object.keys(gr));
  e.cliquer('texte:Ouvrir la grille'); await e.jusqua(() => e.trouver('texte:Rétablir celle de la plateforme')); e.cliquer('texte:Rétablir celle de la plateforme'); await attendre(20);
  check('grille : retour confirmé avant l\'envoi', !e.appel('DELETE /tariff-grid')); e.cliquer('texte:Confirmer le retour à la grille de la plateforme'); await parti(e, 'DELETE /tariff-grid');
  check('grille : rétablie', Boolean(e.appel('DELETE /tariff-grid')) && !e.erreurs.length, e.erreurs);
  e.fermer();

  // Prix unique, puis aucun tarif
  e = await ouvrir({ page: 'energy-tariffs', role: 'manager', api: { 'GET /config': config({ tariffPlan: null, tariffPerKwh: 100, manualTariff: 100 }), 'POST /settings': ({ corps }) => (corps.tariffPerKwh === 120 ? releve('/config') : refus(400, 'Tarif invalide')) } });
  let f = nombre(e, 'Tarif unitaire', '90'); e.soumettre(f); await e.jusqua(() => lire(f).includes('Tarif invalide'));
  check('prix unique : refus affiché, saisie gardée', lire(f).includes('Tarif invalide') && f.querySelector('input').value === '90');
  f = nombre(e, 'Tarif unitaire', '120'); await attendre(20);
  check('prix unique : bouton Enregistrer dès qu\'il change', Boolean(bouton(e, 'Enregistrer', '.gestion-nombre')));
  e.soumettre(f); await parti(e, 'POST /settings', 2);
  check('prix unique : requête exacte', JSON.stringify(e.appel('POST /settings').corps) === '{"site":"principal","tariffPerKwh":120}', e.appel('POST /settings').corps);
  e.fermer();
  e = await ouvrir({ page: 'energy-tariffs', role: 'manager', api: { 'GET /config': config({ tariffPlan: null, tariffPerKwh: null, manualTariff: null }), 'GET /energy/chart': { period: 'day', bars: [], kwh: 0, cost: null, currency: 'FCFA', name: 'Compteur principal' } } });
  check('sans tarif : valeurs absentes, dites', kpis(e)[0] === 'Tarif configuré–Tarif non renseigné' && kpis(e)[1] === 'Coût du jour–Tarif non renseigné' && kpis(e)[2] === 'Abonnement Senelec–Non renseigné', kpis(e));
  e.fermer();
  e = await ouvrir({ page: 'energy-tariffs', role: 'operator' });
  check('opérateur : page fermée', !e.texte().includes('Senelec et Woyofal') && e.$('.nav-btn.active')?.textContent.includes('Tableau de bord'));
  e.fermer();
});

fin();
