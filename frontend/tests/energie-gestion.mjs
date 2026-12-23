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

const SITES2 = (plus = {}) => { const c = releve('/config'); return { ...c, sites: [{ ...c.sites[0], ...plus }, { ...c.sites[0], id: 'annexe', name: 'Annexe', objectiveKwh: null }] }; };
const ferme = (e) => e.jusqua(() => !e.$('#modal').hasAttribute('open'));
const corps = (e, cle) => JSON.stringify(e.appel(cle)?.corps);
const interdits = (e, ...mots) => mots.filter((m) => [...e.$$('.main button, .main a')].some((b) => lire(b) === m));

await partie('economies', async () => {
  const bilan = { ...releve('/savings'), months: [{ month: '2026-12', label: 'décembre 2026' }, { month: '2026-11', label: 'novembre 2026' }], report: { recipients: 2, last: { month: '2026-11', at: Date.now() - 20 * JOUR, sent: 2, failed: 1 } },
    previous: { label: 'novembre 2026', whPct: -12, offPct: -30, savedPct: 8 }, objective: { targetWh: 900000, pct: 41 } };
  const histo = { ...releve('/energy/history?period=month'), objective: { targetWh: 900000, wh: 765000, pct: 85, projectedWh: 1020000, projectedPct: 113 } };
  const api = { 'GET /config': config({ objectiveKwh: 900 }), 'GET /savings': bilan, 'GET /energy/history': histo, 'POST /settings': {}, 'POST /savings/report/send': { last: { month: '2026-12', sent: 2, failed: 0 } } };
  let e = await ouvrir({ page: 'energy-savings', role: 'manager', api });
  await e.jusqua(() => titres(e).includes('Envoi du bilan') && lire(panneau(e, 'Objectif de consommation')).includes('765'));
  check('économies : blocs de la maquette dans l\'ordre, puis le bilan', titres(e) === 'Objectif de consommation | Historique énergétique | Consommation électrique | Bilan du mois | Économies par règle | Par équipement | Coupures comptées | Envoi du bilan', titres(e));
  check('économies : trois chiffres mesurés', kpis(e).length === 3 && kpis(e)[0].startsWith('Énergie évitée') && kpis(e)[0].includes('11 coupures') && kpis(e)[1] === 'Économie estimée20 FCFAAu tarif du site' && kpis(e)[2] === 'Objectif mensuel900 kWh85 % consommés', kpis(e));
  check('objectif : consommé et rythme de fin de mois', lire(panneau(e, 'Objectif de consommation')).includes('765,0 kWh · 85 %') && lire(panneau(e, 'Objectif de consommation')).includes('environ 1 020,0 kWh au'), lire(panneau(e, 'Objectif de consommation')));
  e.soumettre(nombre(e, 'Objectif mensuel', '850')); await parti(e, 'POST /settings');
  check('objectif : requête exacte', corps(e, 'POST /settings') === '{"site":"principal","objectiveKwh":850}', corps(e, 'POST /settings'));
  await attendre(60); e.soumettre(nombre(e, 'Objectif mensuel', '')); await parti(e, 'POST /settings', 2);
  check('objectif vide : retiré', corps(e, 'POST /settings') === '{"site":"principal","objectiveKwh":null}', corps(e, 'POST /settings'));
  check('bilan : comparaison, objectif et dernier envoi', e.texte().includes('Par rapport à novembre 2026 : consommation −12 %, hors horaires −30 %, économies +8 %.') && e.texte().includes('à 2 destinataires, 1 en échec'), e.texte().slice(-900));
  check('bilan : par règle et par équipement', lire(ligne(e, 'Scénarios')).includes('11 coupures') && lire(panneau(e, 'Par équipement')).includes('Climatiseur salle 1'));
  e.remplir('select[aria-label="Mois du bilan"]', '2026-11'); await e.jusqua(() => e.appels.some((a) => a.chemin === '/savings' && a.recherche.includes('month=2026-11')));
  check('bilan : autre mois demandé, site compris', e.appels.some((a) => a.chemin === '/savings' && a.recherche.includes('month=2026-11') && a.recherche.includes('site=principal')));
  e.cliquer('texte:Envoyer maintenant'); await attendre(20); check('envoi : confirmé d\'abord', !e.appel('POST /savings/report/send'));
  e.cliquer('texte:Confirmer l\'envoi'); await parti(e, 'POST /savings/report/send');
  check('envoi : requête exacte', corps(e, 'POST /savings/report/send') === '{"month":"2026-12"}' && await e.jusqua(() => e.doc.body.textContent.includes('Bilan envoyé à 2 destinataires')), corps(e, 'POST /savings/report/send'));
  check('économies : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();

  e = await ouvrir({ page: 'energy-savings', role: 'manager', api: { ...api, 'GET /savings': { ...bilan, report: { recipients: 2, last: null } }, 'POST /settings': refus(400, 'Objectif invalide'), 'POST /savings/report/send': refus(409, 'L\'envoi des alertes est désactivé') } });
  await e.jusqua(() => titres(e).includes('Envoi du bilan'));
  e.soumettre(nombre(e, 'Objectif mensuel', '700')); check('objectif refusé : message affiché', await e.jusqua(() => e.texte().includes('Objectif invalide')));
  e.cliquer('texte:Envoyer maintenant'); await attendre(20); e.cliquer('texte:Confirmer l\'envoi'); check('envoi refusé : message affiché', await e.jusqua(() => e.texte().includes('L\'envoi des alertes est désactivé'))); e.fermer();

  e = await ouvrir({ page: 'energy-savings', role: 'manager', api: { 'GET /config': config({ objectiveKwh: null, tariffPerKwh: null }), 'GET /savings/summary': { savedWh: 0, savedCost: null, cuts: 0, currency: 'FCFA' }, 'GET /savings': { ...bilan, objective: null, previous: null, totals: { ...bilan.totals, cost: null, offCost: null, savedCost: null }, cuts: [], byOrigin: [], report: { recipients: 0, last: null } } } });
  await e.jusqua(() => titres(e).includes('Envoi du bilan'));
  check('sans objectif ni tarif : absents, jamais inventés', kpis(e)[1] === 'Économie estimée–Tarif du site non renseigné' && kpis(e)[2] === 'Objectif mensuel–Aucun objectif' && e.texte().includes('Renseignez le tarif du kWh'), kpis(e));
  check('sans destinataire : envoi désactivé et dit', e.trouver('texte:Envoyer maintenant').disabled && e.texte().includes('Aucun destinataire ne reçoit le bilan')); e.fermer();

  e = await ouvrir({ page: 'energy-savings', role: 'manager', api: { ...api, 'GET /config': SITES2({ objectiveKwh: 900 }), 'GET /savings': { ...bilan, sites: [{ name: 'Site d\'essai', tariff: 100, totals: bilan.totals, measuredDays: 2, objective: null }, { name: 'Annexe', tariff: null, totals: { ...bilan.totals, cost: null, savedCost: null }, measuredDays: 1, objective: null }] } } });
  await e.jusqua(() => e.$('select[aria-label="Sites du bilan"]'));
  const avant = e.appels.length; const sel = e.$('select[aria-label="Sites du bilan"]'); sel.selectedIndex = 1; sel.dispatchEvent(new e.win.Event('change', { bubbles: true }));
  await e.jusqua(() => e.appels.slice(avant).some((a) => a.chemin === '/savings'));
  check('plusieurs sites : ensemble demandé sans site', e.appels.slice(avant).find((a) => a.chemin === '/savings').recherche === '' && lire(panneau(e, 'Par site')).includes('Annexe'), e.appels.slice(avant).map((a) => a.chemin + a.recherche)); e.fermer();
});

await partie('factures', async () => {
  const n = new Date(), k = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, from = k(new Date(n.getFullYear(), n.getMonth() - 1, 1)), to = k(new Date(n.getFullYear(), n.getMonth(), 0));
  const cmp = { verdict: 'check', coverage: 98, lines: [{ key: 'energy', label: 'Énergie du mois', billed: 1240, measured: 1180, unit: 'kWh', diffPct: -4.8, level: 'check' }, { key: 'max', label: 'Puissance maximale', billed: 12, measured: 11.8, unit: 'kW', diffPct: -1.7, level: 'ok' }], notes: ['Énergie : écart de 4,8 %.'] };
  const f1 = { id: 'f1', from, to, kwh: 1240, peakKwh: 300, offKwh: null, maxKw: 12, subscribedKw: null, fixed: null, penalty: null, taxes: null, total: 145000, addedAt: Date.now(), cmp };
  const f2 = { ...f1, id: 'f2', from: '2026-09-01', to: '2026-09-30', kwh: null, total: 90000, cmp: { verdict: 'impossible', coverage: 12, lines: [], notes: ['Mesures sous 80 % de la période.'] } };
  const nouvelle = { ...f1, id: 'f3', kwh: 1200, cmp: { ...cmp, verdict: 'ok', lines: [{ ...cmp.lines[0], billed: 1200, diffPct: -1.7, level: 'ok' }] } };
  let liste = [f1, f2];
  const api = { 'GET /meters/:id/invoices': () => liste, 'POST /meters/:id/invoices': () => (liste = [nouvelle, ...liste.filter((x) => x.id !== 'f3')]), 'DELETE /meters/:id/invoices/:f': ({ chemin }) => (liste = liste.filter((x) => !chemin.endsWith(x.id))) };
  let e = await ouvrir({ page: 'factures', role: 'manager', api });
  await e.jusqua(() => e.texte().includes('145 000'));
  check('factures : trois chiffres de la facture la plus récente', kpis(e)[0] === 'Compteur1 180 kWhPériode facturée' && kpis(e)[1] === 'Facture1 240 kWhSaisie du site' && kpis(e)[2] === 'Écart−60 kWhCompteur face à la facture : −4,8 %', kpis(e));
  check('factures : blocs', titres(e) === 'Vérifier la consommation | Factures saisies' && e.$('input[aria-label="Consommation facturée"]').value === '1240', titres(e));
  check('factures : tableau et comparaison impossible', e.$$('.main tbody tr').length === 2 && lire(e.$$('.main tbody tr')[0]).includes('À vérifier') && lire(e.$$('.main tbody tr')[1]).includes('Comparaison impossible') && lire(e.$$('.main tbody tr')[1]).includes('–'));
  e.soumettre(nombre(e, 'Consommation facturée', '1200')); await parti(e, 'DELETE /meters/:id/invoices/:f');
  check('volume du mois : nouvelle facture, autres chiffres gardés, puis l\'ancienne retirée', corps(e, 'POST /meters/:id/invoices') === JSON.stringify({ from, to, kwh: 1200, total: 145000, peakKwh: 300, maxKw: 12 }) && e.appel('DELETE /meters/:id/invoices/:f').chemin.endsWith('/invoices/f1') && e.appels.findIndex((a) => a.methode === 'POST') < e.appels.findIndex((a) => a.methode === 'DELETE'), corps(e, 'POST /meters/:id/invoices'));
  await e.jusqua(() => kpis(e)[2].includes('−20 kWh')); check('volume du mois : chiffres à jour', kpis(e)[2].startsWith('Écart−20 kWh'), kpis(e));
  bouton(e, 'Détail', '.main').click(); await e.jusqua(() => e.$('#modal table'));
  check('détail : lignes, constats et couverture', lire(e.$('#modal')).includes('Énergie du mois1 200 kWh1 180 kWh−1,7 %') && lire(e.$('#modal')).includes('du 1er ') && lire(e.$('#modal')).includes('Énergie : écart de 4,8 %.') && lire(e.$('#modal')).includes('98 % de la période'), lire(e.$('#modal')));
  bouton(e, 'Retirer cette facture').click(); await attendre(20); const nDel = e.appels.filter((a) => a.methode === 'DELETE').length; bouton(e, 'Confirmer le retrait').click(); await e.jusqua(() => e.appels.filter((a) => a.methode === 'DELETE').length > nDel);
  check('détail : retrait confirmé', nDel === 1 && await ferme(e)); await attendre(30);
  e.cliquer('texte:Saisir une facture'); await attendre(30); e.soumettre(); await attendre(20);
  check('saisie : période exigée, rien d\'envoyé', erreur(e) === 'Saisissez le début et la fin de la période' && e.appels.filter((a) => a.cle === 'POST /meters/:id/invoices').length === 1);
  e.remplir('#modal [name=from]', '2026-10-01'); e.remplir('#modal [name=to]', '2026-10-31'); e.remplir('#modal [name=kwh]', '980.5'); e.remplir('#modal [name=total]', '120000'); e.soumettre(); await parti(e, 'POST /meters/:id/invoices', 2);
  const c = e.appel('POST /meters/:id/invoices').corps;
  check('saisie : neuf valeurs, vides permises', Object.keys(c).sort().join() === 'fixed,from,kwh,maxKw,offKwh,peakKwh,penalty,subscribedKw,taxes,to,total' && String(c.kwh) === '980.5' && c.peakKwh === '' && c.from === '2026-10-01', c);
  check('saisie : fermée après envoi', await ferme(e)); check('factures : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();

  e = await ouvrir({ page: 'factures', role: 'manager', api: { ...api, 'GET /meters/:id/invoices': [f2], 'POST /meters/:id/invoices': refus(400, 'Période de plus de 130 jours') } });
  await e.jusqua(() => e.texte().includes('90 000'));
  check('comparaison impossible : aucun écart affiché', kpis(e)[0] === 'Compteur–Comparaison impossible' && kpis(e)[2].startsWith('Écart–') && e.$('input[aria-label="Consommation facturée"]').value === '', kpis(e));
  e.cliquer('texte:Saisir une facture'); await attendre(30); e.remplir('#modal [name=from]', '2026-01-01'); e.remplir('#modal [name=to]', '2026-10-31'); e.soumettre();
  check('facture refusée : message du serveur', await e.jusqua(() => erreur(e) === 'Période de plus de 130 jours') && e.$('#modal').hasAttribute('open')); e.fermer();
  e = await ouvrir({ page: 'factures', role: 'admin', api: { 'GET /meters': [] } });
  check('sans compteur : dit, ajout pour l\'administrateur, rien demandé', e.texte().includes('n\'a pas de compteur principal') && e.trouver('texte:Ajouter le compteur') && !e.appels.some((a) => a.chemin.includes('invoices')) && kpis(e)[0] === 'Compteur–Aucun compteur principal', kpis(e)); e.fermer();
  e = await ouvrir({ page: 'factures', role: 'operator', api }); check('factures : page fermée à l\'opérateur', !e.texte().includes('Rapprochement Senelec') && !e.appels.some((a) => a.chemin.includes('invoices'))); e.fermer();
});

await partie('anomalies', async () => {
  const t = Date.now(), base = releve('/anomalies'), a = { id: 'a1', rule: 'puissance', target: 'clim-salle-1', kind: 'device', name: 'Climatiseur salle 1', site: 'principal', label: 'Puissance en hausse', text: '1 420 W au lieu de 1 050 W depuis 3 jours', severity: 'warning', status: 'open', since: t - 3 * JOUR, openedAt: t - JOUR, monthlyKwh: 62, monthlyCost: 6200 };
  const b = { ...a, id: 'a2', rule: 'sansconso', label: 'Allumé sans consommer', target: 'lampe-hall', name: 'Lampe hall', status: 'ignored', ignoredUntil: t + 5 * JOUR, ignoreReason: 'Ampoule commandée', monthlyKwh: null, monthlyCost: null }, c = { ...a, id: 'a3', label: 'Marche plus longue que d\'habitude', status: 'resolved', resolvedAt: t - 2 * JOUR };
  const vue = { ...base, items: [a, b, c] }, serie = { rule: 'puissance', unit: 'W', reference: 1050, points: Array.from({ length: 10 }, (_, i) => ({ ts: t - (10 - i) * JOUR, v: i === 4 ? null : 1000 + i * 40, flagged: i > 6 })) };
  const api = { 'GET /anomalies': vue, 'GET /anomalies/:id/series': serie, 'POST /anomalies/run': vue, 'POST /anomalies/settings': vue.settings, 'POST /anomalies/:id/ignore': a, 'POST /anomalies/:id/reopen': b };
  let e = await ouvrir({ page: 'anomalies', role: 'manager', api });
  await e.jusqua(() => e.$('.main svg path') && titres(e).includes('Anomalies terminées'));
  check('anomalies : un panneau par anomalie, puis le graphique', titres(e) === 'Puissance en hausse | Allumé sans consommer | Consommation électrique | Suivi de l\'analyse | Anomalies terminées', titres(e));
  check('anomalie : constat, date, consigne et coût', lire(panneau(e, 'Puissance en hausse')).includes('1 420 W au lieu de 1 050 W') && lire(panneau(e, 'Puissance en hausse')).includes('Ouverte depuis le') && lire(panneau(e, 'Puissance en hausse')).includes('filtre, gaz') && lire(panneau(e, 'Puissance en hausse')).includes('62 kWh, 6 200 FCFA par mois'), lire(panneau(e, 'Puissance en hausse')));
  check('anomalie : courbe et référence, aucune pour un relais', await e.jusqua(() => lire(panneau(e, 'Puissance en hausse')).includes('Référence 1 050 W')) && !e.appels.some((x) => x.chemin === '/anomalies/a2/series'));
  check('anomalie ignorée : échéance et motif', lire(panneau(e, 'Allumé sans consommer')).includes('Ignorée jusqu\'au') && lire(panneau(e, 'Allumé sans consommer')).includes('motif : Ampoule commandée'));
  e.cliquer('texte:Ignorer 7 jours'); await parti(e, 'POST /anomalies/:id/ignore'); check('ignorer 7 jours : requête exacte', corps(e, 'POST /anomalies/:id/ignore') === '{"days":7,"reason":""}' && e.appel('POST /anomalies/:id/ignore').chemin === '/anomalies/a1/ignore');
  await attendre(40); e.cliquer('texte:Autre durée'); await attendre(30); e.remplir('#modal [name=days]', '90'); e.remplir('#modal [name=reason]', 'Travaux'); e.soumettre(); await parti(e, 'POST /anomalies/:id/ignore', 2);
  check('ignorer : durée et motif', corps(e, 'POST /anomalies/:id/ignore') === '{"days":90,"reason":"Travaux"}' && await ferme(e), corps(e, 'POST /anomalies/:id/ignore'));
  e.cliquer('texte:Rouvrir'); await parti(e, 'POST /anomalies/:id/reopen'); check('rouvrir', e.appel('POST /anomalies/:id/reopen').chemin === '/anomalies/a2/reopen');
  e.cliquer('texte:Recalculer'); await parti(e, 'POST /anomalies/run'); check('recalculer : site affiché', e.appel('POST /anomalies/run').recherche === '?site=principal', e.appel('POST /anomalies/run'));
  check('pas assez de mesures : dit', e.texte().includes('Pas assez de mesures (2)') && e.texte().includes('1 nuit sur 3 nécessaires'));
  e.cliquer('texte:Réglages'); await attendre(30); check('réglages : cinq règles', e.$$('#modal fieldset').length === 5 && e.$('#modal [name=puissance-pct]').value === '25');
  e.remplir('#modal [name=puissance-pct]', '30'); e.remplir('#modal [name=pic-on]', false); e.soumettre(); await parti(e, 'POST /anomalies/settings');
  check('réglages : requête exacte', corps(e, 'POST /anomalies/settings') === JSON.stringify({ enabled: true, rules: { puissance: { on: true, pct: 30 }, duree: { on: true, pct: 50, minHours: 2 }, sansconso: { on: true, minutes: 30 }, fond: { on: true, pct: 20, minW: 200 }, pic: { on: false } } }), corps(e, 'POST /anomalies/settings'));
  await ferme(e); e.cliquer('texte:Voir l\'équipement'); check('fiche de l\'équipement ouverte', await e.jusqua(() => e.$('#modal').hasAttribute('open') && lire(e.$('#modal')).includes('Climatiseur salle 1')));
  check('anomalies : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();
  e = await ouvrir({ page: 'anomalies', role: 'manager', api: { ...api, 'POST /anomalies/:id/ignore': refus(404, 'Anomalie inconnue'), 'POST /anomalies/settings': refus(400, 'Seuil invalide') } }); await e.jusqua(() => e.trouver('texte:Ignorer 7 jours'));
  e.cliquer('texte:Ignorer 7 jours'); check('ignorer refusé : message affiché', await e.jusqua(() => e.texte().includes('Anomalie inconnue')));
  e.cliquer('texte:Réglages'); await attendre(30); e.soumettre(); check('réglages refusés : message affiché', await e.jusqua(() => erreur(e) === 'Seuil invalide')); e.fermer();
  e = await ouvrir({ page: 'anomalies', role: 'operator', api }); await e.jusqua(() => titres(e).includes('Suivi'));
  check('opérateur : lecture seule', !interdits(e, 'Ignorer 7 jours', 'Autre durée', 'Rouvrir', 'Recalculer', 'Réglages').length && titres(e).startsWith('Puissance en hausse')); e.fermer();
  e = await ouvrir({ page: 'anomalies', role: 'manager', api: { 'GET /anomalies': { ...base, items: [], settings: { ...base.settings, enabled: false } } } }); await e.jusqua(() => titres(e).includes('Suivi'));
  check('détection coupée : dite', e.texte().includes('La détection est coupée')); e.fermer();
  e = await ouvrir({ page: 'anomalies', role: 'manager', api: { 'GET /anomalies': base } }); await e.jusqua(() => titres(e).includes('Suivi')); check('aucune anomalie : dit', e.texte().includes('Aucune anomalie ouverte ni ignorée.')); e.fermer();
  e = await ouvrir({ page: 'anomalies', role: 'manager', api: { 'GET /anomalies': refus(500, 'Calcul indisponible') } }); check('anomalies illisibles : erreur et nouvel essai', await e.jusqua(() => e.texte().includes('Calcul indisponible')) && e.trouver('texte:Réessayer')); e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'anomalies', role: 'admin', api }); await e.jusqua(() => titres(e).includes('Suivi'));
  check('supervision avec session : lecture, sans motif', titres(e).startsWith('Puissance en hausse') && !e.texte().includes('Ampoule commandée') && !interdits(e, 'Ignorer 7 jours', 'Rouvrir', 'Recalculer', 'Réglages').length, titres(e)); e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'anomalies', role: '', api }); check('supervision sans session : page fermée, rien demandé', !e.texte().includes('Anomalies de consommation') && !e.appels.some((x) => x.chemin.startsWith('/anomalies'))); e.fermer();
});

await partie('groupe', async () => {
  const t = Date.now(), H = 3600000, g = { configured: true, state: 'run', since: t - 2 * H, settings: { enabled: true, deviceId: 'lampe-hall', deviceName: 'Lampe hall', inputId: 0, closedIsRunning: true, siteId: 'principal', offGridMin: 30, everyH: 250, initialH: 100, tankL: 200, lph: 5, warnH: 6 },
    hours: { month: 12.4, total: 126 }, maintenance: { everyH: 250, doneAt: t - 60 * JOUR, remainingH: 124 }, fuel: { leftL: 136, leftH: 27.2, usedL: 64, levelL: 200, levelAt: t - 9 * JOUR, tankL: 200 },
    runs: [{ start: t - 2 * H, end: null, cut: null, open: true }, { start: t - 3 * JOUR, end: t - 3 * JOUR + 38 * 60000, cut: true }, { start: t - 5 * JOUR, end: t - 5 * JOUR + H, cut: null, lost: true }] };
  const api = { 'GET /generator': g, 'POST /generator/serviced': { ...g, maintenance: { everyH: 250, doneAt: t, remainingH: 250 } }, 'POST /generator/refill': g, 'POST /generator/settings': g };
  let e = await ouvrir({ page: 'energy-generator', role: 'admin', api }); await e.jusqua(() => kpis(e).length === 4);
  check('groupe : quatre chiffres de la maquette', kpis(e)[0].startsWith('ÉtatEn marcheContact inverseur') && kpis(e)[1] === 'Heures de marche126 hDont 12,4 h ce mois-ci' && kpis(e)[2] === 'Carburant estimé68 %Environ 136 L sur 200 L' && kpis(e)[3] === 'Prochain entretien124 hAvant maintenance', kpis(e));
  const trs = e.$$('.main tbody tr').map(lire); check('groupe : marches et entretien', trs.length === 4 && trs[0].startsWith('Marche en cours2 h 00') && trs[0].includes('À déterminer à l\'arrêt') && trs[1].includes('38 min') && trs[1].includes('Coupure du réseau détectée') && trs[2].includes('(fin estimée)') && trs[3].startsWith('Entretien'), trs);
  check('groupe : maintenance et interventions pour un administrateur', titres(e) === 'Maintenance | Entretien et carburant' && e.trouver('texte:Voir les interventions'), titres(e));
  check('carburant : dit estimé', lire(panneau(e, 'Entretien et carburant')).includes('une estimation d\'après les heures de marche, pas une mesure'));
  e.cliquer('texte:Entretien fait'); await attendre(20); check('entretien : confirmé d\'abord', !e.appel('POST /generator/serviced')); e.cliquer('texte:Confirmer l\'entretien'); await parti(e, 'POST /generator/serviced');
  check('entretien : requête et chiffre à jour', corps(e, 'POST /generator/serviced') === '{}' && await e.jusqua(() => kpis(e)[3].includes('250 h')), kpis(e));
  e.cliquer('texte:Noter le niveau'); await attendre(30); e.soumettre(); await attendre(20); check('niveau vide : refusé sans requête', erreur(e) === 'Saisissez le niveau relevé' && !e.appel('POST /generator/refill'));
  e.remplir('#modal [name=levelL]', '150.5'); e.soumettre(); await parti(e, 'POST /generator/refill'); check('niveau : requête exacte', corps(e, 'POST /generator/refill') === '{"levelL":150.5}' && await ferme(e));
  bouton(e, 'Réglages', '.main').click(); await attendre(30); e.remplir('#modal [name=offGridMin]', '45'); e.remplir('#modal [name=warnH]', ''); e.soumettre(); await parti(e, 'POST /generator/settings'); const c = e.appel('POST /generator/settings').corps;
  check('réglages : requête complète', c.enabled === true && c.deviceId === 'lampe-hall' && c.inputId === 0 && c.closedIsRunning === true && c.offGridMin === 45 && c.warnH === '' && c.initialH === 100 && Object.keys(c).sort().join() === 'closedIsRunning,deviceId,enabled,everyH,initialH,inputId,lph,offGridMin,tankL,warnH' && await ferme(e), c);
  check('groupe : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();
  e = await ouvrir({ page: 'energy-generator', role: 'manager', api: { ...api, 'POST /generator/settings': refus(400, 'Numéro d\'entrée invalide'), 'POST /generator/serviced': refus(400, 'Intervalle non réglé') } }); await e.jusqua(() => kpis(e).length === 4);
  check('gestionnaire : réglages, pas d\'interventions', e.trouver('texte:Réglages') && !e.trouver('texte:Voir les interventions'));
  e.cliquer('texte:Entretien fait'); await attendre(20); e.cliquer('texte:Confirmer l\'entretien'); check('entretien refusé : affiché', await e.jusqua(() => e.texte().includes('Intervalle non réglé')));
  bouton(e, 'Réglages', '.main').click(); await attendre(30); e.soumettre(); check('réglages refusés : affichés', await e.jusqua(() => erreur(e) === 'Numéro d\'entrée invalide')); e.fermer();
  e = await ouvrir({ page: 'energy-generator', role: 'operator', api }); await e.jusqua(() => kpis(e).length === 4); check('opérateur : lecture seule', !interdits(e, 'Réglages', 'Entretien fait', 'Noter le niveau', 'Voir les interventions').length); e.fermer();
  e = await ouvrir({ page: 'energy-generator', role: 'manager', api: { 'GET /generator': { ...g, state: 'unknown', since: null, maintenance: { everyH: 250, doneAt: null, remainingH: -12 }, fuel: null, runs: [] } } }); await e.jusqua(() => kpis(e).length === 4);
  check('état inconnu : dit, jamais « arrêt »', kpis(e)[0].startsWith('ÉtatInconnu') && e.texte().includes('Aucune marche n\'est comptée tant que la lecture manque') && kpis(e)[2] === 'Carburant estimé–Niveau non saisi' && kpis(e)[3] === 'Prochain entretienÀ faireDépassé de 12 h', kpis(e)); e.fermer();
  e = await ouvrir({ page: 'energy-generator', role: 'manager' }); await e.jusqua(() => kpis(e).length === 4); check('sans groupe : dit, configuration proposée', kpis(e)[0].startsWith('ÉtatNon configuré') && titres(e) === 'Aucun groupe suivi' && kpis(e)[1].includes('–') === !releve('/generator').hours, kpis(e));
  e.cliquer('texte:Configurer le suivi'); await attendre(30); check('sans groupe : fenêtre de réglages', e.$('#modal [name=enabled]').checked && e.$$('#modal [name=deviceId] option').length === releve('/devices').length + 1); e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'energy-generator', role: '', api: { 'GET /generator': { configured: true, state: 'stop', since: null } } }); await e.jusqua(() => kpis(e).length);
  check('supervision sans session : état seul', kpis(e).length === 1 && kpis(e)[0] === 'ÉtatÀ l\'arrêtContact inverseur' && !e.$('.main table') && !interdits(e, 'Réglages', 'Entretien fait', 'Noter le niveau', 'Voir les interventions', 'Configurer le suivi').length && !e.texte().includes('Lampe hall'), kpis(e)); e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'energy-generator', role: 'admin', api: { 'GET /generator': { configured: false, state: 'off', since: null } } }); await e.jusqua(() => kpis(e).length); check('supervision, sans groupe : dit, aucune commande', titres(e) === 'Aucun groupe suivi' && !e.trouver('texte:Configurer le suivi')); e.fermer();
});

await partie('solaire', async () => {
  const s = { configured: true, id: 'solaire-1', name: 'Production solaire', online: true, state: 'ok', lastSeen: Date.now(), powerKw: 0.84, todayKwh: 3.21, monthKwh: 96, peakKwp: 3, phaseCount: 1, selfUse: { kwh: 72, pct: 75 }, injectedKwh: 24, battery: null, host: '192.0.2.4', via: null, internet: false, lastError: '', brand: 'Shelly', modelLabel: 'Pro EM', protocol: 'HTTP · réseau local' };
  const api = { 'GET /solar': s, 'GET /boxes': [{ id: 'b1', name: 'Maison', connected: true }], 'POST /solar': s, 'POST /solar/:site/settings': s, 'DELETE /solar/:site': { ok: true } };
  let e = await ouvrir({ page: 'energy-solar', role: 'admin', api }); await e.jusqua(() => titres(e).includes('Bilan du mois'));
  check('solaire : trois chiffres, batterie jamais inventée', kpis(e)[0] === 'Production du jour3,21 kWhCompteur en ligne' && kpis(e)[1] === 'Production instantanée840 W28 % de la puissance installée' && kpis(e)[2] === 'État batterie–Non raccordée', kpis(e));
  check('solaire : blocs', titres(e) === 'État de charge | Production solaire | Bilan du mois' && lire(panneau(e, 'État de charge')).includes('Aucune batterie raccordée.'), titres(e));
  check('solaire : graphique de la production', e.appels.some((a) => a.chemin === '/energy/chart' && a.recherche.includes('source=solar')) && lire(panneau(e, 'Bilan du mois')).includes('75 % de la production du mois'));
  e.cliquer('texte:Configurer'); await attendre(30); check('réglages : valeurs actuelles', e.$('#modal [name=host]').value === '192.0.2.4' && e.$('#modal [name=peakKwp]').value === '3' && e.$('#modal [name=password]').value === '');
  e.remplir('#modal [name=peakKwp]', '3.6'); e.remplir('#modal [name=phases]', '3'); e.soumettre(); await parti(e, 'POST /solar/:site/settings');
  check('réglages : requête exacte', corps(e, 'POST /solar/:site/settings') === '{"name":"Production solaire","peakKwp":3.6,"host":"192.0.2.4","password":"","via":"","phases":3}' && e.appel('POST /solar/:site/settings').chemin === '/solar/principal/settings' && await ferme(e), corps(e, 'POST /solar/:site/settings'));
  await attendre(30); e.cliquer('texte:Configurer'); await attendre(30); bouton(e, 'Retirer').click(); await attendre(20); check('retrait : confirmé d\'abord', !e.appel('DELETE /solar/:site')); bouton(e, 'Confirmer le retrait').click(); await parti(e, 'DELETE /solar/:site'); check('retrait : site affiché', e.appel('DELETE /solar/:site').chemin === '/solar/principal' && await ferme(e));
  check('solaire : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();

  e = await ouvrir({ page: 'energy-solar', role: 'admin', api: { ...api, 'GET /solar': { configured: false }, 'POST /solar': ({ corps: c }) => (c.internet ? { ...s, linkUrl: 'wss://exemple/m/x', linkCode: 'YAXM1-essai', linkCa: null, linkLocal: false } : c.host === '192.0.2.9' ? refus(502, 'Le module ne répond pas') : s) } }); await e.jusqua(() => titres(e).includes('Compteur de production'));
  check('sans solaire : dit, rien d\'inventé', kpis(e).every((x) => x.includes('–')) && titres(e) === 'État de charge | Compteur de production', kpis(e));
  e.cliquer('texte:Ajouter le compteur de production'); await attendre(30); e.soumettre(); await attendre(20); check('ajout : adresse exigée', erreur(e) === "Saisissez l'adresse IP du compteur" && !e.appel('POST /solar'));
  e.remplir('#modal [name=host]', '192.0.2.9'); e.remplir('#modal [name=ou]', 'b1'); e.soumettre(); check('ajout refusé : message, fenêtre ouverte', await e.jusqua(() => erreur(e) === 'Le module ne répond pas'));
  check('ajout par un boîtier : requête exacte', corps(e, 'POST /solar') === '{"site":"principal","name":"Production solaire","phases":1,"peakKwp":null,"host":"192.0.2.9","password":"","via":"b1"}', corps(e, 'POST /solar'));
  e.remplir('#modal [name=ou]', 'internet'); await attendre(20); check('ajout par Internet : ni adresse ni mot de passe', !e.$('#modal [name=host]') && !e.$('#modal [name=password]')); e.soumettre(); await parti(e, 'POST /solar', 2);
  check('ajout par Internet : requête exacte puis code de raccordement', corps(e, 'POST /solar') === '{"site":"principal","name":"Production solaire","phases":1,"peakKwp":null,"internet":true}' && await e.jusqua(() => [...e.$$('#modal input, #modal textarea, #modal code')].some((x) => (x.value || x.textContent).includes('YAXM1-essai')) || lire(e.$('#modal')).includes('YAXM1-essai')), corps(e, 'POST /solar')); e.fermer();
  e = await ouvrir({ page: 'energy-solar', role: 'manager', api: { ...api, 'GET /solar': { ...s, online: false, state: 'offline', powerKw: null, todayKwh: null, selfUse: null, injectedKwh: null, peakKwp: null } } }); await e.jusqua(() => titres(e).includes('Bilan du mois'));
  check('compteur hors ligne : valeurs absentes, aucune commande au gestionnaire', kpis(e)[0].startsWith('Production du jour–') && kpis(e)[1] === 'Production instantanée–Compteur hors ligne' && !e.trouver('texte:Configurer') && lire(panneau(e, 'Bilan du mois')).includes('Hors ligne'), kpis(e)); e.fermer();
  e = await ouvrir({ page: 'energy-solar', role: 'manager', api: { 'GET /solar': { configured: false } } }); await e.jusqua(() => titres(e).includes('Compteur de production')); check('sans solaire, gestionnaire : pas d\'ajout', !e.trouver('texte:Ajouter le compteur de production') && e.texte().includes('Un administrateur peut l\'ajouter')); e.fermer();
});

fin();
