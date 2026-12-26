// Pages Énergie : vue d'ensemble, compteur principal, consommations, qualité électrique, délestage. Chaque action (requête et corps),
// chaque refus affiché, chaque droit. Lancer après : node tests/outils/construire.mjs client supervision
import { attendre, check, compte, fin, ouvrir, releve } from './outils/ecran.mjs';

const seulement = process.argv[2]; // node tests/energie.mjs compteur : une partie
const partie = async (nom, faire) => { if (!seulement || seulement === nom) await faire(); };
const compteurs = (plus = {}, contrat = {}) => { const m = releve('/meters')[0]; return [{ ...m, brand: 'Shelly', modelLabel: 'Pro 3EM', protocol: 'HTTP', phaseCount: 3, ...plus, contract: { ...m.contract, ...contrat } }]; };
const EN_LIGNE = { online: true, state: 'ok', lastSeen: Date.now() };
const panneau = (e, titre) => e.$$('.panel').find((x) => x.querySelector('h2')?.textContent.trim() === titre);
// \s prend aussi les espaces fines des nombres : « 12 400 » se compare avec une espace simple
const lire = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const champ = (e, libelle) => { const l = e.$$('#modal label').find((x) => x.textContent.trim().startsWith(libelle)); return l && e.doc.getElementById(l.getAttribute('for')); };
const type = (e, n) => { const r = e.$(`#modal input[name=phases][value="${n}"]`); r.checked = true; r.dispatchEvent(new e.win.Event('change', { bubbles: true })); };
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
  check('mois : montant avec prime fixe, pointe, maximum, dépassements', mo.includes('≈ 86 248 FCFA'), mo);
  check('mois : prime fixe, dépassements et couverture', mo.includes('dont prime fixe 48 000 FCFA') && mo.includes('Dépassements2') && mo.includes('92 % du temps écoulé') && mo.includes('fait foi'), mo);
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
  check('configurer : champs de la maquette, modèle et protocole lus, sans marque', e.$$('#modal .field label').slice(0, 5).map((l) => l.textContent).join('|') === 'Nom|Modèle / référence|Protocole|Le compteur est|Adresse IP' && e.texte('#modal legend') === 'Type de compteur' && e.$('#modal input[name=phases]:checked').value === '3' && champ(e, 'Modèle / référence').readOnly && !/Shelly|Fabricant/.test(e.$('#modal').textContent) && champ(e, 'Modèle').value === 'Pro 3EM', e.$$('#modal .field label').map((l) => l.textContent));
  e.remplir(champ(e, 'Nom'), '  TGBT  '); e.soumettre(); await e.jusqua(() => e.appel('POST /meters/:id/settings') && !e.$('#modal').hasAttribute('open'));
  check('configurer : nom sans espaces, adresse, type inchangé non envoyé', JSON.stringify(e.appel('POST /meters/:id/settings').corps) === JSON.stringify({ name: 'TGBT', host: '127.0.0.1:8085', password: '', via: '' }), e.appel('POST /meters/:id/settings').corps);
  check('configurer : message', e.texte('#toast') === 'Compteur principal enregistré');
  e.cliquer('texte:Configurer'); await attendre(30);
  type(e, 1); await attendre(10); check('configurer : effet du changement de type dit', e.texte('#modal').includes('Le détail par phase repart')); e.remplir(champ(e, 'Adresse IP'), '10.9.9.9'); e.soumettre(); await e.jusqua(() => e.texte('#modal').includes('Connexion impossible'));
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
  check('nouvelle adresse : code remis à la fenêtre de raccordement', e.texte('#modal h2').includes('Code de raccordement') && e.$$('#modal textarea').map((x) => x.value).join('|') === 'YAXM1-essai|wss://essai/m/x' && !e.erreurs.length, [e.texte('#modal').slice(0, 200), e.erreurs]);
  e.fermer();

  // Courbes selon le type : total et trois phases, ou phase unique ; tranches d'avant le détail par phase laissées vides
  const T = Math.floor(Date.now() / 600000) * 600000, tranches = (f) => ({ hours: 24, from: T - 86400000, to: T, peakStart: '19:00', peakEnd: '23:00', subscribedKw: null, alertPct: 90,
    points: Array.from({ length: 12 }, (_, i) => ({ ts: T - (12 - i) * 600000, avgKw: 6, maxKw: 7, phases: i < 4 ? null : f })) });
  const mesures = (x) => x.$$('.courbes-mesure .segment').map((b) => b.textContent).join('|'), bloc = (x) => lire(x.$('.courbes-compteur'));
  const trois = [{ kw: 1, v: 229, a: 4.4 }, { kw: 2, v: 231, a: 8.7 }, { kw: 3, v: 233, a: 13 }];
  e = await ouvrir({ page: 'energy-meter', api: { 'GET /meters': complet, 'GET /meters/:id/curve': tranches(trois) } }); await e.jusqua(() => e.$('.courbes-compteur svg'));
  check('triphasé : quatre mesures, total d\'abord', mesures(e) === 'Puissance|Puissance par phase|Tension|Courant' && bloc(e).includes('MoyenneMaximum'), mesures(e));
  e.cliquer('texte:Puissance par phase'); await attendre(20);
  check('triphasé : L1, L2, L3 et leurs chiffres', bloc(e).includes('L1L2L3') && bloc(e).includes('L22,00 kW2,00 kW2,00 kW') && bloc(e).includes('Triphasé, une courbe par phase'), bloc(e));
  check('triphasé : début du détail dit, rien d\'inventé avant', bloc(e).includes('Détail par phase enregistré depuis le'), bloc(e));
  e.cliquer('texte:Tension'); await attendre(20); check('triphasé : tension de chaque phase', bloc(e).startsWith('Tension dans le temps') && bloc(e).includes('L3233,0 V233,0 V233,0 V'), bloc(e));
  e.cliquer('texte:Profil par heure'); await e.jusqua(() => bloc(e).includes('30 derniers jours')); check('profil : total seulement', mesures(e) === '', mesures(e));
  check('courbes : aucune erreur', !e.erreurs.length, e.erreurs); e.fermer();
  e = await ouvrir({ page: 'energy-meter', api: { 'GET /meters': compteurs({ ...EN_LIGNE, phaseCount: 1 }), 'GET /meters/:id/curve': tranches([{ kw: 6, v: 228, a: 26.3 }]) } }); await e.jusqua(() => e.$('.courbes-compteur svg'));
  check('monophasé : ni puissance par phase, ni L1 à L3', mesures(e) === 'Puissance|Tension|Courant', mesures(e));
  e.cliquer('texte:Courant'); await attendre(20); check('monophasé : une seule courbe', bloc(e).includes('Monophasé, phase unique') && bloc(e).includes('Phase L26,3 A') && !bloc(e).includes('L1L2'), bloc(e)); e.fermer();
  e = await ouvrir({ page: 'energy-meter', api: { 'GET /meters': complet, 'GET /meters/:id/curve': tranches([trois[0]]) } }); await e.jusqua(() => e.$('.courbes-compteur svg'));
  e.cliquer('texte:Tension'); await attendre(20); check('détail d\'un autre type : écarté et dit', bloc(e).includes('Pas encore de détail par phase') && !e.$('.courbes-compteur svg'), bloc(e)); e.fermer();

  // Sans compteur : dit, ajout réservé à l'administrateur
  const ajout = { 'GET /meters': [], 'POST /meters': ({ corps }) => (corps.internet ? lien : corps.host === '10.1.1.1' ? { statut: 422, corps: { error: 'Ce module ne mesure pas en triphasé' } } : { ...compteurs()[0], name: corps.name }) };
  e = await ouvrir({ page: 'energy-meter', api: ajout });
  check('sans compteur : dit, chiffres des équipements suivis, pas de bloc vide', e.texte('.main-meter').includes('Aucun compteur sur ce site') && e.texte('.main-meter').includes('équipements suivis') && titres(e) === 'Compteur principal | Consommation électrique', titres(e));
  e.cliquer('texte:Ajouter le compteur'); await attendre(30);
  check('ajout : monophasé ou triphasé proposés, rien de coché d\'avance', e.$$('#modal input[name=phases]').length === 2 && !e.$('#modal input[name=phases]:checked') && e.texte('#modal fieldset').includes('Monophasé (L + N)') && e.texte('#modal fieldset').includes('Triphasé (L1, L2, L3)'));
  e.remplir(champ(e, 'Nom'), 'Arrivée EDF'); e.remplir(champ(e, 'Adresse IP'), '10.1.1.2'); e.soumettre(); await attendre(20);
  check('ajout : type exigé avant l\'envoi', !e.appel('POST /meters') && e.texte('#modal').includes('Choisissez le type de compteur'));
  e.remplir(champ(e, 'Adresse IP'), ''); type(e, 1); e.soumettre(); await attendre(20);
  check('ajout : adresse exigée avant l\'envoi', !e.appel('POST /meters') && e.texte('#modal').includes("Saisissez l'adresse IP"));
  e.remplir(champ(e, 'Adresse IP'), '10.1.1.1'); e.soumettre(); await e.jusqua(() => e.texte('#modal').includes('triphasé'));
  check('ajout refusé : message du serveur', e.texte('#modal').includes('Ce module ne mesure pas en triphasé'));
  e.remplir(champ(e, 'Adresse IP'), '10.1.1.2'); e.remplir(champ(e, 'Mot de passe'), 'secret'); e.soumettre(); await e.jusqua(() => !e.$('#modal').hasAttribute('open'));
  check('ajout : corps envoyé', JSON.stringify(e.appel('POST /meters').corps) === JSON.stringify({ name: 'Arrivée EDF', site: 'principal', phases: 1, host: '10.1.1.2', password: 'secret', via: '' }), e.appel('POST /meters').corps);
  e.cliquer('texte:Ajouter le compteur'); await attendre(30);
  check('ajout : fenêtre vierge, sans le mot de passe précédent', champ(e, 'Mot de passe').value === '' && champ(e, 'Adresse IP').value === '');
  e.remplir(champ(e, 'Le compteur est'), 'internet'); await attendre(20);
  check('ajout par Internet : ni adresse ni mot de passe demandés', !champ(e, 'Adresse IP') && e.texte('#modal').includes("l'outil de raccordement"));
  type(e, 3); e.soumettre(); await e.jusqua(() => e.appel('POST /meters')?.corps.internet);
  check('ajout par Internet : corps envoyé', JSON.stringify(e.appel('POST /meters').corps) === JSON.stringify({ name: 'Compteur principal', site: 'principal', phases: 3, internet: true }), e.appel('POST /meters').corps);
  e.fermer();
  // Compteur Wi-Fi à clé locale : écoute du réseau, choix, contrôle avant l'envoi, corps envoyé
  const entendus = { items: [{ address: '10.1.1.7', deviceId: 'bfsimulateur0000000001', version: '3.3', supported: true, known: null }, { address: '10.1.1.8', deviceId: 'bfsimulateur0000000002', version: '3.1', supported: false, known: null }, { address: '10.1.1.9', deviceId: 'bfsimulateur0000000003', version: '3.3', supported: true, known: { name: 'Panneaux' } }], seconds: 15 };
  e = await ouvrir({ page: 'energy-meter', api: { ...ajout, 'POST /meters/discover': entendus } }); await e.jusqua(() => e.trouver('texte:Ajouter le compteur'));
  e.cliquer('texte:Ajouter le compteur'); await attendre(30);
  check('ajout : module par son adresse d\'office, sans recherche', champ(e, 'Type de connexion').value === 'false' && !e.$('#modal .recherche') && !champ(e, 'Clé locale') && !e.appel('POST /meters/discover'));
  e.remplir(champ(e, 'Type de connexion'), 'true'); await attendre(30);
  check('clé locale : identifiant et clé demandés, clé masquée, rien cherché sans clic', champ(e, 'Identifiant') && champ(e, 'Clé locale').type === 'password' && !champ(e, 'Mot de passe') && !e.appel('POST /meters/discover'), e.texte('#modal'));
  e.cliquer('texte:Rechercher'); await e.jusqua(() => e.$$('#modal .recherche .site-row').length === 3);
  const lignes = e.$$('#modal .recherche .site-row').map((x) => [lire(x), x.querySelectorAll('button').length]);
  check('clé locale : appareils entendus, seul le bon se choisit', lignes[0][1] === 1 && lignes[1][1] === 0 && lignes[1][0].includes('non prise en charge') && lignes[2][1] === 0 && lignes[2][0].includes('Déjà ajouté : Panneaux'), lignes);
  e.cliquer('texte:Choisir'); await attendre(20);
  check('clé locale : adresse et identifiant remplis', champ(e, 'Adresse IP').value === '10.1.1.7' && champ(e, 'Identifiant').value === 'bfsimulateur0000000001' && e.texte('#modal .recherche .choisie').includes('Choisi'));
  type(e, 1); e.remplir(champ(e, 'Clé locale'), 'trop court'); e.soumettre(); await attendre(20);
  check('clé locale : 16 signes exigés avant l\'envoi', !e.appel('POST /meters') && e.texte('#modal').includes('exactement 16 signes'));
  e.remplir(champ(e, 'Clé locale'), '0123456789abcdef'); e.soumettre(); await e.jusqua(() => e.appel('POST /meters'));
  check('clé locale : corps envoyé', JSON.stringify(e.appel('POST /meters').corps) === JSON.stringify({ name: 'Compteur principal', site: 'principal', phases: 1, host: '10.1.1.7', password: '0123456789abcdef', via: '', deviceId: 'bfsimulateur0000000001', protocol: 'cle-locale', version: '3.3' }), e.appel('POST /meters').corps);
  check('clé locale : aucune marque à l\'écran, aucune clé gardée', !/tuya|smart life/i.test(e.texte()) && !JSON.stringify({ ...e.win.localStorage }).includes('0123456789abcdef') && !e.erreurs.length, e.erreurs); e.fermer();
  e = await ouvrir({ page: 'energy-meter', api: { 'GET /meters': compteurs({ ...EN_LIGNE, phaseCount: 1, modelLabel: null, protocol: 'Clé locale, version 3.3', localKey: true, deviceId: 'bfsimulateur0000000001', host: '10.1.1.7', via: null, internet: false }), 'POST /meters/:id/settings': { ok: true } } });
  e.cliquer('texte:Configurer'); await attendre(30);
  check('clé locale, réglage : type non modifiable, clé jamais montrée', !champ(e, 'Type de connexion') && champ(e, 'Clé locale').value === '' && champ(e, 'Identifiant').value === 'bfsimulateur0000000001');
  e.soumettre(); await e.jusqua(() => e.appel('POST /meters/:id/settings'));
  check('clé locale, réglage : clé vide envoyée vide', JSON.stringify(e.appel('POST /meters/:id/settings').corps) === JSON.stringify({ name: compteurs()[0].name, host: '10.1.1.7', password: '', via: '', deviceId: 'bfsimulateur0000000001' }), e.appel('POST /meters/:id/settings').corps); e.fermer();
  // Compteur lu par le service en ligne de son fabricant : ni adresse ni boîtier, accès jamais montrés, heure de la mesure toujours dite
  const SECRET = 'accesssecretsimule0123456789abcd', APPAREIL = 'bfsimulateur0000000009';
  const refusFabricant = { statut: 502, corps: { error: "Access Secret refusé : il est faux, ou d'un autre projet (code 1004)" } };
  e = await ouvrir({ page: 'energy-meter', api: { ...ajout, 'POST /meters': ({ corps }) => (corps.password === SECRET ? { ...compteurs()[0], name: corps.name } : refusFabricant) } }); await e.jusqua(() => e.trouver('texte:Ajouter le compteur'));
  e.cliquer('texte:Ajouter le compteur'); await attendre(30); e.remplir(champ(e, 'Le compteur est'), 'fabricant'); await attendre(20);
  check('service en ligne : quatre champs, ni adresse ni type de connexion, secret masqué', ['Centre de données', 'Access ID', 'Access Secret', 'Device ID'].every((l) => champ(e, l)) && !champ(e, 'Adresse IP') && !champ(e, 'Type de connexion') && champ(e, 'Access Secret').type === 'password', e.texte('#modal'));
  check('service en ligne : retard, délestage et usage non commercial dits avant l\'ajout', /5 à 40 minutes de retard/.test(e.texte('#modal')) && /délestage n'est pas possible/.test(e.texte('#modal')) && /non commercial/.test(e.texte('#modal')) && !/tuya|smart life/i.test(e.texte()));
  type(e, 1);
  for (const [l, v, attendu] of [['Centre de données', '', 'Choisissez le centre'], ['Access ID', 'us-ouest', "Saisissez l'Access ID"], ['Access Secret', 'accessidsimule01', "Saisissez l'Access Secret"], ['Device ID', 'unautresecret0123456789', 'Saisissez le Device ID']]) {
    const avantLui = { 'Access ID': 'Centre de données', 'Access Secret': 'Access ID', 'Device ID': 'Access Secret' }[l];
    if (avantLui) e.remplir(champ(e, avantLui), v);
    e.soumettre(); await attendre(20);
    check(`service en ligne : « ${l} » exigé avant l'envoi`, !e.appel('POST /meters') && e.texte('#modal').includes(attendu), e.texte('#modal').slice(-300));
  }
  e.remplir(champ(e, 'Device ID'), ` ${APPAREIL} `); e.soumettre(); await e.jusqua(() => e.texte('#modal').includes('refusé'));
  check('service en ligne : refus du serveur affiché, saisie gardée', e.texte('#modal').includes('Access Secret refusé') && e.$('#modal').hasAttribute('open') && champ(e, 'Access ID').value === 'accessidsimule01');
  e.remplir(champ(e, 'Access Secret'), SECRET); e.soumettre(); await e.jusqua(() => !e.$('#modal').hasAttribute('open'));
  check('service en ligne : corps envoyé', JSON.stringify(e.appel('POST /meters').corps) === JSON.stringify({ name: 'Compteur principal', site: 'principal', phases: 1, protocol: 'service-en-ligne', centre: 'us-ouest', accessId: 'accessidsimule01', password: SECRET, deviceId: APPAREIL }), e.appel('POST /meters').corps);
  e.cliquer('texte:Ajouter le compteur'); await attendre(30); e.remplir(champ(e, 'Le compteur est'), 'fabricant'); await attendre(20);
  check('service en ligne : fenêtre vierge ensuite, aucun accès gardé sur le poste', champ(e, 'Access Secret').value === '' && champ(e, 'Access ID').value === '' && !JSON.stringify({ ...e.win.localStorage }).includes(SECRET) && !e.erreurs.length, e.erreurs); e.fermer();

  const a1228 = new Date().setHours(0, 28, 0, 0), a1200 = new Date().setHours(0, 5, 0, 0); // toujours aujourd'hui, quelle que soit l'heure de l'essai
  const differe = compteurs({ online: true, state: 'ok', lastSeen: a1228, countedTo: a1200, delayed: true, phaseCount: 1, modelLabel: null, protocol: 'Service en ligne du fabricant', onlineService: true, localKey: false, centre: 'us-ouest', centreLabel: "Amérique de l'Ouest (Western America)", deviceId: APPAREIL, host: null, via: null, internet: false,
    powerKw: 0.16, avgKw: 0.16, phases: [{ v: 231.4, a: 0.76, kw: 0.16, kva: 0.18, pf: 0.92, hz: null }], extra: { hz: null, totalKva: 0.18, totalA: 0.76, neutralA: null, inKwh: null, outKwh: null, imbalancePct: null, pfMin: 0.92, vMin: 231.4, pfLow: null, imbalanceHigh: null, calculated: ['kva', 'pf'] } });
  e = await ouvrir({ page: 'energy-meter', api: { 'GET /meters': differe, 'POST /meters/:id/settings': { ok: true } } });
  check('mesure différée : heure de la mesure et de l\'énergie, retard dit', e.texte('.main-meter').includes('Dernière mesure : 00:28.') && e.texte('.main-meter').includes("Dernier relevé d'énergie : 00:05.") && e.texte('.main-meter').includes('5 à 40 minutes de retard'), e.texte('.main-meter'));
  check('mesure différée : jamais présentée comme une moyenne d\'une minute', lire(panneau(e, 'Puissance souscrite')).includes('Dernière mesure reçue : 00:28') && !e.texte().includes('dernière minute') && !e.texte().includes('Énergie comptée par le module'), lire(panneau(e, 'Puissance souscrite')));
  check('mesure différée : énergie du compteur, pas « calculée », aucune marque', e.texte('.meter-totals').includes('Énergie du jour') && !e.texte('.meter-totals').includes('Énergie du jour (calculée)') && !/tuya|smart life/i.test(e.texte()));
  e.cliquer('texte:Configurer'); await attendre(30);
  check('service en ligne, réglage : accès vides et facultatifs, connexion non modifiable', !champ(e, 'Le compteur est') && !champ(e, 'Adresse IP') && champ(e, 'Centre de données').value === 'us-ouest' && champ(e, 'Device ID').value === APPAREIL && champ(e, 'Access ID').value === '' && champ(e, 'Access Secret').value === '' && e.texte('#modal').includes('Laissez vide pour le garder'), e.texte('#modal'));
  e.soumettre(); await e.jusqua(() => e.appel('POST /meters/:id/settings'));
  check('service en ligne, réglage : corps envoyé', JSON.stringify(e.appel('POST /meters/:id/settings').corps) === JSON.stringify({ name: compteurs()[0].name, centre: 'us-ouest', accessId: '', password: '', deviceId: APPAREIL }) && !e.erreurs.length, [e.appel('POST /meters/:id/settings').corps, e.erreurs]); e.fermer();
  e = await ouvrir({ page: 'energy-overview', role: 'operator', api: { 'GET /meters': differe } });
  check('vue d\'ensemble : heure de la mesure à côté de la puissance', lire(e.$('.kpis')).includes('dernière mesure : 00:28') && e.texte('.meter-overview').includes('dernière mesure : 00:28'), lire(e.$('.kpis'))); e.fermer();
  e = await ouvrir({ page: 'dashboard', role: 'operator', api: { 'GET /meters': differe } });
  check('tableau de bord : heure de la mesure à côté de la puissance', lire(e.$('.kpis')).includes('compteur général, dernière mesure : 00:28'), lire(e.$('.kpis'))); e.fermer();
  for (const role of ['manager', 'operator']) { e = await ouvrir({ page: 'energy-meter', role, api: { 'GET /meters': [] } }); check(`sans compteur, ${role} : pas d'ajout proposé`, !e.$$('button').some((b) => b.textContent.includes('Ajouter')) && e.texte('.main-meter').includes('Aucun compteur')); e.fermer(); }

  // Monophasé, valeurs absentes, hors ligne, supervision
  e = await ouvrir({ page: 'energy-meter', role: 'operator', api: { 'GET /meters': compteurs({ ...EN_LIGNE, phaseCount: 1, modelLabel: 'PM Mini Gen3', powerKw: 1.2, avgKw: 1.2, phases: [{ v: 229.1, a: 5.4, kw: 1.2, kva: null, pf: null, hz: 50 }], trackedKwh: null, month: { ...mois, cost: null, exceed: null, maxKw: null, maxTs: null }, extra: { hz: 50, totalKva: null, totalA: 5.4, neutralA: null, inKwh: null, outKwh: null, imbalancePct: null, pfMin: null, vMin: 229.1, pfLow: null, imbalanceHigh: null } }) } });
  check('monophasé : une seule phase, ni déséquilibre ni neutre', e.$$('.phase-card').length === 1 && e.texte('.phase-card').includes('Phase L') && !e.texte().includes('Déséquilibre') && !e.texte().includes('neutre '), e.texte('.phase-card'));
  check('valeurs absentes : « – », jamais zéro', e.texte('.phase-card').includes('Apparente–') && lire(panneau(e, 'Qualité des mesures')).includes('Facteur de puissance–') && lire(panneau(e, 'Mois en cours')).includes('Montant estimé–Abonnement à renseigner') && lire(panneau(e, 'Mois en cours')).includes('Dépassements–'), lire(panneau(e, 'Mois en cours')));
  check('sans souscription : dit, sans jauge ni bouton pour l\'opérateur', lire(panneau(e, 'Puissance souscrite')).includes('non renseignée') && !panneau(e, 'Puissance souscrite').querySelector('.phase-gauge, button'));
  check('rien de calculé : pas de mention', !/calculé/.test(e.texte('.main-meter') + lire(panneau(e, 'Qualité des mesures'))) && e.texte().includes('Énergie comptée par le module'));
  check('opérateur : ni réglage ni abonnement', !e.$$('.main button').some((b) => /Configurer|Abonnement|abonnement|Rapports/.test(b.textContent)));
  e.fermer();
  e = await ouvrir({ page: 'energy-meter', role: 'operator', api: { 'GET /meters': compteurs({ ...EN_LIGNE, phaseCount: 1, powerKw: 0.32, avgKw: 0.32, phases: [{ v: 230, a: 1.5, kw: 0.32, kva: 0.35, pf: 0.93, hz: null }], extra: { hz: null, totalKva: 0.35, totalA: 1.5, neutralA: null, inKwh: 0.1, outKwh: null, imbalancePct: null, pfMin: 0.93, vMin: 230, pfLow: null, imbalanceHigh: null, calculated: ['kva', 'pf', 'kwh'] } }) } });
  check('valeurs calculées : dites telles, puissance à 10 W près', e.texte('.phase-card').includes('Apparente (calculée)350 VA') && e.texte('.phase-card').includes('Facteur de puissance (calculé)0,93') && e.texte('.meter-summary').includes('320 W') && e.texte('.meter-totals').includes('Fréquence–') && lire(panneau(e, 'Qualité des mesures')).includes('Facteur de puissance (calculé)0,93'), e.texte('.main-meter'));
  check('énergie calculée : dite telle, sans total du module', e.texte('.meter-totals').includes('Énergie du jour (calculée)') && !e.texte().includes('Énergie comptée par le module'), e.texte('.meter-totals'));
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

await partie('vue', async () => {
  const kpis = (e) => e.$$('.kpi').map(lire);
  const M = compteurs({ ...EN_LIGNE, powerKw: 12.4, today: { ...releve('/meters')[0].today, kwh: 42.518 } });
  let e = await ouvrir({ page: 'energy', api: { 'GET /meters': M } });
  await e.jusqua(() => kpis(e)[3]?.includes('FCFA'));
  check('vue : quatre chiffres de la maquette', kpis(e).length === 4 && kpis(e)[0] === 'Puissance totale12 400 WCompteur principal · Triphasé' && kpis(e)[1] === 'Énergie aujourd’hui42,52 kWhCompteur principal', kpis(e));
  check('vue : pas de production inventée, coût de la passerelle', kpis(e)[2] === 'Production solaire–Aucun compteur de production' && kpis(e)[3].startsWith('Coût estimé1 850 FCFA'), kpis(e));
  check('vue : blocs dans l\'ordre de la maquette', titres(e) === 'Compteur principal | Consommation électrique | Accès rapides | Scènes rapides' && e.texte('.meter-overview').includes('Détails du compteur'), titres(e));
  check('vue : quatre accès rapides', e.$$('.quick-link').map(lire).join('|') === 'Senelec et Woyofal|Consommations|Qualité électrique|Économies d’énergie', e.$$('.quick-link').map(lire));
  check('vue : rien de prépayé hors Woyofal', !e.texte().includes('prépayé'));
  e.cliquer('texte:Consommations'); await attendre(20);
  check('accès rapide : ouvre la page', e.win.location.hash === '#energy-consumption');
  check('vue : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
  e = await ouvrir({ page: 'energy', role: 'operator', api: { 'GET /meters': [], 'GET /energy/chart': { ...{ period: 'day', source: 'devices', name: 'Équipements suivis', from: 0, to: 0, bars: [], kwh: 0, coverage: 0, since: null, previous: null, cmpPct: null }, cost: null, currency: 'FCFA' }, 'GET /solar': { configured: true, name: 'Production solaire', online: true, state: 'ok', powerKw: 0.84, todayKwh: 3.21, monthKwh: 61.4 } } });
  await e.jusqua(() => kpis(e)[2]?.includes('3,21'));
  check('opérateur, sans compteur : équipements suivis, tarif absent dit, solaire lu', kpis(e)[0].includes('Équipements suivis') && kpis(e)[3] === 'Coût estimé–Tarif du site non renseigné' && kpis(e)[2].startsWith('Production solaire3,21 kWh'), kpis(e));
  check('opérateur : deux accès, ni scènes ni ajout', e.$$('.quick-link').length === 2 && !e.$('.scene') && !e.texte().includes('Ajouter'), e.$$('.quick-link').map(lire));
  e.fermer();
  const resume = (o) => ({ active: true, site: 'principal', category: { code: 'DPP', name: 'Domestique petite puissance', limits: [150, 250] }, currency: 'FCFA', low: false, credit: { kwh: 31.3, days: 7.6, readAt: Date.now() - 86400000, readKwh: 40 }, reading: { kwh: 40, at: Date.now() - 86400000 },
    month: { ym: new Date().toISOString().slice(0, 7), cumKwh: 120.5, tranche: 1, spent: 10000, nextPerKwh: 84.05, roomKwh: 29.5, first: true, redevance: 429 }, next: { by: Date.now() + 5 * 86400000, inDays: 5, urgent: false }, tips: ['Il reste 29,5 kWh à acheter avant la tranche 2.'],
    forecast: { daysLeft: 12.4, dailyKwh: 4.1, useKwh: 50.8, source: 'equipements', balanceKwh: 31.3, needKwh: 58, amount: 6200, marginDays: 2, cumAfter: 178.5, tranche: 2 }, ...o });
  e = await ouvrir({ page: 'energy', api: { 'GET /recharges/summary': resume() } });
  await e.jusqua(() => panneau(e, 'Compteur prépayé'));
  let t = lire(panneau(e, 'Compteur prépayé')), a = lire(panneau(e, 'Achats du mois'));
  check('prépayé : crédit, date, tranche, conseil', t.includes('31,3 kWh') && t.includes('environ 7,6 jours de crédit') && t.includes('dans environ 5 jours') && t.includes('tranche 1 sur 3') && t.includes('Il reste 29,5 kWh'), t);
  check('prépayé : achats, prix, redevance, prévision', a.includes('seuils 150 et 250 kWh') && a.includes('84,05 FCFA') && a.includes('429 FCFA au prochain achat') && a.includes('58,0 kWh, environ') && a.includes('sous-estime le compteur') && a.includes('tranche 2 sur 3'), a);
  e.cliquer('texte:Noter une recharge'); await attendre(20);
  check('prépayé : recharge notée dans Senelec et Woyofal', e.win.location.hash === '#energy-tariffs');
  e.fermer();
  e = await ouvrir({ page: 'energy', role: 'operator', api: { 'GET /recharges/summary': resume({ credit: null, reading: null, next: { by: Date.now(), inDays: 0, urgent: true }, forecast: null, tips: [] }) } });
  await e.jusqua(() => panneau(e, 'Compteur prépayé')); t = lire(panneau(e, 'Compteur prépayé')); a = lire(panneau(e, 'Achats du mois'));
  check('prépayé sans lecture ni mesure : dit, rien d\'estimé', t.includes('Crédit restant–Aucune lecture notée') && t.includes('code 801') && t.includes('Maintenant') && a.includes('Prévision impossible') && !t.includes('Noter'), t);
  e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'energy' });
  check('supervision : « Énergie », lecture seule, compteur puis consommation', e.texte('.head') === 'ÉnergieLecture seule' && titres(e) === 'Compteur principal | Consommation électrique' && !e.$('.kpi') && !e.appels.some((x) => x.chemin === '/solar'), titres(e));
  check('supervision : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
});

await partie('consommations', async () => {
  const minuit = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.getTime(); };
  const appareil = (id, name, building, room, plus = {}) => ({ id, name, type: 'other', building, room, removed: false, site: 'principal', tariff: 100, cmp: { wh: 6000, prevWh: 5000, ok: true }, ...plus });
  const DEV = [appareil('a', 'Climatiseur accueil', 'Bâtiment A', 'Accueil'), appareil('b', 'Éclairage atelier', 'Bâtiment B', 'Atelier', { cmp: { wh: 3000, prevWh: 4000, ok: true } }), appareil('c', 'Ancienne pompe', '', '', { removed: true, cmp: { wh: 0, prevWh: 0, ok: false } })];
  const histoire = ({ params }) => { const p = params.get('period'), n = p === '7d' ? 7 : p === '12m' ? 3 : 4;
    return { period: p, currency: 'FCFA', since: '2026-01-01', days: n - 1, devices: DEV, buckets: Array.from({ length: n }, (_, i) => ({ key: `k${i}`, ts: p === '1d' ? minuit(0) + i * 3600000 : p === '12m' ? new Date(2026, i, 1).getTime() : minuit(n - 1 - i), d: i ? { a: [2000, 500], b: [1000, 0], c: [0, 0] } : {} })), previous: Array.from({ length: n - 1 }, () => ({ a: 1500, b: 1500 })) }; };
  const DEVS = releve('/devices');
  const equip = (w) => DEVS.map((d, i) => ({ ...d, online: w[i] != null, status: { ...d.status, apower: w[i] ?? 0 } }));
  const api = { 'GET /energy/history': histoire, 'GET /meters': compteurs({ ...EN_LIGNE, powerKw: 5 }), 'GET /devices': equip([1200, 800, 0, null]) };
  let e = await ouvrir({ page: 'energy-consumption', api });
  await e.jusqua(() => panneau(e, "Répartition de l'énergie"));
  check('consommations : graphique et répartition de la maquette d\'abord', titres(e) === "Consommation électrique | Répartition de la puissance | Énergie des équipements suivis | Répartition de l'énergie | Cumul de la période | Puissance dans le temps", titres(e));
  const rp = () => lire(panneau(e, 'Répartition de la puissance'));
  check('répartition : le compteur reste la référence, autres usages en gris', rp().includes('aucun double comptage') && rp().includes('Autres usages3 000 W') && rp().includes('Usages suivis2 000 WTotal de référence5 000 W') && rp().includes('1 équipement hors ligne, non compté'), rp());
  check('répartition : plus forte puissance d\'abord, part du total', e.$$('.usage-row b').slice(0, 2).map((b) => b.textContent).join('|') === `${DEVS[0].name}|${DEVS[1].name}` && e.$('.usage-row .phase-gauge div').style.width === '24%', e.$('.usage-row .phase-gauge div').style.width);
  const hi = () => lire(panneau(e, 'Énergie des équipements suivis'));
  check('historique : 30 jours, énergie, coût, hors horaires, écart', e.appels.some((a) => a.chemin === '/energy/history' && a.recherche.includes('period=30d')) && hi().includes('Énergie9,00 kWh≈ 900 FCFA') && hi().includes('Dont hors horaires1,50 kWh≈ 150 FCFA') && hi().includes('Écart0 %3 jours complets face aux 3 précédents'), hi());
  check('historique : part hors horaires dessinée, jour sans mesure vide, début dit', panneau(e, 'Énergie des équipements suivis').querySelectorAll('.bar').length === 3 && panneau(e, 'Énergie des équipements suivis').querySelectorAll('.bar-hors').length === 3 && hi().includes('Mesures à partir du'), hi());
  check('historique : valeurs en tableau, lisibles au clavier', panneau(e, 'Énergie des équipements suivis').querySelectorAll('details tbody tr').length === 3 && hi().includes('3,00 kWh0,50 kWh300 FCFA'));
  const re = () => panneau(e, "Répartition de l'énergie");
  check('répartition de l\'énergie : équipements, part, coût', lire(re()).includes('Climatiseur accueilAccueil, Bâtiment A6,00 kWh67 %600 FCFA1,50 kWh') && !lire(re()).includes('Ancienne pompe'), lire(re()));
  e.cliquer([...re().querySelectorAll('button')].find((b) => b.textContent === 'Bâtiments')); await attendre(10);
  check('répartition par bâtiment', lire(re()).includes('Bâtiment A6,00 kWh') && lire(re()).includes('Bâtiment B3,00 kWh'), lire(re()));
  e.remplir('select[aria-label="Bâtiment"]', 'Bâtiment B'); await attendre(10);
  check('filtre de bâtiment : énergie, écart et espaces suivent', hi().includes('Énergie3,00 kWh') && hi().includes('−25 %') && hi().includes('Dont hors horaires0,00 kWh') && [...e.$$('select[aria-label="Espace"] option')].every((o) => o.textContent !== 'Accueil'), hi());
  e.remplir('select[aria-label="Bâtiment"]', ''); await attendre(10);
  for (const [t, p] of [['1 jour', '1d'], ['7 jours', '7d'], ['Mois', 'month'], ['12 mois', '12m']]) {
    const b = [...panneau(e, 'Énergie des équipements suivis').querySelectorAll('.segment')].find((x) => x.textContent === t); e.cliquer(b);
    await e.jusqua(() => e.appels.some((a) => a.recherche.includes(`period=${p}`) && a.chemin === '/energy/history') && panneau(e, "Répartition de l'énergie"));
    check(`période ${t} : lue et affichée`, e.appels.some((a) => a.chemin === '/energy/history' && a.recherche.includes(`period=${p}`)) && hi().includes('kWh'));
    if (p === '1d') check('1 jour : puissance par heure face à hier', titres(e).includes('Puissance moyenne par heure') && hi().includes('Depuis minuit') && hi().includes('face à hier, à la même heure'), titres(e));
    if (p === '12m') check('12 mois : cumul, sans écart', titres(e).includes('Cumul sur 12 mois') && !hi().includes('Écart'), hi());
  }
  const pt = panneau(e, 'Puissance dans le temps'), lus = () => e.appels.filter((a) => /^\/devices\/[^/]+\/history$/.test(a.chemin));
  check('puissance : total des équipements, 24 h', new Set(lus().map((a) => a.chemin)).size === DEVS.length && lus().every((a) => a.recherche === '?hours=24'), lus().map((a) => a.chemin + a.recherche));
  e.remplir('select[aria-label="Équipement"]', DEVS[1].id); await e.jusqua(() => lire(pt).includes(DEVS[1].name) && pt.querySelector('svg'));
  e.cliquer([...pt.querySelectorAll('.segment')].find((x) => x.textContent === '30 jours')); await e.jusqua(() => lus().some((a) => a.recherche === '?hours=720'));
  check('puissance : un équipement, 30 jours', lus().at(-1).chemin === `/devices/${DEVS[1].id}/history` && lus().at(-1).recherche === '?hours=720' && lire(pt).includes('tranche de 2 h'), lus().at(-1));
  e.cliquer([...pt.querySelectorAll('button')].find((b) => b.textContent.includes('Télécharger'))); await attendre(20);
  check('télécharger les mesures : Rapports et exports', e.win.location.hash === '#reports');
  check('consommations : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'energy-consumption', role: 'operator', api: { ...api, 'GET /meters': [] } });
  await e.jusqua(() => panneau(e, "Répartition de l'énergie"));
  check('sans compteur : dit, total des équipements, pas d\'autres usages', rp().includes('Aucun compteur principal sur ce site') && !rp().includes('Autres usages') && !rp().includes('Total de référence') && rp().includes('Usages suivis2 000 W'), rp());
  check('opérateur : pas de téléchargement', !e.texte().includes('Télécharger'));
  e.fermer();
  e = await ouvrir({ page: 'energy-consumption', api: { ...api, 'GET /meters': compteurs({ online: false, state: 'offline', powerKw: null }) } });
  check('compteur sans mesure : ni total ni autres usages inventés', rp().includes('Total de référence–') && !rp().includes('Autres usages') && rp().includes('sans mesure'), rp());
  e.fermer();
  let casse = true;
  e = await ouvrir({ page: 'energy-consumption', api: { ...api, 'GET /energy/history': (x) => (casse ? { statut: 500, corps: { error: 'Historique indisponible' } } : histoire(x)) } });
  await e.jusqua(() => hi().includes('Historique indisponible'));
  check('historique en erreur : dit, avec un nouvel essai', hi().includes('Historique indisponible') && !titres(e).includes("Répartition de l'énergie"));
  casse = false; e.cliquer([...panneau(e, 'Énergie des équipements suivis').querySelectorAll('button')].find((b) => b.textContent === 'Réessayer')); await e.jusqua(() => hi().includes('9,00 kWh'));
  check('nouvel essai : affiché', hi().includes('9,00 kWh'));
  e.fermer();
  e = await ouvrir({ page: 'energy-consumption', api: { ...api, 'GET /devices': [], 'GET /energy/history': { period: '30d', currency: 'FCFA', days: 0, devices: [], buckets: [{ key: 'x', ts: minuit(0), d: {} }], previous: [] } } });
  await attendre(60);
  check('site sans équipement : dit dans chaque bloc', hi().includes('Aucun équipement suivi') && rp().includes('Aucun équipement suivi') && lire(panneau(e, 'Puissance dans le temps')).includes('Aucun équipement suivi') && !e.erreurs.length, e.erreurs);
  e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'energy-consumption' });
  await e.jusqua(() => panneau(e, "Répartition de l'énergie"));
  check('supervision : « Lecture seule », graphique seul puis historique', e.texte('.head') === 'ConsommationsLecture seule' && !panneau(e, 'Répartition de la puissance') && titres(e).startsWith('Consommation électrique | Énergie des équipements suivis') && !e.texte().includes('Télécharger'), titres(e));
  check('supervision : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
});

await partie('qualite', async () => {
  const T = Date.now(), H = 3600000, P = releve('/power');
  const evt = (o) => ({ id: `e${Math.random()}`, site: 'principal', siteName: 'Essai', end: T - 2 * H, open: false, startKnown: true, durationMs: 24 * 60000, devices: [{ id: 'a', name: 'Lampe hall' }, { id: 'b', name: 'Climatiseur' }], total: 2, minV: null, maxV: null, limit: null, restarts: [], start: T - 3 * H, ...o });
  const courant = (o = {}) => ({ ...P, limits: { lowV: 207, highV: 253, restartDelaySec: 150, restartStepSec: 30 }, now: { voltage: 214.2, min: 205.1, max: 221, freq: 49.9, modules: 3 },
    month: { cuts: 2, partial: 1, cutMs: 54 * 60000, longestMs: 30 * 60000, unknownStart: 1, low: 1, high: 2, reboots: 0, network: 0, restarts: 3 },
    events: [evt({ kind: 'cut', label: 'Coupure de courant', restarts: [{ name: 'Climatiseur', result: 'ok', label: 'rallumé', at: T - 2 * H }] }), evt({ kind: 'cut', label: 'Coupure de courant', startKnown: false }), evt({ kind: 'low', label: 'Sous-tension', minV: 188.4, limit: 207, open: true, end: null }), evt({ kind: 'reboot', label: 'Redémarrage isolé', devices: [{ id: 'a', name: 'Lampe hall' }] })],
    restart: { enabled: [{ id: 'b', name: 'Climatiseur', type: 'ac' }, { id: 'p', name: 'Pompe', type: 'pump' }], candidates: [{ id: 'c1', name: 'Clim salle 1' }, { id: 'c2', name: 'Clim salle 2' }], queue: [{ name: 'Climatiseur', due: T + 120000 }] }, ...o });
  const journal = [{ ts: T, kind: 'power', text: 'Sous-tension : 188 V', deviceId: 'courant' }, { ts: T, kind: 'switch', text: 'Lampe allumée', deviceId: 'lampe-hall' }, { ts: T, kind: 'settings', text: 'Abonnement modifié', deviceId: 'compteur-compteur-principal' }];
  const base = { 'GET /meters': compteurs(EN_LIGNE), 'GET /power': courant(), 'GET /events': journal, 'POST /settings': ({ corps }) => (corps.power.lowV < 150 ? { statut: 400, corps: { error: 'Seuil de sous-tension invalide (150 à 229 V)' } } : { ...releve('/config'), power: corps.power }), 'POST /power/restart': { done: ['Clim salle 1'], failed: [{ name: 'Clim salle 2', error: 'module injoignable' }], power: courant() } };
  let e = await ouvrir({ page: 'energy-quality', role: 'manager', api: base });
  await e.jusqua(() => panneau(e, 'Seuils et délais'));
  check('qualité : compteur puis événements, comme la maquette', titres(e) === 'Compteur principal | Événements récents | Courant électrique | Coupures et tensions | Qualité des mesures | Redémarrage échelonné | Seuils et délais', titres(e));
  check('événements : courant et compteur seulement', lire(panneau(e, 'Événements récents')).includes('Sous-tension') && lire(panneau(e, 'Événements récents')).includes('Abonnement modifié') && !lire(panneau(e, 'Événements récents')).includes('Lampe allumée'), lire(panneau(e, 'Événements récents')));
  const c = lire(panneau(e, 'Courant électrique'));
  check('courant : tension, fréquence, coupures du mois', c.includes('Normal') && c.includes('214 Vde 205 à 221 V') && c.includes('49,9 Hz') && c.includes('Coupures ce mois2au plus 54 min au total') && c.includes('La plus longue30 mindont 1 partielle') && c.includes('Tensions anormales3seuils 207 et 253 V') && c.includes('Climatiseurs rallumés32 en redémarrage'), c);
  const j = lire(panneau(e, 'Coupures et tensions'));
  check('journal : durée, équipements touchés, suite', j.includes('Coupure de courant · 24 min') && j.includes('les 2 équipements · Climatiseur rallumé à') && j.includes('au plus 24 min') && j.includes('passerelle arrêtée aussi'), j);
  check('journal : sous-tension en cours, redémarrage isolé', j.includes('Sous-tension · 188 V au plus bas') && j.includes('en cours · seuil 207 V · Lampe hall, Climatiseur') && j.includes('Redémarrage isolé · Lampe hall'), j);
  const r = () => lire(panneau(e, 'Redémarrage échelonné'));
  check('redémarrage : retenus, file d\'attente, délais', r().includes('2,5 min après le retour puis un toutes les 30 s') && /ClimatiseurRallumé à \d\d:\d\d/.test(r()) && r().includes('PompeRetenu'), r());
  e.cliquer('texte:Activer pour les 2 climatiseurs'); await attendre(10);
  check('redémarrage : confirmation d\'abord', !e.appel('POST /power/restart') && r().includes('Confirmer : régler les 2 modules'));
  e.cliquer('texte:Confirmer : régler les 2 modules'); await e.jusqua(() => r().includes('Non réglé'));
  check('redémarrage : équipements envoyés, échec dit', JSON.stringify(e.appel('POST /power/restart').corps) === JSON.stringify({ ids: ['c1', 'c2'], on: true }) && r().includes('Non réglé : Clim salle 2 (module injoignable)') && e.texte('#toast').includes('Clim salle 1'), e.appel('POST /power/restart').corps);
  const s = panneau(e, 'Seuils et délais'), ch = (t) => e.doc.getElementById([...s.querySelectorAll('label')].find((x) => x.textContent.startsWith(t)).htmlFor), envoyer = () => e.soumettre(s.querySelector('form'));
  check('seuils : valeurs en service', [ch('Sous-tension').value, ch('Surtension').value, ch('Premier').value, ch('Puis').value].join('|') === '207|253|2,5|30');
  e.remplir(ch('Sous-tension'), ''); envoyer(); await attendre(20);
  check('seuils : champ vide refusé avant l\'envoi', !e.appel('POST /settings') && lire(s).includes('saisissez un nombre'));
  e.remplir(ch('Sous-tension'), '140'); envoyer(); await e.jusqua(() => lire(s).includes('invalide'));
  check('seuils refusés : message du serveur, saisie gardée', lire(s).includes('Seuil de sous-tension invalide') && ch('Sous-tension').value === '140');
  e.remplir(ch('Sous-tension'), '200'); e.remplir(ch('Premier'), '1,5'); envoyer(); await e.jusqua(() => e.texte('#toast').includes('Seuils'));
  check('seuils : corps envoyé', JSON.stringify(e.appel('POST /settings').corps) === JSON.stringify({ power: { lowV: 200, highV: 253, restartDelaySec: 90, restartStepSec: 30 } }), e.appel('POST /settings').corps);
  check('qualité : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  e = await ouvrir({ page: 'energy-quality', role: 'operator', api: { ...base, 'GET /meters': [], 'GET /power': courant({ state: 'dark', since: T - H, darkWhy: 'coupure de courant ou panne du Wi-Fi', now: { voltage: null, min: null, max: null, freq: null, modules: 0 }, events: [], month: { ...courant().month, cuts: 0, partial: 0 }, restart: { enabled: [], candidates: [{ id: 'c1', name: 'Clim' }], queue: [] } }) } });
  await e.jusqua(() => panneau(e, 'Courant électrique'));
  const o = lire(panneau(e, 'Courant électrique'));
  check('modules injoignables : dit, tension « – »', o.includes('Modules injoignables') && o.includes('Tous les modules sont injoignables depuis') && o.includes('Tension–aucune mesure') && o.includes('La plus longue–'), o);
  check('rien à montrer : dit ; sans compteur, pas de mesures par phase', lire(panneau(e, 'Coupures et tensions')).includes('Aucune coupure') && !panneau(e, 'Qualité des mesures') && e.texte().includes('Aucun compteur sur ce site'));
  check('opérateur : ni seuils ni activation', !panneau(e, 'Seuils et délais') && panneau(e, 'Redémarrage échelonné') && !panneau(e, 'Redémarrage échelonné').querySelector('button'));
  e.fermer();
  e = await ouvrir({ page: 'energy-quality', moi: compte('manager', { sites: ['local:principal'] }), api: base });
  await e.jusqua(() => panneau(e, 'Redémarrage échelonné'));
  check('gestionnaire limité à un site : ni seuils ni activation groupée (fermés par le serveur)', !panneau(e, 'Seuils et délais') && !e.texte().includes('Activer pour'));
  e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'energy-quality' });
  await e.jusqua(() => panneau(e, 'Courant électrique'));
  check('supervision : lecture, ni événements de session, ni réglage', titres(e) === 'Compteur principal | Courant électrique | Coupures et tensions | Qualité des mesures' && !e.$$('.main form').length, titres(e));
  check('supervision : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();
  e = await ouvrir({ page: 'energy-quality', api: { ...base, 'GET /power': { statut: 500, corps: { error: 'Lecture impossible' } } } });
  await e.jusqua(() => e.texte().includes('Lecture impossible'));
  check('courant illisible : dit, avec un nouvel essai', e.texte().includes('Lecture impossible') && e.$$('button').some((b) => b.textContent === 'Réessayer'));
  e.fermer();
});

await partie('delestage', async () => {
  const T = Date.now(), vue = (o = {}) => ({ mode: 'sim', startPct: 95, backPct: 80, holdMin: 2, pauseSec: 60, subscribedKw: 40, startKw: 38, backKw: 32, shedCount: 1,
    items: [{ id: 'clim-salle-1', name: 'Climatiseur salle 1', building: 'Bâtiment A', room: 'Salle 1', priority: 1, powerW: 1450, online: true, lastCut: T - 60000, shed: true, manualUntil: null }, { id: 'lampe-hall', name: 'Lampe hall', building: '', room: '', priority: 3, powerW: 0, online: false, lastCut: null, shed: false, manualUntil: null }, { id: 'p', name: 'Pompe', building: '', room: '', priority: 3, powerW: 800, online: true, lastCut: null, shed: false, manualUntil: T + 600000 }],
    decisions: [{ ts: T - 60000, kind: 'cut', sim: true, deviceId: 'clim-salle-1', name: 'Climatiseur salle 1', kw: 38.6, pct: 97 }, { ts: T - 900000, kind: 'on', sim: false, deviceId: 'p', name: 'Pompe', kw: 30, pct: 75, reason: 'puissance redescendue' }], limits: { cutsPerHour: 3, maxShedMin: 60, manualMin: 30 }, ...o });
  let etat = vue();
  const base = { 'GET /meters': compteurs(EN_LIGNE, { subscribedKw: 40 }), 'GET /meters/:id/shed': () => etat, 'POST /meters/:id/shed': ({ corps }) => (corps.startPct === '50' ? { statut: 400, corps: { error: 'Seuil de coupure invalide (60 à 100 %)' } } : (etat = { ...etat, ...corps })), 'POST /devices/:id/settings': { ok: true },
    'GET /events': [{ ts: T, kind: 'shed', text: 'Simulation : le délestage aurait coupé Climatiseur salle 1', deviceId: 'clim-salle-1' }, { ts: T, kind: 'switch', text: 'Lampe allumée', deviceId: 'lampe-hall' }] };
  let e = await ouvrir({ page: 'energy-load', role: 'manager', api: base });
  await e.jusqua(() => e.$('#load-mode'));
  check('délestage : mode, simulation, journal, puis le reste', titres(e) === 'Mode de délestage | Journal des événements | Événements récents | Seuils | Dernières décisions | Équipements délestables' && e.$$('.setting-row b').map((b) => b.textContent).join('|') === 'Mode|Simulation', titres(e));
  check('simulation par défaut : ce qui serait coupé, sans « Simuler »', e.$('#load-mode').value === 'sim' && e.texte().includes('1 équipement serait coupé en ce moment : Climatiseur salle 1.') && e.texte().includes('En cours') && !e.$$('button').some((b) => b.textContent.trim() === 'Simuler'));
  check('journal : délestage seulement', lire(panneau(e, 'Événements récents')).includes('aurait coupé') && !e.texte().includes('Lampe allumée'));
  check('décisions : simulées et réelles distinguées', lire(panneau(e, 'Dernières décisions')).includes('Simulation : aurait coupé « Climatiseur salle 1 »38,6 kW appelés, 97 %') && lire(panneau(e, 'Dernières décisions')).includes('A rallumé « Pompe »puissance redescendue'), lire(panneau(e, 'Dernières décisions')));
  check('équipements : priorité, puissance, état', e.$$('tbody tr').length === 3 && lire(e.$('tbody tr')).includes('1 450 W') && lire(e.$('tbody tr')).includes('Coupé (simulation)') && lire(e.$$('tbody tr')[1]).includes('–Hors ligne') && lire(e.$$('tbody tr')[2]).includes("Rallumé à la main, respecté jusqu'à"), e.$$('tbody tr').map(lire));
  const s = panneau(e, 'Seuils'), ch = (t) => e.doc.getElementById([...s.querySelectorAll('label')].find((x) => x.textContent.startsWith(t)).htmlFor), envoyer = () => e.soumettre(s.querySelector('form'));
  check('seuils : valeurs en kW, limites fixes', lire(s).includes('soit 38,0 kW') && lire(s).includes('soit 32,0 kW') && lire(s).includes('3 coupures par heure au plus'), lire(s));
  e.remplir(ch('Seuil de coupure'), '50'); await attendre(10); check('seuils : kW suivent la saisie', lire(s).includes('soit 20,0 kW'));
  envoyer(); await e.jusqua(() => lire(s).includes('invalide')); check('seuils refusés : message du serveur', lire(s).includes('Seuil de coupure invalide'));
  e.remplir(ch('Seuil de coupure'), '90'); envoyer(); await e.jusqua(() => e.texte('#toast').includes('Seuils'));
  check('seuils : corps envoyé, sans le mode', JSON.stringify(e.appel('POST /meters/:id/shed').corps) === JSON.stringify({ startPct: '90', backPct: '80', holdMin: '2', pauseSec: '60' }), e.appel('POST /meters/:id/shed').corps);
  const n = () => e.appels.filter((a) => a.cle === 'POST /meters/:id/shed').length, avant = n();
  e.remplir('#load-mode', 'on'); await attendre(30);
  check('actif : confirmation d\'abord, équipements nommés, seuil en kW', n() === avant && e.$('#load-mode').value === 'sim' && e.texte('#modal').includes('De vrais équipements seront coupés au-dessus de 36,0 kW (90 % de la souscription) : Climatiseur salle 1, Lampe hall, Pompe'), e.texte('#modal'));
  e.cliquer('texte:Annuler'); await attendre(30); check('actif annulé : rien envoyé, reste en simulation', n() === avant && e.$('#load-mode').value === 'sim');
  e.remplir('#load-mode', 'on'); await attendre(30); e.soumettre(); await e.jusqua(() => e.$('#load-mode').value === 'on');
  check('actif confirmé : mode seul envoyé', JSON.stringify(e.appel('POST /meters/:id/shed').corps) === '{"mode":"on"}' && e.texte('.head').includes('de vrais équipements') && e.texte().includes('1 équipement coupé en ce moment'));
  e.remplir('#load-mode', 'off'); await e.jusqua(() => e.$('#load-mode').value === 'off');
  check('désactivé : sans confirmation, équipements rallumés', e.appel('POST /meters/:id/shed').corps.mode === 'off' && e.texte('#toast').includes('rallumés'));
  e.remplir('select[aria-label="Priorité de Climatiseur salle 1"]', '2'); await e.jusqua(() => e.appel('POST /devices/:id/settings'));
  check('priorité : corps envoyé', e.appel('POST /devices/:id/settings').chemin === '/devices/clim-salle-1/settings' && JSON.stringify(e.appel('POST /devices/:id/settings').corps) === '{"shed":{"priority":2}}');
  await attendre(40); e.remplir('select[aria-label="Priorité de Pompe"]', ''); await e.jusqua(() => e.appel('POST /devices/:id/settings').chemin.endsWith('/p/settings'));
  check('retrait des équipements délestables', JSON.stringify(e.appel('POST /devices/:id/settings').corps) === '{"shed":null}');
  check('délestage : aucune erreur', !e.erreurs.length, e.erreurs);
  e.fermer();

  etat = vue({ subscribedKw: null, items: [], decisions: [], shedCount: 0 });
  e = await ouvrir({ page: 'energy-load', role: 'manager', api: { ...base, 'POST /devices/:id/settings': { statut: 409, corps: { error: 'Refusé' } } } });
  await e.jusqua(() => e.$('#load-mode'));
  check('sans souscription ni équipement : dit, abonnement proposé', e.texte().includes('le délestage ne décide jamais') && e.texte().includes('Aucune décision possible') && e.texte().includes('Aucun équipement délestable') && !lire(panneau(e, 'Seuils')).includes('soit'));
  e.cliquer("texte:Renseigner l'abonnement"); await attendre(30); check('abonnement ouvert', e.texte('#modal').includes('Abonnement du compteur')); e.cliquer('texte:Annuler');
  e.fermer();
  etat = vue(); e = await ouvrir({ page: 'energy-load', role: 'manager', api: { ...base, 'POST /devices/:id/settings': { statut: 409, corps: { error: 'Module sans relais' } } } });
  await e.jusqua(() => e.$('#load-mode')); e.remplir('select[aria-label="Priorité de Pompe"]', '1'); await e.jusqua(() => e.texte().includes('Module sans relais'));
  check('priorité refusée : dite, ancienne valeur remise', e.texte().includes('Module sans relais') && e.$('select[aria-label="Priorité de Pompe"]').value === '3');
  e.fermer();
  e = await ouvrir({ page: 'energy-load', role: 'manager', api: { ...base, 'GET /meters/:id/shed': { ...vue(), mode: 'off', unavailable: 'Ce compteur est lu par Internet, avec 5 à 40 minutes de retard : le délestage demande un compteur interrogé en direct' } } });
  check('compteur lu après coup : délestage dit indisponible, ni mode ni seuils à régler', e.texte('.mode-delestage').includes('5 à 40 minutes de retard') && e.$('#load-mode').disabled && e.$('#load-mode').value === 'off' && !e.texte().includes('Enregistrer les seuils') && !e.erreurs.length, e.texte('.mode-delestage')); e.fermer();
  e = await ouvrir({ page: 'energy-load', role: 'manager', api: { ...base, 'GET /meters': [] } });
  check('sans compteur : dit, rien de réglable', e.texte().includes('sans compteur, il ne décide jamais') && !e.$('#load-mode') && !e.appels.some((a) => a.chemin.endsWith('/shed')));
  e.fermer();
  e = await ouvrir({ page: 'energy-load', role: 'operator', api: base });
  check('opérateur : page fermée', e.win.location.hash !== '#energy-load' || !e.$('#load-mode'));
  e.fermer();
});

fin();
