// Domotique : équipements, capteurs, horaires et plannings. Chaque action (requête et corps exacts), refus affichés, droits, états vides.
// Usage : node tests/outils/construire.mjs client supervision && node tests/domotique.mjs [devices|sensors|schedules]
import { attendre, check, fin, ouvrir, releve } from './outils/ecran.mjs';

const partie = process.argv[2] || '';
const dev = (plus = {}, id = 'clim-salle-1') => ({ ...releve('/devices').find((d) => d.id === id), ...plus });
const marche = (plus = {}, id = 'clim-salle-1') => { const d = dev({}, id); return { ...d, status: { ...d.status, output: true, apower: 820 }, stateSince: Date.now() - 3600000, ...plus }; };
const parc = (...remplaces) => releve('/devices').map((d) => remplaces.find((r) => r.id === d.id) || d);
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const options = (e, s) => e.$$(`${s} option`).map((o) => o.textContent);
const champ = (e, libelle) => { const l = e.$$('#modal .field label').find((x) => x.textContent.trim().startsWith(libelle)); if (!l) throw new Error(`Champ absent : ${libelle}`); return e.doc.getElementById(l.getAttribute('for')); };
const coche = (e, texte) => { const l = e.$$('#modal .coche').find((x) => x.textContent.trim().startsWith(texte)); if (!l) throw new Error(`Case absente : ${texte}`); return l.querySelector('input'); };
const bouton = (e, texte, dans = '#modal') => e.$$(`${dans} .btn, ${dans} .text-btn, ${dans} .segment`).find((b) => b.textContent.trim().startsWith(texte));
const ouverte = (e) => Boolean(e.$('#modal[open] h2'));
const fiche = async (e, nom) => { e.cliquer(e.$$('.nom-lien').find((b) => b.textContent === nom)); await e.jusqua(() => e.texte('#modal h2') === nom); };
const envoyer = async (e, cle) => { const n = e.appels.filter((a) => a.cle === cle).length; e.soumettre(); await e.jusqua(() => e.appels.filter((a) => a.cle === cle).length > n); await attendre(30); return e.appel(cle)?.corps; };
const propre = (nom, e) => check(`${nom} : aucune erreur`, !e.erreurs.length, e.erreurs);
let e;

if (!partie || partie === 'devices') {
  // --- Équipements : page
  e = await ouvrir({ page: 'devices' });
  check('équipements : titre et phrase de la maquette', e.texte('.head h1') === 'Équipements' && e.texte('.head p') === 'Contrôlez les appareils de différentes marques.');
  check('équipements : deux boutons d\'en-tête', e.$$('.head .btn').map((b) => b.textContent.trim()).join('|') === 'Compteur principal|Ajouter un appareil');
  check('équipements : trois filtres de la maquette, puis le regroupement (plusieurs pièces)', e.$$('.filterbar > *').length === 4 && options(e, '.filterbar select[aria-label="Espace"]')[0] === 'Toutes' && e.$$('.filterbar select[aria-label="État"] option').map((o) => o.value).join('|') === 'Tous|En ligne|Hors ligne|Actifs|Hors horaires', e.$$('.filterbar > *').length);
  check('équipements : nombre par état', /^Tous \(4\)\|En ligne \(\d\)\|Hors ligne \(\d\)\|Actifs \(\d\)\|Hors horaires \(\d\)$/.test(options(e, '.filterbar select[aria-label="État"]').join('|')), options(e, '.filterbar select[aria-label="État"]'));
  check('équipements : quatre équipements, deux capteurs, puis le compteur principal', e.$$('.device').length === 7 && e.$$('.device').at(-1).textContent.includes('Détails du compteur') && e.$$('.device .switch').length === 4, e.$$('.device').length);
  const ordre = e.$('.main').innerHTML;
  check('équipements : totaux sous la liste', ordre.indexOf('filterbar') < ordre.indexOf('devices-grid') && ordre.indexOf('devices-grid') < ordre.indexOf('Totaux par espace'));
  e.remplir('.filterbar input', 'clim'); await attendre(20);
  check('recherche par nom', e.$$('.device').length === 1 && e.texte('.device').includes('Climatiseur salle 1'));
  e.remplir('.filterbar input', 'zzz'); await attendre(20);
  check('recherche sans résultat', e.texte('.main .empty') === 'Aucun équipement correspondant.');
  e.remplir('.filterbar input', ''); e.remplir('.filterbar select[aria-label="Espace"]', e.$$('.filterbar select[aria-label="Espace"] option').find((o) => o.textContent.includes('Hall')).value); await attendre(20);
  check('filtre par espace : liste et totaux', e.$$('.device').length === 2 && !e.texte('.module-table').includes('Atelier'), e.texte('.module-table'));
  propre('page Équipements', e); e.fermer();

  e = await ouvrir({ page: `devices/${encodeURIComponent('Bâtiment A\u001fSalle 1')}` });
  check('ouverture sur une pièce', e.$$('.device').length === 2 && e.$('.filterbar select').value === 'Bâtiment A\u001fSalle 1', e.$$('.device').length);
  e.fermer();

  e = await ouvrir({ page: 'devices', ui: 'business', api: { 'GET /devices': parc(dev({ online: false, lastError: 'délai dépassé' })) } });
  check('Control Center : colonnes de la maquette', e.$$('.table-wrap')[0].querySelectorAll('th').length === 6 && e.$$('.table-wrap')[0].querySelector('thead').textContent === 'ÉquipementType / protocoleEspaceÉtatPuissanceAction', e.$$('.table-wrap')[0].querySelector('thead').textContent);
  check('Control Center : capteurs et compteur à la suite', e.$$('.table-wrap')[0].querySelectorAll('tbody tr').length === 7);
  e.remplir('.filterbar select[aria-label="État"]', 'Hors ligne'); await attendre(20);
  check('filtre Hors ligne', e.$$('.table-wrap')[0].querySelectorAll('tbody tr').length === 1);
  e.fermer();

  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(marche({ offHoursNow: true })), 'POST /devices/:id/switch': {} } });
  e.remplir('.filterbar select[aria-label="État"]', 'Hors horaires'); await attendre(20);
  check('filtre Hors horaires', e.$$('.device').length === 1);
  e.cliquer(e.$$('.module-table .btn').find((b) => b.getAttribute('aria-label') === 'Éteindre : Bâtiment A › Salle 1')); await attendre(20);
  check('éteindre une pièce : fenêtre', e.texte('#modal h2') === 'Éteindre : Bâtiment A › Salle 1' && e.$$('#modal .coche').length === 1 && coche(e, 'Climatiseur').checked);
  check('éteindre une pièce : requête', egal(await envoyer(e, 'POST /devices/:id/switch'), { on: false }) && e.appel('POST /devices/:id/switch').chemin === '/devices/clim-salle-1/switch');
  await e.jusqua(() => !ouverte(e)); check('éteindre une pièce : fenêtre fermée', !ouverte(e)); propre('éteindre', e); e.fermer();

  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(marche({ type: 'outlet' }), marche({}, 'lampe-hall')), 'POST /devices/:id/switch': { statut: 403, corps: { error: 'Code de commande demandé', reason: 'code' } } } });
  e.cliquer(e.$$('.module-table .btn').find((b) => b.getAttribute('aria-label') === 'Éteindre : Bâtiment A')); await attendre(20);
  check('éteindre un bâtiment : une prise n\'est pas cochée d\'office', !coche(e, 'Climatiseur').checked && coche(e, 'Lampe').checked);
  await envoyer(e, 'POST /devices/:id/switch'); await e.jusqua(() => e.$('#modal .form-erreur'));
  check('éteindre : refus affiché, fenêtre gardée', e.texte('#modal .form-erreur').includes('Lampe hall : Code de commande demandé') && ouverte(e));
  e.fermer();

  // Interrupteur et code de commande
  let codes = [];
  e = await ouvrir({ page: 'devices', api: { 'POST /devices/:id/switch': ({ corps }) => { codes.push(corps.code); return corps.code === '4321' ? {} : { statut: 403, corps: { error: 'Code incorrect', reason: 'code' } }; } } });
  e.cliquer('.device .switch'); await e.jusqua(() => ouverte(e));
  check('code de commande demandé après un premier refus', e.texte('#modal').includes('code de commande'));
  e.remplir('#modal input', '4321'); e.soumettre(); await e.jusqua(() => codes.length === 2); await attendre(40);
  check('code de commande envoyé une fois', codes.length === 2 && codes[0] === undefined && codes[1] === '4321' && !ouverte(e), codes);
  e.fermer();

  // --- Fiche
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(marche({ missingChannels: [1], channelCount: 2 })), 'POST /devices/:id/channels': { added: [{ name: 'Climatiseur salle 1 (relais 2)' }] } } });
  await fiche(e, 'Climatiseur salle 1');
  const t = () => e.texte('#modal');
  check('fiche : toutes les mesures', ['Puissance', 'Tension', 'Courant', 'Fréquence', 'Facteur de puissance', 'Température du module', 'Énergie aujourd’hui', 'Hors horaires, 24 h', 'Temps de marche du jour', 'Module en marche depuis', 'Coût estimé du jour'].every((x) => t().includes(x)), t());
  check('fiche : historique de 24 h', e.appels.some((a) => a.chemin === '/devices/clim-salle-1/history' && a.recherche === '?hours=24') && e.$('#modal .courbe'));
  e.cliquer(bouton(e, '30 jours')); await attendre(40); e.cliquer(bouton(e, 'Tension')); await attendre(20);
  check('fiche : 30 jours, par heure', e.appels.some((a) => a.recherche === '?hours=720') && t().includes('Tension (V) par tranche de 1 h'), t().slice(-600));
  check('fiche : adresse et page du module dans l\'espace client, sans marque', !/Shelly/.test(t()) && t().includes('127.0.0.1:8084') && bouton(e, 'Page du module'));
  e.cliquer(bouton(e, 'Ajouter le relais 2')); await e.jusqua(() => e.appel('POST /devices/:id/channels')); await attendre(30);
  check('fiche : autre relais ajouté', e.texte('#toast').includes('renommez-les'));
  propre('fiche', e); e.fermer();

  e = await ouvrir({ page: 'devices', api: { 'GET /devices/:id/history': { statut: 500, corps: { error: 'Historique illisible' } } } });
  await fiche(e, 'Lampe hall'); await e.jusqua(() => e.$('#modal [role=alert]'));
  check('fiche : historique en erreur, nouvel essai', t().includes('Historique illisible') && bouton(e, 'Réessayer')); e.fermer();

  // Intensité et volet (contrat 9)
  const variateur = marche({ control: 'brightness', level: 40, name: 'Variateur' }, 'lampe-hall');
  const volet = dev({ control: 'cover', relay: false, level: 60, cover: { state: 'stopped', position: 60, canPosition: true }, name: 'Volet salon' });
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(variateur, volet), 'POST /devices/:id/level': {}, 'POST /devices/:id/cover': {} } });
  await fiche(e, 'Variateur'); e.remplir('#modal input[type=range]', '75'); await e.jusqua(() => e.appel('POST /devices/:id/level'));
  check('intensité : requête', egal(e.appel('POST /devices/:id/level').corps, { brightness: 75 }), e.appel('POST /devices/:id/level')?.corps);
  e.cliquer(bouton(e, 'Fermer')); await attendre(20);
  await fiche(e, 'Volet salon'); e.cliquer(bouton(e, 'Ouvrir')); await e.jusqua(() => e.appel('POST /devices/:id/cover'));
  check('volet : ouvrir', egal(e.appel('POST /devices/:id/cover').corps, { action: 'open' })); await attendre(40);
  e.remplir('#modal input[type=range]', '30'); await e.jusqua(() => e.appel('POST /devices/:id/cover').corps.position === 30);
  check('volet : position', egal(e.appel('POST /devices/:id/cover').corps, { position: 30 }));
  check('volet : ni planning ni arrêt programmé', !bouton(e, 'Planning') && !bouton(e, 'Programmer'));
  propre('intensité et volet', e); e.fermer();
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(dev({ ...volet, level: null, cover: { state: 'stopped', position: null, canPosition: false } })) } });
  await fiche(e, 'Volet salon'); check('volet non calibré : trois boutons, pas de curseur', !e.$('#modal input[type=range]') && bouton(e, 'Arrêter') && t().includes('pas encore calibré')); e.fermer();

  // --- Arrêt programmé
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(marche({ autoOffAt: '19:00', status: { ...dev().status, output: true, timerEndsAt: Date.now() + 1800000 } })), 'POST /devices/:id/timer': {}, 'POST /devices/:id/settings': {} } });
  const arret = async () => { await fiche(e, 'Climatiseur salle 1'); e.cliquer(bouton(e, 'Programmer')); await e.jusqua(() => e.texte('#modal h2') === "Programmer l'arrêt"); };
  await arret(); check('arrêts en place dits', t().includes('arrêt prévu à') && t().includes('arrêt quotidien à 19:00'));
  check('minuterie d\'une heure', egal(await envoyer(e, 'POST /devices/:id/timer'), { minutes: 60 }));
  await e.jusqua(() => !ouverte(e)); await arret();
  coche(e, 'Chaque jour').checked = true; coche(e, 'Chaque jour').dispatchEvent(new e.win.Event('change', { bubbles: true })); e.remplir('#modal input[type=time]', '20:15');
  check('arrêt quotidien', egal(await envoyer(e, 'POST /devices/:id/settings'), { autoOffAt: '20:15' }));
  await e.jusqua(() => !ouverte(e)); await arret(); const avant = e.appels.length; e.cliquer(bouton(e, 'Supprimer')); await e.jusqua(() => !ouverte(e));
  const suite = e.appels.slice(avant).filter((a) => a.methode === 'POST').map((a) => JSON.stringify(a.corps));
  check('suppression des deux arrêts', egal(suite, ['{"minutes":0}', '{"autoOffAt":null}']), suite); propre('arrêt', e); e.fermer();
  e = await ouvrir({ page: 'devices', role: 'operator', api: { 'POST /devices/:id/timer': { statut: 409, corps: { error: "L'équipement est déjà éteint" } } } });
  check('opérateur : ni ajout ni compteur', !e.$('.head .btn') && e.$$('.device .switch').length === 4);
  await fiche(e, 'Lampe hall'); check('opérateur : ni Modifier ni Planning', !bouton(e, 'Modifier') && !bouton(e, 'Planning') && bouton(e, 'Programmer'));
  e.cliquer(bouton(e, 'Programmer')); await attendre(20); check('opérateur : pas d\'arrêt quotidien', !t().includes('Chaque jour à'));
  await envoyer(e, 'POST /devices/:id/timer'); check('minuterie refusée : phrase claire', e.texte('#modal .form-erreur').includes("allumez-le d'abord")); e.fermer();

  // --- Ajout
  const trouves = { items: [{ address: '10.0.0.8', label: '1PM Gen3', supported: true, onLan: true, relays: 1, via: ['mDNS'] }], swept: [], networks: [], savedNetworks: '' };
  e = await ouvrir({ page: 'devices', api: { 'POST /devices/discover': trouves, 'POST /devices': ({ corps }) => (corps.password === 'faux' ? { statut: 502, corps: { error: 'Connexion impossible : mot de passe refusé.' } } : { ...dev(), name: corps.name, added: [{}], ...(corps.internet ? { linkUrl: 'wss://essai/m/jeton', linkCode: 'YAXM1-essai', linkCa: true, linkLocal: true } : {}) }) } });
  e.cliquer(bouton(e, 'Ajouter un appareil', '.head')); await e.jusqua(() => e.$('#modal .site-row'));
  check('ajout : champs de la maquette, dans l\'ordre', e.$$('#modal .field label').slice(0, 5).map((l) => l.textContent).join('|') === 'Nom|Catégorie|Protocole|Bâtiment (facultatif)|Espace', e.$$('#modal .field label').map((l) => l.textContent).join('|'));
  e.soumettre(); await attendre(20); check('ajout : nom exigé, rien envoyé', e.texte('#modal .form-erreur').includes('Donnez un nom') && !e.appel('POST /devices'));
  e.remplir(champ(e, 'Nom'), 'Clim bureau'); e.remplir(champ(e, 'Catégorie'), 'ac'); e.remplir(champ(e, 'Espace'), 'Bureau'); e.cliquer(bouton(e, 'Choisir')); await attendre(20); e.remplir(champ(e, 'Mot de passe'), 'faux');
  const corps = await envoyer(e, 'POST /devices');
  check('ajout sur le réseau : corps', egal(corps, { name: 'Clim bureau', type: 'ac', building: '', room: 'Bureau', host: '10.0.0.8', password: 'faux' }), corps);
  check('ajout refusé : erreur affichée, un seul essai', e.texte('#modal .form-erreur').includes('mot de passe refusé') && e.appels.filter((a) => a.cle === 'POST /devices').length === 1);
  e.remplir(champ(e, 'Protocole'), 'internet'); await attendre(20); check('ajout par Internet : ni adresse ni recherche', !t().includes('Adresse IP du module') && !e.$('#modal .recherche'));
  check('ajout par Internet : corps', egal(await envoyer(e, 'POST /devices'), { name: 'Clim bureau', type: 'ac', building: '', room: 'Bureau', internet: true }));
  await e.jusqua(() => e.texte('#modal h2') === 'Code de raccordement');
  check('raccordement : code, adresse, autorité, avertissement', e.$$('#modal textarea')[0].value === 'YAXM1-essai' && e.$$('#modal textarea')[1].value.startsWith('wss://') && e.$('#modal a[download]') && t().includes('Adresse du réseau local'));
  e.$('#modal').dispatchEvent(new e.win.Event('cancel', { cancelable: true })); await attendre(20); check('raccordement : Échap ne le perd pas', ouverte(e));
  e.cliquer(bouton(e, 'Terminé')); await attendre(20); check('raccordement : rien gardé sur le poste', !ouverte(e) && !JSON.stringify({ ...e.win.localStorage }).includes('YAXM1'));
  propre('ajout', e); e.fermer();
  e = await ouvrir({ page: 'devices', hosted: true, api: { 'GET /boxes': [{ id: 'b1', name: 'École', connected: true }], 'POST /boxes/:id/scan': trouves, 'POST /devices': { ...dev(), added: [{}, {}] } } });
  e.cliquer(bouton(e, 'Ajouter un appareil', '.head')); await e.jusqua(() => e.appel('POST /boxes/:id/scan'));
  e.remplir(champ(e, 'Nom'), 'Prise'); e.remplir(champ(e, 'Adresse IP'), '10.0.0.8');
  check('serveur en ligne : ajout par le boîtier', (await envoyer(e, 'POST /devices')).via === 'b1' && e.texte('#toast').includes('2 relais ajoutés')); propre('serveur en ligne', e); e.fermer();

  // --- Modifier
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(dev({ codeLock: true })), 'POST /devices/:id/password': ({ corps: c }) => (c.password === 'bon' ? {} : { statut: 400, corps: { error: 'Mot de passe refusé' } }), 'POST /devices/:id/settings': { ...dev(), restartAfterCut: true }, 'DELETE /devices/:id': { ok: true, offsLeft: 2 } } });
  const modifier = async (nom = 'Climatiseur salle 1') => { await fiche(e, nom); e.cliquer(bouton(e, 'Modifier')); await e.jusqua(() => e.texte('#modal h2') === "Modifier l'équipement"); };
  await modifier(); e.remplir(champ(e, 'Mot de passe'), 'faux'); await envoyer(e, 'POST /devices/:id/password');
  check('mot de passe refusé : rien d\'autre envoyé', e.texte('#modal .form-erreur') === 'Mot de passe refusé' && !e.appel('POST /devices/:id/settings') && champ(e, 'Mot de passe').value === '');
  e.remplir(champ(e, 'Nom'), 'Clim'); e.remplir(champ(e, 'Seuil'), '4,5'); e.remplir(champ(e, 'Délestage'), '2'); e.remplir(coche(e, 'Redémarrage'), true); e.remplir(champ(e, 'Code de commande'), '12');
  e.soumettre(); await attendre(20); check('code trop court refusé', e.texte('#modal .form-erreur').includes('4 à 8 chiffres'));
  e.remplir(champ(e, 'Code de commande'), '1234'); const fait = await envoyer(e, 'POST /devices/:id/settings');
  check('fiche modifiée : corps', egal(fait, { name: 'Clim', type: 'ac', room: 'Salle 1', building: 'Bâtiment A', onThresholdW: 4.5, restartAfterCut: true, shed: { priority: 2 }, controlCode: '1234' }), fait);
  await e.jusqua(() => !ouverte(e)); check('redémarrage échelonné dit', e.texte('#toast').includes('redémarrage échelonné activé'));
  await modifier(); e.remplir(coche(e, 'Retirer le code'), true); check('retrait du code', (await envoyer(e, 'POST /devices/:id/settings')).controlCode === null);
  await e.jusqua(() => !ouverte(e)); await modifier(); e.cliquer(bouton(e, 'Retirer')); await attendre(20); check('retrait : confirmation d\'abord', !e.appel('DELETE /devices/:id'));
  e.cliquer(bouton(e, 'Confirmer le retrait')); await e.jusqua(() => !ouverte(e)); check('retrait : arrêts restés dans le module dits', e.appel('DELETE /devices/:id') && e.texte('#toast').includes('2 arrêts restent')); propre('modifier', e); e.fermer();
  e = await ouvrir({ page: 'devices', role: 'manager', api: { 'POST /devices/:id/settings': { ...dev() } } });
  await modifier(); check('gestionnaire : ni code, ni mot de passe, ni retrait', !t().includes('Code de commande') && !t().includes('Mot de passe') && !bouton(e, 'Retirer'));
  check('gestionnaire : le code n\'est pas envoyé', !('controlCode' in await envoyer(e, 'POST /devices/:id/settings'))); e.fermer();
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(dev({ internet: true, online: false, host: '', link: { state: 'waiting' } })), 'POST /devices/:id/link': { linkUrl: 'wss://x', linkCode: 'YAXM1-neuf' } } });
  check('module à raccorder : ce n\'est pas une panne', e.texte('.devices-grid').includes('À raccorder')); await modifier(); check('module par Internet : pas de mot de passe', !t().includes('Mot de passe du module'));
  e.cliquer(bouton(e, 'Nouvelle adresse')); await attendre(20); e.cliquer(bouton(e, 'Confirmer')); await e.jusqua(() => e.texte('#modal h2') === 'Code de raccordement'); check('nouvelle adresse de raccordement', e.$('#modal textarea').value === 'YAXM1-neuf' && t().includes('Climatiseur salle 1')); propre('raccordement', e); e.fermer();

  // --- États et supervision
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': [], 'GET /sensors': [], 'GET /meters': [] } }); check('aucun équipement : quoi faire', e.texte('.main .empty').includes('« Ajouter un appareil »')); propre('vide', e); e.fermer();
  // Interrupteurs témoins : l'état se voit, rien ne se commande, avec ou sans session, dans les trois interfaces
  const commandes = (x) => x.appels.filter((a) => !a.cle.startsWith('GET ') && !a.chemin.startsWith('/auth')).map((a) => a.cle);
  for (const role of ['', 'operator', 'admin']) {
    const qui = role ? `supervision, session ${role}` : 'supervision sans session';
    e = await ouvrir({ app: 'supervision', page: 'devices', ...(role && { role }), api: { 'GET /devices': parc(marche(), dev({ online: false }, 'lampe-hall')) } });
    const s = e.$$('.device .switch');
    check(`${qui} : tous les modules, capteurs et compteur, lecture seule`, e.texte('.head p') === 'Lecture seule' && e.$$('.device').length === 7 && !e.$('.head .btn') && !/Shelly|127\.0/.test(e.texte()), e.$$('.device').length);
    check(`${qui} : interrupteurs témoins, état juste`, s.length === 4 && s.every((x) => x.tagName === 'SPAN' && !x.hasAttribute('tabindex')) && s.some((x) => x.classList.contains('on') && x.getAttribute('aria-label') === 'Climatiseur salle 1 : activé') && s.some((x) => x.classList.contains('incertain') && x.getAttribute('aria-label').endsWith('état non confirmé')), s.map((x) => x.getAttribute('aria-label')));
    s.forEach((x) => e.cliquer(x)); await attendre(30);
    check(`${qui} : un clic n'envoie rien, pas de « Éteindre »`, !commandes(e).length && !ouverte(e) && !e.$$('.main .btn').some((b) => /^Éteindre/.test(b.textContent.trim())), commandes(e));
    await fiche(e, 'Climatiseur salle 1');
    check(`${qui} : fiche en lecture`, e.$('#modal .switch.temoin.on') && !e.$('#modal button.switch') && !bouton(e, 'Modifier') && !bouton(e, 'Programmer') && e.$('#modal .courbe') && !/Shelly|127\.0|HTTP/.test(t()), t()); propre(qui, e); e.fermer();
  }
  e = await ouvrir({ app: 'supervision', page: 'devices', ui: 'business' });
  check('supervision, tableau : liste entière, lieu et puissance repris sous le nom et l\'état pour le téléphone', e.$('.table-wrap').matches('.entier.table-temoins') && e.$$('.table-wrap tbody td:first-child .lieu-tel').length >= 3 && [...e.$$('.table-wrap tbody td:nth-child(4) .lieu-tel')].every((x) => /W$|^–$/.test(x.textContent)), [...e.$$('.lieu-tel')].map((x) => x.textContent));
  check('supervision, tableau : colonne Interrupteur, témoins seulement', e.$('.table-wrap thead').textContent.endsWith('PuissanceInterrupteur') && e.$$('.table-wrap .switch.temoin').length === 4 && !e.$('button.switch'), e.$('.table-wrap thead').textContent); propre('supervision, tableau', e); e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'devices', role: 'admin', api: { 'GET /devices': parc(marche({ control: 'dimmer', level: 40 })) } });
  check('supervision : intensité montrée, curseur bloqué', e.$('.device input[type=range]').disabled && e.texte('.devices-grid').includes('40 %')); e.fermer();
  // Couleur d'un état : inactif en gris, jamais le vert d'actif et d'en ligne, ni l'orange d'une panne
  for (const app of ['client', 'supervision']) {
    const eteint = dev({ status: { ...dev().status, output: false } });
    e = await ouvrir({ app, page: 'devices', ui: 'business', api: { 'GET /devices': [eteint, marche({}, 'lampe-hall'), dev({ online: false, id: 'x', name: 'Module muet' })] } });
    const p = (nom) => e.$$('.table-wrap tbody tr').find((x) => x.textContent.includes(nom)).querySelector('.pill');
    check(`${app}, tableau : inactif gris, actif vert, hors ligne orange`, p('Climatiseur salle 1').className === 'pill neutre' && p('Climatiseur salle 1').textContent.includes('Inactif') && ['pill good', 'pill warn'].includes(p('Lampe hall').className) && p('Module muet').className === 'pill warn', e.$$('.table-wrap tbody .pill').map((x) => `${x.className} ${x.textContent}`)); e.fermer();
  }
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(marche()) } });
  check('cartes : point gris pour inactif seulement', e.$$('.device .state-label .dot').length === 4 && e.$$('.device .state-label .dot').every((x) => /Inactif/.test(x.parentElement.textContent) === x.classList.contains('neutre')), e.$$('.device .state-label').map((x) => x.textContent)); e.fermer();
  // --- Lieux : bâtiment en haut, regroupement, état écrit, coupure de courant
  e = await ouvrir({ page: 'devices' });
  const bat = 'select[aria-label="Bâtiment"]';
  check('bâtiment : proposé quand le site en a plusieurs', options(e, bat).join('|') === 'Tous les bâtiments|Bâtiment A|Bâtiment B', options(e, bat));
  e.remplir(bat, 'Bâtiment B'); await attendre(20);
  check('bâtiment choisi : la liste et les totaux le suivent', e.$$('.device .switch').length === 2 && !e.texte('.module-table').includes('Hall') && !e.texte('.devices-grid').includes('Lampe hall'), e.texte('.devices-grid'));
  check('bâtiment choisi : gardé sur le poste', JSON.parse(e.win.localStorage.getItem('yax.place')).building === 'Bâtiment B');
  e.remplir(bat, ''); e.remplir('.filterbar select[aria-label="Regroupement"]', 'building'); await attendre(20);
  check('regroupement par bâtiment : un titre par bâtiment, le compteur à part', e.$$('.main .section-head h2').map((h) => h.textContent).slice(0, 3).join('|') === 'Bâtiment A|Bâtiment B|Compteur principal' && e.$$('.device').length === 7, e.$$('.main .section-head h2').map((h) => h.textContent));
  e.remplir('.filterbar select[aria-label="Regroupement"]', 'room'); await attendre(20);
  check('regroupement par pièce', e.$$('.main .section-head h2').map((h) => h.textContent).includes('Bâtiment A › Salle 1'));
  propre('lieux', e); e.fermer();

  const depuisUneHeure = parc(marche());
  e = await ouvrir({ page: 'devices', api: { 'GET /devices': depuisUneHeure } });
  check('carte : « depuis » écrit en toutes lettres', /depuis (\d\d:\d\d|hier)/.test(e.$$('.device').find((c) => c.textContent.includes('Climatiseur')).querySelector('.state-label').textContent));
  e.fermer();

  e = await ouvrir({ page: 'devices', api: { 'GET /devices': parc(dev({ online: false })), 'GET /power': { state: 'dark', darkWhy: 'coupure de courant ou panne du Wi-Fi', since: Date.now() - 60000 } } });
  await fiche(e, 'Climatiseur salle 1');
  check('hors ligne pendant une coupure : la cause est dite', e.texte('#modal').includes('coupure de courant ou panne du Wi-Fi'), e.texte('#modal'));
  e.fermer();

  e = await ouvrir({ page: 'dashboard', stockage: { 'yax.place': JSON.stringify({ building: 'Bâtiment B' }) } });
  await e.jusqua(() => e.$('.kpis'));
  check('tableau de bord : le bâtiment gardé est repris', e.$('select[aria-label="Bâtiment"]').value === 'Bâtiment B' && e.texte('.kpis').includes('2/2'), e.texte('.kpis'));
  propre('tableau de bord par bâtiment', e); e.fermer();

  const cfg = releve('/config'), deux = { ...cfg, sites: [{ id: 'principal', name: 'Siège', main: true, calendar: cfg.calendar, tariffPerKwh: 100 }, { id: 'annexe', name: 'Annexe', calendar: cfg.calendar, tariffPerKwh: 100 }] };
  const credit = ({ params }) => (params.get('site') === 'annexe' ? { active: true, low: true, reading: { kwh: 4.5, at: Date.now() - 3600000 }, credit: null, next: null, tips: [] } : { active: false });
  e = await ouvrir({ page: 'dashboard', api: { 'GET /config': deux, 'GET /recharges/summary': credit } });
  await e.jusqua(() => e.texte().includes('Compteur prépayé'));
  check('crédit bas d\'un autre site : signalé avec son nom', e.texte('.main').includes('Annexe · Compteur prépayé : 4,5 kWh restants'), e.texte('.main'));
  e.fermer();

  e = await ouvrir({ page: 'dashboard', api: { 'GET /devices': parc(marche({ offHoursNow: true })), 'POST /devices/:id/switch': {} } });
  await e.jusqua(() => e.texte('.offline-banner').includes('en marche hors horaires'));
  e.cliquer(e.$$('.offline-banner .btn').find((b) => b.textContent.trim() === "Éteindre l'équipement")); await attendre(20);
  check('bandeau hors horaires : « Éteindre » ouvre la confirmation', e.$$('#modal .coche').length === 1 && coche(e, 'Climatiseur').checked);
  check('bandeau hors horaires : un seul arrêt', egal(await envoyer(e, 'POST /devices/:id/switch'), { on: false }) && e.appel('POST /devices/:id/switch').chemin === '/devices/clim-salle-1/switch');
  propre('bandeau hors horaires', e); e.fermer();
}

if (!partie || partie === 'schedules') {
  const t = () => e.texte('#modal');
  const lien = (x) => x.$$('.table-wrap .nom-lien').find((b) => b.textContent.startsWith('Suit'));
  const suivant = { text: '', next: [{ ts: Date.now() + 3600000, on: false, label: 'planning : fermeture' }] };
  e = await ouvrir({ page: 'schedules', api: { 'GET /devices': parc(dev({ autoOffAt: '23:00' })), 'POST /plannings/preview': suivant, 'POST /devices/:id/settings': {}, 'POST /devices/:id/planning': {} } });
  check('horaires : titre, phrase, bouton', e.texte('.head h1') === 'Horaires et plannings' && e.texte('.head p') === 'Programmez les arrêts des équipements.' && e.texte('.head .btn') === 'Nouveau planning');
  check('horaires : colonnes de la maquette', e.$('.table-wrap thead').textContent === 'PlanningHeure d’arrêtÉquipement');
  check('horaires : planning, arrêt quotidien, prochaine action', e.$$('.table-wrap tbody tr').length === 3 && e.texte('.table-wrap').includes('Suit les horaires du site') && e.texte('.table-wrap').includes('23:00') && e.texte('.table-wrap').includes('Prochaine action'), e.texte('.table-wrap'));
  e.cliquer('.head .btn'); await e.jusqua(() => ouverte(e));
  check('nouveau planning : trois champs, arrêt quotidien à 23:00', e.$$('#modal .field label').map((l) => l.textContent).join('|') === 'Planning|Équipement|Heure d’arrêt' && champ(e, 'Heure').value === '23:00' && bouton(e, 'Créer'));
  check('nouveau planning : les équipements sans planning d\'abord', options(e, '#modal .field:nth-of-type(2) select').findIndex((o) => o.includes('atelier')) === 0 && options(e, '#modal .field:nth-of-type(2) select').at(-1).includes('Climatiseur'));
  await e.jusqua(() => t().includes('Éteindre')); check('aperçu demandé avec l\'heure', e.appel('POST /plannings/preview').corps.autoOffAt === '23:00' && e.appel('POST /plannings/preview').corps.site === 'principal');
  e.remplir(e.$$('#modal select')[1], 'lampe-hall'); e.remplir(champ(e, 'Heure'), '22:30'); await attendre(20);
  check('nouveau planning : arrêt quotidien', egal(await envoyer(e, 'POST /devices/:id/settings'), { autoOffAt: '22:30' }) && e.appel('POST /devices/:id/settings').chemin.includes('lampe-hall')); await e.jusqua(() => !ouverte(e));
  e.cliquer(lien(e)); await e.jusqua(() => e.texte('#modal h2') === 'Planning de la semaine');
  check('planning existant repris', e.$('#modal select').value === 'site' && champ(e, 'Éteindre après').value === '10' && t().includes("L'arrêt quotidien de 23:00"));
  e.remplir(coche(e, 'Allumer aussi'), true); await attendre(20); e.remplir(champ(e, 'Allumer avant'), '20');
  check('horaires du site : corps', egal(await envoyer(e, 'POST /devices/:id/planning'), { planning: { mode: 'site', offAfter: 10, on: true, onBefore: 20 }, copyOffs: false }), e.appel('POST /devices/:id/planning')?.corps);
  await e.jusqua(() => !ouverte(e)); const planning = async (regle) => { e.cliquer(lien(e)); await e.jusqua(() => ouverte(e)); e.remplir('#modal select', regle); await attendre(20); };
  await planning('pauses'); e.remplir('#modal [data-jour="1"] input[type=checkbox]', true); await attendre(20); e.remplir(e.$$('#modal [data-jour="1"] input[type=time]')[0], '12:00'); await attendre(10); e.remplir(e.$$('#modal [data-jour="1"] input[type=time]')[1], '14:00'); await attendre(10); e.remplir(coche(e, 'Copier'), true);
  const pauses = await envoyer(e, 'POST /devices/:id/planning');
  check('arrêts propres : corps', egal(pauses, { planning: { mode: 'site', offAfter: 10, on: false, onBefore: 15, pauses: [[], [['12:00', '14:00']], [], [], [], [], []], pausesOn: true }, copyOffs: true }), pauses);
  await e.jusqua(() => !ouverte(e)); await planning('custom'); e.remplir(coche(e, 'Appliquer'), true);
  const propres = await envoyer(e, 'POST /devices/:id/planning'); check('horaires propres : semaine du site proposée', propres.planning.mode === 'custom' && egal(propres.planning.week, releve('/calendar').week) && propres.planning.on === true && propres.planning.holidays === 'normal', propres);
  await e.jusqua(() => !ouverte(e)); await planning(''); check('planning retiré', egal((await envoyer(e, 'POST /devices/:id/planning')).planning, null)); propre('plannings', e); e.fermer();

  e = await ouvrir({ page: 'schedules', api: { 'POST /plannings/preview': { statut: 400, corps: { error: 'Plages qui se chevauchent' } }, 'POST /devices/:id/planning': { statut: 400, corps: { error: 'Plages qui se chevauchent' } } } });
  e.cliquer(lien(e)); await e.jusqua(() => t().includes('chevauchent')); check('aperçu refusé : raison affichée', t().includes('Plages qui se chevauchent')); await envoyer(e, 'POST /devices/:id/planning'); check('enregistrement refusé : fenêtre gardée', ouverte(e) && e.$('#modal .form-erreur')); e.fermer();

  // Horaires du site, jours fériés, périodes
  const cal = (plus) => ({ ...releve('/calendar'), ...plus });
  const korite = { date: '2027-03-10', name: 'Korité', estimated: true }, vacances = { id: 'p1', name: 'Vacances', from: '2027-08-01', to: '2027-08-31', week: releve('/calendar').week };
  const cfg = { ...releve('/config') }; cfg.calendar = cal({ holidays: [korite], periods: [vacances] }); if (cfg.sites) cfg.sites = cfg.sites.map((s) => ({ ...s, calendar: cfg.calendar }));
  e = await ouvrir({ page: 'schedules', role: 'manager', api: { 'GET /config': cfg, 'POST /settings': cfg, 'POST /calendar/holidays': cal({ holidays: [korite] }), 'DELETE /calendar/holidays/:x': cal({ holidays: [] }), 'POST /calendar/holidays/senegal': cal({ holidays: [korite], added: [korite] }), 'POST /calendar/periods': cal({}), 'POST /calendar/periods/:x': cal({ periods: [vacances] }), 'DELETE /calendar/periods/:x': cal({}) } });
  await e.jusqua(() => e.texte().includes('Ajouter les jours fériés du Sénégal'));
  e.remplir('.main [data-jour="0"] input[type=checkbox]', true); await attendre(20); e.cliquer(bouton(e, 'Enregistrer les horaires', '.main')); await e.jusqua(() => e.appel('POST /settings'));
  check('horaires du site : corps', e.appel('POST /settings').corps.site === 'principal' && e.appel('POST /settings').corps.week[0].length === 1 && Object.keys(e.appel('POST /settings').corps).join() === 'site,week', e.appel('POST /settings').corps);
  await e.jusqua(() => e.texte('#toast').includes('enregistrés')); const annee = e.$('.main select[aria-label="Année"]'); e.remplir(annee, '2027'); await attendre(30);
  e.cliquer(bouton(e, 'Ajouter les jours fériés', '.main')); await e.jusqua(() => e.appel('POST /calendar/holidays/senegal')); check('jours fériés du Sénégal', egal(e.appel('POST /calendar/holidays/senegal').corps, { year: 2027 })); await attendre(40);
  e.cliquer(bouton(e, 'Corriger la date', '.main')); await e.jusqua(() => ouverte(e)); e.remplir('#modal input[type=date]', '2027-03-11'); await envoyer(e, 'POST /calendar/holidays'); await e.jusqua(() => !ouverte(e));
  check('date corrigée : nouvelle date puis retrait de l\'ancienne', egal(e.appel('POST /calendar/holidays').corps, { date: '2027-03-11', name: 'Korité' }) && e.appel('DELETE /calendar/holidays/:x')?.chemin.endsWith('2027-03-10'));
  e.cliquer(bouton(e, 'Ajouter un jour férié', '.main')); await e.jusqua(() => ouverte(e)); e.soumettre(); await attendre(20); check('jour férié : date exigée', e.texte('#modal .form-erreur').includes('Choisissez la date')); e.cliquer(bouton(e, 'Annuler')); await attendre(20);
  e.cliquer(bouton(e, 'Ajouter Ramadan', '.main')); await e.jusqua(() => ouverte(e)); const ram = await envoyer(e, 'POST /calendar/periods'); check('ramadan proposé, dates estimées', ram.name === 'Ramadan 2027' && ram.estimated === true && ram.week.length === 7, ram); propre('calendrier', e); e.fermer();
  e = await ouvrir({ page: 'schedules', api: { 'GET /config': cfg, 'POST /calendar/periods/:x': { statut: 400, corps: { error: 'La fin est avant le début' } }, 'DELETE /calendar/periods/:x': cal({}) } });
  e.cliquer(bouton(e, 'Modifier', '.main')); await e.jusqua(() => ouverte(e)); e.remplir(e.$$('#modal input[type=date]')[1], '2027-07-01'); await envoyer(e, 'POST /calendar/periods/:x'); check('période refusée : raison affichée', e.texte('#modal .form-erreur') === 'La fin est avant le début'); e.cliquer(bouton(e, 'Annuler')); await attendre(20);
  const retraits = () => e.$$('.main .setting-row .btn.danger'); e.cliquer(retraits().at(-1)); await attendre(20); e.cliquer(retraits().at(-1)); await e.jusqua(() => e.appel('DELETE /calendar/periods/:x')); check('période retirée après confirmation', e.appel('DELETE /calendar/periods/:x')?.chemin.endsWith('/p1')); e.fermer();
  e = await ouvrir({ page: 'schedules', api: { 'GET /devices': [], 'GET /sensors': [] } }); check('aucun planning : quoi faire', e.texte('.table-wrap').includes('« Nouveau planning »')); e.cliquer('.head .btn'); await attendre(30); check('nouveau planning sans relais : dit, bouton inactif', t().includes('Aucun équipement avec relais') && bouton(e, 'Créer').disabled); propre('sans planning', e); e.fermer();
  e = await ouvrir({ page: 'schedules', role: 'operator' }); check('opérateur : page fermée', e.texte('.head h1') !== 'Horaires et plannings'); e.fermer();
}

if (!partie || partie === 'devices') {
  // --- Protection contre les arrêts : comptes et délai de l'alerte
  const garde = { on: true, mine: false, allow: ['gest'], idleMin: 45, accounts: [{ username: 'gest', name: 'Awa', roleLabel: 'Gestionnaire de site' }, { username: 'oper', name: 'Modou', roleLabel: 'Opérateur' }] };
  const api = { 'GET /devices': parc(marche({ guarded: true })), 'GET /devices/:id/guard': garde, 'POST /devices/:id/guard': garde };
  e = await ouvrir({ page: 'devices', role: 'admin', api });
  await fiche(e, dev().name); check('fiche : ce qui déclenche l\'alerte est dit', e.texte('#modal').includes('Une alerte part s’il s’éteint, ne répond plus ou ne consomme plus'));
  e.cliquer(bouton(e, 'Régler')); await e.jusqua(() => e.texte('#modal h2') === 'Protection contre les arrêts' && e.$('#modal select'));
  const delai = champ(e, "Alerte s'il ne consomme plus depuis");
  check('délai posé par l\'API gardé, puis les délais proposés', [...delai.options].map((o) => o.textContent.trim()).join('|') === "45 minutes|30 minutes|1 heure|2 heures|4 heures|8 heures|Pas d'alerte" && delai.selectedIndex === 0, [...delai.options].map((o) => o.textContent));
  e.remplir(delai, '240'); e.cliquer(coche(e, 'Modou')); const corps = await envoyer(e, 'POST /devices/:id/guard');
  check('protection : comptes et délai envoyés', egal(corps, { on: true, allow: ['gest', 'oper'], idleMin: 240 }), corps); propre('protection', e); e.fermer();
}

if (!partie || partie === 'sensors') {
  const t = () => e.texte('#modal'), salle = releve('/sensors')[0], hall = releve('/sensors')[1];
  const decouverte = { modules: 2, sensors: [{ addr: 'aa', host: dev().host, name: 'Sonde', kind: 'climate', kindLabel: 'Température', values: { temperature: 24, battery: 90 }, rssi: -60, module: 'Clim' }, { addr: 'bb', host: 'x', name: 'Connu', kindLabel: 'Mouvement', values: {}, module: 'Clim', known: 'Détecteur hall' }], errors: [{ module: 'Lampe', error: 'délai dépassé' }] };
  e = await ouvrir({ page: 'sensors', api: { 'POST /sensors/discover': decouverte, 'POST /sensors': { name: 'Sonde' }, 'POST /sensors/:id/settings': { name: 'Salle' }, 'DELETE /sensors/:id': { ok: true } } });
  check('capteurs : titre, phrase, cartes', e.texte('.head h1') === 'Capteurs' && e.texte('.head p') === 'Mesures et disponibilité des capteurs' && !e.$('.head .btn') && e.$$('.device').length === 2 && e.texte('.devices-grid').includes('°C'));
  await fiche(e, salle.name); check('fiche d\'un capteur : mesures, signal, module', ['Température', 'Humidité', 'Pile', 'Signal', 'Dernière mesure', 'Seuils d’alerte', 'relayé par'].every((x) => t().includes(x)) && e.$$('#modal .courbe').length === 2, t());
  e.cliquer(bouton(e, '7 jours')); await e.jusqua(() => e.appels.some((a) => a.recherche === '?hours=168')); check('fiche d\'un capteur : 7 jours par heure', t().includes('par tranche de 1 h'));
  e.cliquer(bouton(e, 'Modifier')); await e.jusqua(() => t().includes('Modifier le capteur')); e.remplir(champ(e, 'Au-dessus'), '28,5');
  const r = await envoyer(e, 'POST /sensors/:id/settings'); check('seuils : corps', egal(r, { name: salle.name, building: salle.building, room: salle.room, tempMin: null, tempMax: '28,5' }), r); await e.jusqua(() => !ouverte(e));
  await fiche(e, hall.name); check('détecteur de mouvement : ni température ni seuil', t().includes('Luminosité') && !t().includes('Seuils')); e.cliquer(bouton(e, 'Retirer')); await attendre(20); e.cliquer(bouton(e, 'Confirmer')); await e.jusqua(() => !ouverte(e)); check('capteur retiré après confirmation', e.appel('DELETE /sensors/:id')?.chemin.endsWith(hall.id));
  e.cliquer(bouton(e, 'Ajouter un capteur', '.main')); await e.jusqua(() => e.$('#modal .site-row')); e.soumettre(); await attendre(20); check('ajout d\'un capteur : choix exigé', e.texte('#modal .form-erreur').includes('Choisissez un capteur') && t().includes('Lampe : délai dépassé') && e.$$('#modal .site-row .btn').length === 1);
  e.cliquer(bouton(e, 'Choisir')); await attendre(20); const c = await envoyer(e, 'POST /sensors'); check('ajout d\'un capteur : nom et lieu proposés', egal(c, { addr: 'aa', host: dev().host, name: 'Sonde', building: 'Bâtiment A', room: 'Salle 1' }), c); propre('capteurs', e); e.fermer();
  e = await ouvrir({ page: 'sensors', role: 'manager', api: { 'GET /sensors': [{ ...salle, state: 'silent', online: false }] } }); check('capteur silencieux', e.texte('.device').includes('Aucune nouvelle') && !bouton(e, 'Ajouter un capteur', '.main')); await fiche(e, salle.name); check('capteur silencieux : quoi vérifier, pas de retrait', t().includes('Pile vide') && !bouton(e, 'Retirer') && bouton(e, 'Modifier')); e.fermer();
  e = await ouvrir({ page: 'sensors', api: { 'GET /sensors': [], 'POST /sensors/discover': { statut: 500, corps: { error: 'Lecture impossible' } } } }); check('aucun capteur', e.texte('.main .empty') === 'Aucun capteur sur ce site.'); e.cliquer(bouton(e, 'Ajouter un capteur', '.main')); await e.jusqua(() => t().includes('Lecture impossible')); check('recherche en échec : dite, nouvel essai possible', bouton(e, 'Rechercher de nouveau')); e.fermer();
  e = await ouvrir({ app: 'supervision', page: 'sensors', ui: 'business' }); check('supervision : tableau des capteurs sans action', e.$$('.table-wrap tbody tr').length === 2 && !e.$('.table-wrap thead').textContent.includes('Action')); await fiche(e, salle.name); check('supervision : fiche sans module, signal ni réglage', !/relayé|Signal|dBm/.test(t()) && !bouton(e, 'Modifier')); propre('capteurs, supervision', e); e.fermer();
}
fin();
