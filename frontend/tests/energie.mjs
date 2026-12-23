// Pages Énergie : vue d'ensemble, compteur principal, consommations, qualité électrique, délestage. Chaque action (requête et corps),
// chaque refus affiché, chaque droit. Lancer après : node tests/outils/construire.mjs client supervision
import { attendre, check, fin, ouvrir, releve } from './outils/ecran.mjs';

const seulement = process.argv[2]; // node tests/energie.mjs compteur : une partie
const partie = async (nom, faire) => { if (!seulement || seulement === nom) await faire(); };
const compteurs = (plus = {}, contrat = {}) => { const m = releve('/meters')[0]; return [{ ...m, brand: 'Shelly', modelLabel: 'Pro 3EM', protocol: 'HTTP', phaseCount: 3, ...plus, contract: { ...m.contract, ...contrat } }]; };
const EN_LIGNE = { online: true, state: 'ok', lastSeen: Date.now() };
const panneau = (e, titre) => e.$$('.panel').find((x) => x.querySelector('h2')?.textContent.trim() === titre);
const lire = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const champ = (e, libelle) => { const l = e.$$('#modal label').find((x) => x.textContent.trim().startsWith(libelle)); return l && e.doc.getElementById(l.getAttribute('for')); };
const titres = (e) => e.$$('.main .panel h2, .main .section-head h2').map((h) => h.textContent.trim()).join(' | ');
const relu = (e, chemin, n) => e.appels.filter((a) => a.methode === 'GET' && a.chemin === chemin).length > n;

await partie('compteur', async () => {
  const contrat = { subscribedKw: 40, alertPct: 90, peakPrice: 165, offPrice: 105, fixedPerKw: 1200, pfMin: 0.95, imbalanceMaxPct: 10 };
  const mois = { peakKwh: 40.7, offKwh: 300.3, kwh: 341, maxKw: 37.4, maxTs: Date.now() - 86400000, exceed: 2, peakCost: 6716, offCost: 31532, fixedCost: 48000, cost: 86248, coverage: 92 };
  const complet = compteurs({ ...EN_LIGNE, powerKw: 38, avgKw: 37.6, pct: 94, month: mois, today: { ...mois, peakKwh: 25, offKwh: 75, kwh: 100 }, week: { maxKw: 39.1, maxTs: Date.now() - 172800000 }, trackedKwh: 60,
    extra: { hz: 50.01, neutralA: 7.89, totalKva: 41, totalA: 131.58, inKwh: 436, outKwh: 0, imbalancePct: 14, pfMin: 0.92, vMin: 218.4, pfLow: true, imbalanceHigh: true } }, contrat);

  let e = await ouvrir({ page: 'energy-meter', role: 'manager', api: { 'GET /meters': complet, 'POST /meters/:id/contract': complet[0] } });
  check('compteur : les deux blocs de la maquette d\'abord, dans l\'ordre', titres(e).startsWith('Compteur principal | Consommation électrique | '), titres(e));
  check('compteur : suite des blocs', titres(e).endsWith('Puissance souscrite | Heures de pointe | Puissance dans le temps | Mois en cours | Qualité des mesures'), titres(e));
  check('compteur : triphasé, trois phases', e.$$('.phase-card').length === 3 && e.texte('.head').includes('Triphasé · Pro 3EM'), e.texte('.head'));
  const ps = () => lire(panneau(e, 'Puissance souscrite'));
  check('souscription : puissance, part et verdict', ps().includes('37,6 kW') && ps().includes('94 %') && ps().includes('40 kW souscrits, alerte à 90 %') && ps().includes('Proche de la puissance souscrite'), ps());
  check('souscription : maximums du mois et de 7 jours', ps().includes('Maximum du mois37,4 kW') && ps().includes('39,1 kW'), ps());
  check('jauge : bout à 120 %, repère à la souscription', panneau(e, 'Puissance souscrite').querySelector('.jauge-seuil i').style.left.startsWith('83.3') && panneau(e, 'Puissance souscrite').querySelector('.jauge-seuil div').style.width.startsWith('78.3'));
  const hp = lire(panneau(e, 'Heures de pointe'));
  check('pointe : créneau, énergies et part non suivie', hp.includes('pointe de 19 h à 23 h') && hp.includes('25,00 kWh · 25 %') && hp.includes('75,00 kWh · 75 %') && hp.includes('40,00 kWh · 40 %'), hp);
  const mo = lire(panneau(e, 'Mois en cours'));
  check('mois : montant avec prime fixe, pointe, maximum, dépassements', mo.includes('≈ 86 248 FCFA'.replace(' ', ' ')) || /86.248 FCFA/.test(mo), mo);
  check('mois : prime fixe, dépassements et couverture', /prime fixe 48.000 FCFA/.test(mo) && mo.includes('Dépassements2') && mo.includes('92 % du temps écoulé') && mo.includes('fait foi'), mo);
  const q = lire(panneau(e, 'Qualité des mesures'));
  check('qualité : jugements des seuils réglés', q.includes('218,4 V') && q.includes('0,92Sous le minimum réglé') && q.includes('14 %Au-dessus du maximum réglé') && q.includes('131,58 A') && !q.includes('réinjectée'), q);
  check('courbe : 24 heures lues, bande de pointe', e.appels.some((a) => a.chemin.endsWith('/curve') && a.recherche === '?hours=24'));
  e.cliquer('texte:7 jours'); await e.jusqua(() => e.appels.some((a) => a.recherche === '?hours=168'));
  check('courbe : 7 jours', e.appels.some((a) => a.chemin.endsWith('/curve') && a.recherche === '?hours=168'));
  e.cliquer('texte:Profil par heure'); await e.jusqua(() => e.appels.some((a) => a.chemin.endsWith('/profile')));
  check('courbe : profil par heure sur 30 jours', e.appels.some((a) => a.chemin.endsWith('/profile') && a.recherche === '?days=30') && lire(panneau(e, 'Puissance dans le temps')).includes('30 derniers jours'));
  check('gestionnaire : pas de réglage du compteur, abonnement permis', !e.$$('button').some((b) => b.textContent.includes('Configurer')) && e.$('#meter-type').disabled && e.$$('button').some((b) => b.textContent.trim() === 'Abonnement'));
  e.cliquer('texte:Abonnement'); await attendre(20);
  check('abonnement : champs remplis', champ(e, 'Puissance souscrite').value === '40' && champ(e, 'Prime fixe').value === '1200' && champ(e, 'Début').value === '19:00');
  e.remplir(champ(e, 'Puissance souscrite'), '45,5'); e.remplir(champ(e, 'Début'), '18:00'); e.remplir(champ(e, 'Facteur de puissance'), '');
  e.cliquer('texte:Rétablir 19 h à 23 h'); await attendre(10);
  check('abonnement : heures de la grille rétablies', champ(e, 'Début').value === '19:00' && champ(e, 'Fin').value === '23:00');
  const avant = e.appels.length; e.soumettre(); await e.jusqua(() => e.appel('POST /meters/:id/contract') && !e.$('#modal').hasAttribute('open'));
  check('abonnement : corps envoyé', JSON.stringify(e.appel('POST /meters/:id/contract').corps) === JSON.stringify({ subscribedKw: '45,5', alertPct: '90', peakStart: '19:00', peakEnd: '23:00', peakPrice: '165', offPrice: '105', fixedPerKw: '1200', pfMin: '', imbalanceMaxPct: '10' }), e.appel('POST /meters/:id/contract').corps);
  check('abonnement : compteur relu, message', e.appels.slice(avant).some((a) => a.methode === 'GET' && a.chemin === '/meters') && e.texte('#toast') === 'Abonnement enregistré' && !e.$('#modal').hasAttribute('open'));
  check('compteur : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'energy-meter', role: 'manager', api: { 'GET /meters': complet, 'POST /meters/:id/contract': { statut: 400, corps: { error: 'Puissance souscrite invalide (1 à 100 000 kW)' } } } });
  e.cliquer('texte:Abonnement'); await attendre(20); e.soumettre(); await e.jusqua(() => e.texte('#modal').includes('invalide'));
  check('abonnement refusé : message du serveur, fenêtre ouverte', e.texte('#modal').includes('Puissance souscrite invalide') && e.$('#modal').hasAttribute('open'));
  e.fermer();

  // Administrateur : configurer, nouvelle adresse, retirer
  const reglage = { 'GET /meters': compteurs(EN_LIGNE), 'POST /meters/:id/settings': ({ corps }) => (corps.host === '10.9.9.9' ? { statut: 502, corps: { error: 'Connexion impossible : pas de réponse.' } } : { ok: true }), 'DELETE /meters/:id': { ok: true } };
  e = await ouvrir({ page: 'energy-meter', api: reglage });
  e.cliquer('texte:Configurer'); await attendre(30);
  check('configurer : champs de la maquette, fabricant, modèle et protocole lus', e.$$('#modal .field label').slice(0, 5).map((l) => l.textContent).join('|') === 'Nom|Type de compteur|Fabricant|Modèle / référence|Protocole' && champ(e, 'Fabricant').readOnly && champ(e, 'Fabricant').value === 'Shelly' && champ(e, 'Modèle').value === 'Pro 3EM', e.$$('#modal .field label').map((l) => l.textContent));
  e.remplir(champ(e, 'Nom'), '  TGBT  '); e.soumettre(); await e.jusqua(() => e.appel('POST /meters/:id/settings') && !e.$('#modal').hasAttribute('open'));
  check('configurer : nom sans espaces, adresse, type inchangé non envoyé', JSON.stringify(e.appel('POST /meters/:id/settings').corps) === JSON.stringify({ name: 'TGBT', host: '127.0.0.1:8085', password: '', via: '' }), e.appel('POST /meters/:id/settings').corps);
  check('configurer : message', e.texte('#toast') === 'Compteur principal enregistré');
  e.cliquer('texte:Configurer'); await attendre(30);
  e.remplir(champ(e, 'Type de compteur'), '1'); e.remplir(champ(e, 'Adresse IP'), '10.9.9.9'); e.soumettre(); await e.jusqua(() => e.texte('#modal').includes('Connexion impossible'));
  check('configurer : passage en monophasé envoyé, refus affiché', e.appel('POST /meters/:id/settings').corps.phases === 1 && e.texte('#modal').includes('Connexion impossible') && e.$('#modal').hasAttribute('open'));
  e.remplir(champ(e, 'Nom'), ' '); e.soumettre(); await attendre(20);
  check('configurer : nom exigé', e.texte('#modal').includes('Donnez un nom'));
  e.cliquer('texte:Retirer'); await attendre(10); check('retrait : confirmation demandée', !e.appel('DELETE /meters/:id') && e.texte('#modal').includes('Confirmer le retrait'));
  e.cliquer('texte:Confirmer le retrait'); await e.jusqua(() => e.appel('DELETE /meters/:id') && !e.$('#modal').hasAttribute('open'));
  check('retrait : fait', e.appel('DELETE /meters/:id')?.chemin === '/meters/compteur-compteur-principal' && e.texte('#toast') === 'Compteur principal retiré');
  check('réglage : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  const lien = { name: 'Compteur principal', linkUrl: 'wss://essai/m/x', linkCode: 'YAXM1-essai', linkCa: null, linkLocal: false };
  e = await ouvrir({ page: 'energy-meter', api: { 'GET /meters': compteurs({ online: false, state: 'waiting', powerKw: null, avgKw: null, phases: [], extra: null, internet: true, host: null, protocol: 'WebSocket par Internet' }), 'POST /meters/:id/link': lien, 'POST /meters/:id/settings': { ok: true } } });
  check('compteur à raccorder : dit, sans phase inventée', e.texte('.main-meter').includes('En attente de raccordement') && !e.$('.phase-card') && lire(panneau(e, 'Puissance souscrite')).includes('– kW'));
  e.cliquer('texte:Configurer'); await attendre(30);
  check('par Internet : ni adresse ni mot de passe', !champ(e, 'Adresse IP') && !champ(e, 'Mot de passe') && !champ(e, 'Le compteur est'));
  e.cliquer('texte:Nouvelle adresse'); await attendre(10); e.cliquer('texte:Confirmer la nouvelle adresse'); await e.jusqua(() => e.appel('POST /meters/:id/link'));
  await attendre(30);
  check('nouvelle adresse : code remis à la fenêtre de raccordement', e.texte('#modal').includes('YAXM1-essai') || e.erreurs.some((x) => x.includes('Fenêtre inconnue : raccordement')), e.erreurs);
  e.fermer();

  // Sans compteur : dit, ajout réservé à l'administrateur
  const ajout = { 'GET /meters': [], 'POST /meters': ({ corps }) => (corps.internet ? lien : corps.host === '10.1.1.1' ? { statut: 422, corps: { error: 'Ce module ne mesure pas en triphasé' } } : { ...compteurs()[0], name: corps.name }) };
  e = await ouvrir({ page: 'energy-meter', api: ajout });
  check('sans compteur : dit, chiffres des équipements suivis, pas de bloc vide', e.texte('.main-meter').includes('Aucun compteur sur ce site') && e.texte('.main-meter').includes('équipements suivis') && titres(e) === 'Compteur principal | Consommation électrique', titres(e));
  e.cliquer('texte:Ajouter le compteur'); await attendre(30);
  e.remplir(champ(e, 'Nom'), 'Arrivée EDF'); e.remplir(champ(e, 'Type de compteur'), '1'); e.soumettre(); await attendre(20);
  check('ajout : adresse exigée avant l\'envoi', !e.appel('POST /meters') && e.texte('#modal').includes("Saisissez l'adresse IP"));
  e.remplir(champ(e, 'Adresse IP'), '10.1.1.1'); e.soumettre(); await e.jusqua(() => e.texte('#modal').includes('triphasé'));
  check('ajout refusé : message du serveur', e.texte('#modal').includes('Ce module ne mesure pas en triphasé'));
  e.remplir(champ(e, 'Adresse IP'), '10.1.1.2'); e.remplir(champ(e, 'Mot de passe'), 'secret'); e.soumettre(); await e.jusqua(() => !e.$('#modal').hasAttribute('open'));
  check('ajout : corps envoyé', JSON.stringify(e.appel('POST /meters').corps) === JSON.stringify({ name: 'Arrivée EDF', site: 'principal', phases: 1, host: '10.1.1.2', password: 'secret', via: '' }), e.appel('POST /meters').corps);
  e.cliquer('texte:Ajouter le compteur'); await attendre(30);
  check('ajout : fenêtre vierge, sans le mot de passe précédent', champ(e, 'Mot de passe').value === '' && champ(e, 'Adresse IP').value === '');
  e.remplir(champ(e, 'Le compteur est'), 'internet'); await attendre(20);
  check('ajout par Internet : ni adresse ni mot de passe demandés', !champ(e, 'Adresse IP') && e.texte('#modal').includes("l'outil de raccordement"));
  e.soumettre(); await e.jusqua(() => e.appel('POST /meters')?.corps.internet);
  check('ajout par Internet : corps envoyé', JSON.stringify(e.appel('POST /meters').corps) === JSON.stringify({ name: 'Compteur principal', site: 'principal', phases: 3, internet: true }), e.appel('POST /meters').corps);
  e.fermer();
  for (const role of ['manager', 'operator']) { e = await ouvrir({ page: 'energy-meter', role, api: { 'GET /meters': [] } }); check(`sans compteur, ${role} : pas d'ajout proposé`, !e.$$('button').some((b) => b.textContent.includes('Ajouter')) && e.texte('.main-meter').includes('Aucun compteur')); e.fermer(); }

  // Monophasé, valeurs absentes, hors ligne, supervision
  e = await ouvrir({ page: 'energy-meter', role: 'operator', api: { 'GET /meters': compteurs({ ...EN_LIGNE, phaseCount: 1, modelLabel: 'PM Mini Gen3', powerKw: 1.2, avgKw: 1.2, phases: [{ v: 229.1, a: 5.4, kw: 1.2, kva: null, pf: null, hz: 50 }], trackedKwh: null, month: { ...mois, cost: null, exceed: null, maxKw: null, maxTs: null }, extra: { hz: 50, totalKva: null, totalA: 5.4, neutralA: null, inKwh: null, outKwh: null, imbalancePct: null, pfMin: null, vMin: 229.1, pfLow: null, imbalanceHigh: null } }) } });
  check('monophasé : une seule phase, ni déséquilibre ni neutre', e.$$('.phase-card').length === 1 && e.texte('.phase-card').includes('Phase L') && !e.texte().includes('Déséquilibre') && !e.texte().includes('neutre '), e.texte('.phase-card'));
  check('valeurs absentes : « – », jamais zéro', e.texte('.phase-card').includes('Apparente–') && lire(panneau(e, 'Qualité des mesures')).includes('Facteur de puissance–') && lire(panneau(e, 'Mois en cours')).includes('Montant estimé–Abonnement à renseigner') && lire(panneau(e, 'Mois en cours')).includes('Dépassements–'), lire(panneau(e, 'Mois en cours')));
  check('sans souscription : dit, sans jauge ni bouton pour l\'opérateur', lire(panneau(e, 'Puissance souscrite')).includes('non renseignée') && !panneau(e, 'Puissance souscrite').querySelector('.phase-gauge, button'));
  check('opérateur : ni réglage ni abonnement', !e.$$('.main button').some((b) => /Configurer|Abonnement|abonnement|Rapports/.test(b.textContent)));
  e.fermer();
  e = await ouvrir({ page: 'energy-meter', api: { 'GET /meters': compteurs({ online: false, state: 'offline', lastError: 'Pas de réponse', powerKw: null, avgKw: null, pct: null, phases: [], extra: null }, { subscribedKw: 40 }) } });
  check('hors ligne : dit, avec la raison ; pas de verdict', e.texte('.main-meter').includes('Hors ligne') && e.texte('.main-meter').includes('Pas de réponse') && lire(panneau(e, 'Puissance souscrite')).includes('– kW') && !panneau(e, 'Puissance souscrite').querySelector('.pill'));
  check('hors ligne : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'energy-meter' });
  check('supervision : lecture, sans montant ni bouton de réglage', titres(e).includes('Puissance souscrite') && !titres(e).includes('Mois en cours') && !e.$$('.main button').some((b) => /Configurer|bonnement|Ajouter/.test(b.textContent)) && !/Shelly|127\.0/.test(e.texte()), titres(e));
  check('supervision : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
});

fin();
