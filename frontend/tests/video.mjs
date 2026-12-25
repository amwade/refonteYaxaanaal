// Vidéosurveillance : page, fenêtres et reconnaissance. Chaque action (requête et corps exacts), refus affichés, droits, états vides.
// Usage : node tests/outils/construire.mjs client supervision && node tests/video.mjs
import { attendre, check, compte, fin, ouvrir as ouvrirEcran, releve } from './outils/ecran.mjs';

const cam = (n, o = {}) => ({ id: `cam-${n}`, name: `Caméra ${n}`, room: n === 1 ? 'Hall' : '', site: 'principal', host: `10.0.0.${n}`, username: 'admin', manufacturer: 'Demo', model: `X${n}`, firmware: '1.2', method: 'onvif', onvifPort: 80, rtspPort: 554,
  streams: [{ name: 'principal', width: 1920, height: 1080, encoding: 'H264' }, { name: 'secondaire', width: 640, height: 360, encoding: 'H264' }], rtspUrl: `rtsp://admin@10.0.0.${n}:554/1`, webUrl: `http://10.0.0.${n}`,
  hasSnapshot: true, hasSubStream: true, live: true, online: true, lastSeen: Date.now(), lastError: null, snapshotPausedUntil: null, notes: [], relays: [], controls: { driver: null, pan: false, zoom: false, image: true }, ...o });
const reduite = ({ host, username, rtspUrl, webUrl, controls, ...c }) => c; // vue de la supervision (frontCamera)
const PTZ = { controls: { driver: 'onvif', pan: true, zoom: true, image: true } };
const image = () => new Response(new Uint8Array([1]), { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
const etatReco = (o = {}) => ({ moteur: { installe: true, erreur: null, images: 10, ms: 200, cycle: 4000 }, actif: true, joursGardes: 30, alertes: { personne: false, animal: false, inconnu: false }, envoi: true,
  cameras: [1, 2].map((n) => ({ id: `cam-${n}`, name: `Caméra ${n}`, image: n === 1, online: true, choix: { personne: n === 1, animal: false, vehicule: false, plaque: false }, derniere: null, erreur: null })), vehicules: [{ id: 'v1', plaque: 'DK1234AB', libelle: 'Service' }], ...o });
const vues = (o = {}) => ({ total: 2, suite: false, events: [{ id: 'e2', cam: 'cam-1', nom: 'Caméra 1', genre: 'plaque', nombre: 1, objets: [], plaque: 'DK9999ZZ', connu: false, hors: true, ts: Date.now() - 1000, image: true, boites: [[0.1, 0.2, 0.3, 0.4]] }, { id: 'e1', cam: 'cam-1', nom: 'Caméra 1', genre: 'personne', nombre: 2, objets: ['personne'], ts: Date.now() - 2000, image: true, boites: [] }], ...o });
const TROUVE = (cameras, o = {}) => ({ cameras, networks: ['10.0.0.0/24'], swept: [], scanned: 0, savedNetworks: '', ...o });
const vue = (n, o = {}) => ({ address: `10.0.0.${n}`, ip: `10.0.0.${n}`, brand: 'Demo', model: `X${n}`, via: ['ONVIF'], onvif: true, onLan: true, activated: true, known: null, mac: '', ...o });

const ouvrir = ({ cams = [cam(1), cam(2)], video = { installed: true, running: false, error: null }, api = {}, ...o } = {}) => ouvrirEcran({ page: 'cameras', ...o, api: {
  'GET /cameras': o.app === 'supervision' ? cams.map(reduite) : cams, 'GET /video': video, 'GET /cameras/:id/snapshot': image, 'GET /detection': etatReco(), 'GET /detection/events': vues(), 'GET /boxes': [], ...api } });
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const champ = (e, l) => { const x = e.$$('#modal .field label').find((y) => y.textContent.trim().startsWith(l)); if (!x) throw new Error(`Champ absent : ${l}`); return e.doc.getElementById(x.getAttribute('for')); };
const bouton = (e, t, dans = '#modal') => e.$$(`${dans} .btn, ${dans} .segment`).find((b) => b.textContent.trim().startsWith(t));
const nb = (e, cle) => e.appels.filter((a) => a.cle === cle).length;
const faire = async (e, cle, action) => { const n = nb(e, cle); action(); await e.jusqua(() => nb(e, cle) > n); await attendre(40); return e.appel(cle)?.corps; };
const details = async (e, i = 0) => { e.cliquer(e.$$('.site-row .btn').filter((b) => b.textContent.trim() === 'Détails')[i]); await attendre(40); };
const propre = (nom, e) => { check(`${nom} : aucune erreur`, !e.erreurs.length, e.erreurs); e.fermer(); };
const pointe = (e, el, type) => el.dispatchEvent(new e.win.MouseEvent(type, { bubbles: true, cancelable: true }));
let e;

// --- Page
e = await ouvrir();
await e.jusqua(() => e.$$('.vid-carte').length === 2 && e.$('.camera img'));
check('page : titre de la maquette et nombre réel de caméras', e.texte('.head h1') === 'Vidéosurveillance' && e.texte('.head p') === 'Mur de caméras · 2 caméras en ligne sur 2.', e.texte('.head p'));
check('page : vignettes de la maquette, numéro, nom, protocole, Détails', e.$$('.security-grid > .panel .camera').length === 2 && e.texte('.security-grid .camera-tag').startsWith('CAM 01') && e.texte('.security-grid .site-row').includes('Caméra 1Hall · ONVIF') && !/Demo X1/.test(e.texte()), e.texte('.security-grid'));
check('page : les vignettes viennent en premier', e.$('.head').nextElementSibling.className === 'security-grid');
check('peu de caméras : pas de champ de recherche', !e.$('input[aria-label="Rechercher une caméra"]'));
{
  const modele = releve('/cameras')[0];
  const cinq = [1, 2, 3, 4, 5].map((n) => ({ ...modele, id: `cam${n}`, name: `Caméra ${n}`, room: n === 5 ? 'Parking' : 'Hall' }));
  const f = await ouvrir({ page: 'cameras', api: { 'GET /cameras': cinq } });
  await f.jusqua(() => f.$$('.security-grid > .panel').length === 5);
  f.remplir('input[aria-label="Rechercher une caméra"]', 'parking'); await attendre(20);
  check('recherche de caméra par pièce', f.$$('.security-grid > .panel').length === 1 && f.texte('.security-grid').includes('Caméra 5'), f.texte('.security-grid'));
  f.remplir('input[aria-label="Rechercher une caméra"]', 'zzz'); await attendre(20);
  check('recherche de caméra sans résultat : dit', f.texte('.main').includes('Aucune caméra ne correspond à la recherche.'));
  f.fermer();
}
check('page : mur et ajout', e.$('.head a[href="/mur-cameras"]') && bouton(e, 'Ajouter une caméra', '.head'));
check('aucune marque de simulation', !/simulation|fictif/i.test(e.texte()));
check('service vidéo arrêté : dit, sans choix d\'affichage', e.texte().includes('Vidéo en direct indisponible') && !bouton(e, 'Images fixes', '.main'));
propre('page', e);

e = await ouvrir({ video: { installed: true, running: true, error: null } });
e.cliquer(bouton(e, 'Images fixes', '.main')); await attendre(20);
check('images fixes : choix gardé sur le poste, même clé', e.win.localStorage.getItem('yax.camMode') === 'snap' && bouton(e, 'Images fixes', '.main').getAttribute('aria-pressed') === 'true');
e.fermer();

e = await ouvrir({ cams: [] });
check('aucune caméra : dit quoi faire', e.texte('.main .empty').includes('Aucune caméra sur ce site. « Ajouter une caméra »') && !e.$('.head a[href="/mur-cameras"]'));
e.fermer();
e = await ouvrir({ cams: [cam(1, { online: false, lastError: 'Ne répond pas' }), cam(2, { snapshotPausedUntil: Date.now() + 200000 }), cam(3, { restricted: true, live: false, hasSnapshot: false, streams: [], method: undefined, host: undefined })] });
await attendre(600);
check('hors ligne : dit, aucune image demandée', e.$$('.camera')[0].textContent.includes('Hors ligne depuis') && !e.appels.some((a) => a.chemin.startsWith('/cameras/cam-1/')));
check('en pause : aucune demande à la caméra', e.$$('.camera')[1].textContent.includes('Mot de passe refusé') && !e.appels.some((a) => a.chemin.startsWith('/cameras/cam-2/')), e.$$('.camera')[1].textContent);
await details(e, 1);
check('en pause : la fiche dit jusqu\'à quand', e.texte('#modal').includes("image et vidéo suspendues jusqu'à"));
e.cliquer(bouton(e, 'Réglages d')); await attendre(40);
check('en pause : réglages d\'image non demandés', e.texte('#modal').includes("n'est plus interrogée") && !e.appels.some((a) => a.chemin.startsWith('/cameras/cam-2/')));
e.cliquer(bouton(e, 'Fermer')); await attendre(20); await details(e, 2);
check('contenu non autorisé : l\'état seulement, aucune commande', e.texte('#modal').includes("seul l'état est visible") && e.$$('#modal .btn').map((b) => b.textContent.trim()).join('|') === 'Fermer', e.texte('#modal'));
propre('états', e);

// --- Vue agrandie
const sortie = (o = {}) => ({ token: 'r1', name: 'Projecteur', mode: 'Bistable', delay: 1, active: null, ...o });
e = await ouvrir({ cams: [cam(1, { relays: [sortie()] }), cam(2)], api: { 'POST /cameras/:id/relays/:jeton': { ok: true }, 'POST /cameras/:id/relays': { relays: [] } } });
await details(e);
check('vue : connexion, flux et lien pour l\'administrateur', ['10.0.0.1', 'ONVIF, port 80', 'identifiant admin', '2 flux : 1920×1080 H264, 640×360 H264', 'rtsp://admin@10.0.0.1:554/1', 'Interface de la caméra'].every((t) => e.texte('#modal').includes(t)), e.texte('#modal'));
check('vue : état de la sortie dit inconnu', e.texte('#modal').includes('État inconnu : pas encore commandée'));
check('sortie : commande exacte', egal(await faire(e, 'POST /cameras/:id/relays/:jeton', () => e.cliquer('#modal .switch')), { active: true }) && e.appel('POST /cameras/:id/relays/:jeton').chemin === '/cameras/cam-1/relays/r1');
e.cliquer(bouton(e, 'Copier le lien')); await attendre(30);
check('lien : sélectionné quand le presse-papiers est absent', e.texte('#toast').startsWith('Lien'));
e.cliquer(bouton(e, 'Fermer')); await attendre(20); await details(e, 1);
await faire(e, 'POST /cameras/:id/relays', () => e.cliquer(bouton(e, 'Rechercher les sorties')));
check('recherche des sorties : résultat dit', e.texte('#toast') === 'Cette caméra ne déclare aucune sortie relais', e.texte('#toast'));
propre('vue agrandie', e);
e = await ouvrir({ cams: [cam(1, { relays: [sortie({ active: true })] })], api: { 'POST /cameras/:id/relays/:jeton': { statut: 502, corps: { error: 'La caméra ne répond pas' } } } });
await details(e);
check('sortie activée : la commande est l\'arrêt, le refus est affiché', egal(await faire(e, 'POST /cameras/:id/relays/:jeton', () => e.cliquer('#modal .switch')), { active: false }) && e.texte('#toast') === 'La caméra ne répond pas' && nb(e, 'POST /cameras/:id/relays/:jeton') === 1);
e.fermer();

// --- Fiche
e = await ouvrir({ api: { 'POST /cameras/:id/settings': ({ corps }) => ({ ...cam(1), ...corps }), 'DELETE /cameras/:id': { ok: true } } });
await details(e); e.cliquer(bouton(e, 'Modifier')); await attendre(30);
champ(e, 'Nom').value = 'Portail'; e.remplir(champ(e, 'Nom'), ' Portail '); e.remplir(champ(e, 'Espace'), 'Cour');
check('fiche : nom et espace', egal(await faire(e, 'POST /cameras/:id/settings', () => e.soumettre()), { name: 'Portail', room: 'Cour' }) && !e.$('#modal[open]'), e.appel('POST /cameras/:id/settings')?.corps);
await details(e); e.cliquer(bouton(e, 'Modifier')); await attendre(30);
e.remplir(champ(e, 'Nom'), ''); e.soumettre(); await attendre(30);
check('fiche : nom vide refusé sans envoi', e.texte('#modal .form-erreur') === 'Donnez un nom à la caméra.' && nb(e, 'POST /cameras/:id/settings') === 1);
e.cliquer(bouton(e, 'Retirer')); await attendre(20);
check('retrait : une confirmation d\'abord', !nb(e, 'DELETE /cameras/:id') && bouton(e, 'Confirmer le retrait'));
await faire(e, 'DELETE /cameras/:id', () => e.cliquer(bouton(e, 'Confirmer le retrait')));
check('retrait : envoyé, dit', e.appel('DELETE /cameras/:id').chemin === '/cameras/cam-1' && e.texte('#toast').startsWith('Caméra Caméra 1 retirée'));
propre('fiche', e);
const cfg = releve('/config'), deux = { ...cfg, sites: [...cfg.sites, { ...cfg.sites[0], id: 'annexe', name: 'Annexe', main: false }] };
e = await ouvrir({ api: { 'GET /config': deux, 'POST /cameras/:id/settings': ({ corps }) => ({ ...cam(1), ...corps }) } });
await details(e); e.cliquer(bouton(e, 'Modifier')); await attendre(30); e.remplir(champ(e, 'Site'), 'annexe');
check('fiche : site quand il y en a plusieurs', (await faire(e, 'POST /cameras/:id/settings', () => e.soumettre()))?.site === 'annexe');
e.fermer();

// --- Réglages d'image
const regl = (o = {}) => ({ niveaux: [{ key: 'brightness', value: 50, min: 0, max: 100 }, { key: 'contrast', value: 40, min: 0, max: 100 }], irCut: { value: 'AUTO', modes: ['AUTO', 'ON', 'OFF'] }, avant: null, ...o });
e = await ouvrir({ page: 'cameras/cam-1', api: { 'GET /cameras/:id/image': regl(), 'POST /cameras/:id/image': ({ corps }) => regl({ niveaux: [{ key: 'brightness', value: corps.brightness ?? 50, min: 0, max: 100 }, { key: 'contrast', value: 40, min: 0, max: 100 }], avant: { brightness: 50 } }), 'POST /cameras/:id/image/restore': regl() } });
await e.jusqua(() => e.$('#modal input[type=range]'));
check('#cameras/<id> : réglages d\'image de cette caméra', e.texte('#modal h2') === "Réglages d'image" && e.texte('#modal > div > p') === 'Caméra 1' && e.appel('GET /cameras/:id/image').chemin === '/cameras/cam-1/image', e.texte('#modal'));
check('image : rien à appliquer au départ', bouton(e, 'Appliquer').disabled);
e.remplir(champ(e, 'Luminosité'), '60'); await attendre(20);
check('image : seule la valeur changée part', egal(await faire(e, 'POST /cameras/:id/image', () => e.soumettre()), { brightness: 60 }) && e.$('#modal[open]'), e.appel('POST /cameras/:id/image')?.corps);
e.remplir(champ(e, 'Jour ou nuit'), 'OFF'); await attendre(20);
check('image : mode nuit', egal(await faire(e, 'POST /cameras/:id/image', () => e.soumettre()), { irCut: 'OFF' }));
await faire(e, 'POST /cameras/:id/image/restore', () => e.cliquer(bouton(e, 'Rétablir les anciens réglages')));
check('image : anciens réglages rétablis', e.texte('#toast') === 'Anciens réglages rétablis' && !bouton(e, 'Rétablir'));
propre("réglages d'image", e);
e = await ouvrir({ page: 'cameras/cam-1', api: { 'GET /cameras/:id/image': { statut: 502, corps: { error: "Cette caméra ne propose aucun réglage d'image" } } } });
await e.jusqua(() => e.texte('#modal').includes('ne propose aucun'));
check('image : refus de la caméra affiché, aucun nouvel essai seul', bouton(e, 'Réessayer') && nb(e, 'GET /cameras/:id/image') === 1);
e.fermer();
e = await ouvrir({ page: 'cameras/cam-1', role: 'operator' }); await attendre(60);
check('#cameras/<id> pour un opérateur : la vue, pas les réglages', e.texte('#modal h2') === 'Caméra 1' && !nb(e, 'GET /cameras/:id/image'));
e.fermer();

// --- Contrôle
let places = [{ id: '1', name: 'Portail' }];
e = await ouvrir({ cams: [cam(1, PTZ)], role: 'manager', api: { 'POST /cameras/:id/ptz': { ok: true }, 'GET /cameras/:id/presets': () => places, 'POST /cameras/:id/presets': ({ corps }) => (places = [...places, { id: '2', name: corps.name }]), 'POST /cameras/:id/presets/:n/goto': { ok: true }, 'DELETE /cameras/:id/presets/:n': () => (places = places.slice(1)) } });
await details(e); e.cliquer(bouton(e, 'Contrôler')); await e.jusqua(() => e.texte('#modal').includes('Portail'));
pointe(e, e.$('[data-sens="haut"]'), 'pointerdown'); await attendre(900);
const ordres = e.appels.filter((a) => a.cle === 'POST /cameras/:id/ptz').map((a) => a.corps);
check('orientation : ordre redit tant que le bouton est tenu', ordres.length >= 2 && ordres.length <= 3 && ordres.every((c) => egal(c, { pan: 0, tilt: 0.5, zoom: 0 })), ordres);
pointe(e, e.win.document.body, 'pointerup'); await attendre(500);
check('orientation : un seul arrêt au relâchement', nb(e, 'POST /cameras/:id/ptz') === ordres.length + 1 && egal(e.appel('POST /cameras/:id/ptz').corps, { pan: 0, tilt: 0, zoom: 0 }));
e.remplir(champ(e, 'Vitesse'), 1); await attendre(20);
e.doc.body.dispatchEvent(new e.win.KeyboardEvent('keydown', { key: '-', bubbles: true })); await attendre(30);
check('clavier : zoom arrière à la vitesse choisie', egal(e.appel('POST /cameras/:id/ptz').corps, { pan: 0, tilt: 0, zoom: -1 }), e.appel('POST /cameras/:id/ptz').corps);
e.cliquer(bouton(e, 'Fermer')); await attendre(40);
check('fenêtre fermée pendant un mouvement : arrêt envoyé', egal(e.appel('POST /cameras/:id/ptz').corps, { pan: 0, tilt: 0, zoom: 0 }));
await details(e); e.cliquer(bouton(e, 'Contrôler')); await e.jusqua(() => bouton(e, 'Aller'));
await faire(e, 'POST /cameras/:id/presets/:n/goto', () => e.cliquer(bouton(e, 'Aller')));
check('position : aller', e.appel('POST /cameras/:id/presets/:n/goto').chemin === '/cameras/cam-1/presets/1/goto');
e.remplir(champ(e, 'Nom de la position'), 'Parking');
check('position : enregistrée sous son nom', egal(await faire(e, 'POST /cameras/:id/presets', () => e.soumettre('#modal .vid-controle form')), { name: 'Parking' }) && e.texte('#modal').includes('Parking'));
e.cliquer(bouton(e, 'Effacer')); await attendre(20);
await faire(e, 'DELETE /cameras/:id/presets/:n', () => e.cliquer(bouton(e, 'Confirmer')));
check('position : effacée après confirmation', !e.texte('#modal').includes('Portail') && e.texte('#modal').includes('Parking'));
await faire(e, 'GET /cameras/:id/snapshot', () => e.cliquer(bouton(e, 'Photo'))); await attendre(40);
check('photo : téléchargée', e.texte('#toast').startsWith('Photo téléchargée : cam-1-'), e.texte('#toast'));
check('gestionnaire : pas de relecture des capacités', !bouton(e, 'Relire les capacités'));
propre('contrôle', e);
e = await ouvrir({ cams: [cam(1, PTZ)], api: { 'GET /cameras/:id/presets': [], 'POST /cameras/:id/ptz': { statut: 423, corps: { error: 'Compte en pause' } }, 'POST /cameras/:id/controls': cam(1) } });
await details(e); e.cliquer(bouton(e, 'Contrôler')); await attendre(60);
pointe(e, e.$('[data-sens="gauche"]'), 'pointerdown'); await attendre(900);
check('orientation refusée : message, un arrêt, plus aucun ordre', e.texte('#modal .form-erreur') === 'Compte en pause' && nb(e, 'POST /cameras/:id/ptz') === 2, nb(e, 'POST /cameras/:id/ptz'));
await faire(e, 'POST /cameras/:id/controls', () => e.cliquer(bouton(e, 'Relire les capacités')));
check('capacités relues', e.appel('POST /cameras/:id/controls').chemin === '/cameras/cam-1/controls');
e.fermer();
e = await ouvrir({ cams: [cam(1)] }); await details(e); e.cliquer(bouton(e, 'Contrôler')); await attendre(40);
check('caméra fixe : dit, aucune position demandée', e.texte('#modal').includes('Caméra fixe : ni orientation ni zoom commandable.') && !nb(e, 'GET /cameras/:id/presets') && !e.$('[data-sens]'));
e.fermer();

// --- Ajout
const ajout = async (o) => { const x = await ouvrir(o); x.cliquer(bouton(x, 'Ajouter une caméra', '.head')); await x.jusqua(() => /trouvée|répondu/.test(x.texte('#modal .recherche [role=status]'))); return x; };
const cocher = async (x, i, v = true) => { x.remplir(x.$$('#modal .recherche .vid-coche input')[i], v); await attendre(10); };
const NOUVELLE = ({ corps }) => ({ ...cam(9), id: `n-${corps.host}`, name: corps.name || 'Demo', host: corps.host });
e = await ajout({ api: { 'POST /cameras/discover': TROUVE([vue(1, { known: { id: 'cam-1', name: 'Caméra 1' } }), vue(5, { activated: false, webUrl: 'http://10.0.0.5' }), vue(6, { onLan: false, hint: 'Hors du réseau.' }), vue(11), vue(12, { onvif: false })]), 'POST /cameras': NOUVELLE } });
check('recherche lancée à l\'ouverture, sans réseau ni identifiant', egal(e.appel('POST /cameras/discover').corps, {}));
check('recherche : résultats dits, ajoutables d\'abord', e.texte('#modal .recherche [role=status]') === '5 caméras trouvées · réseau de la passerelle : 10.0.0.0/24' && e.$$('#modal .recherche .site-row')[0].textContent.includes('10.0.0.11') && e.$$('#modal .vid-coche').length === 2, e.texte('#modal .recherche'));
check('recherche : déjà ajoutée, non activée, hors du réseau, sans ONVIF', ['Déjà ajoutée : Caméra 1', 'Caméra non activée', 'Hors du réseau.', 'Pas de réponse ONVIF'].every((t) => e.texte('#modal .recherche').includes(t)) && bouton(e, 'Activer').getAttribute('href') === 'http://10.0.0.5');
await cocher(e, 0);
check('une cochée : adresse remplie', champ(e, 'Adresse IP').value === '10.0.0.11');
e.remplir(champ(e, 'Mot de passe'), 'secret'); e.remplir(champ(e, 'Nom'), 'Portail');
check('ajout simple : corps exact', egal(await faire(e, 'POST /cameras', () => e.soumettre()), { host: '10.0.0.11', username: 'admin', password: 'secret', name: 'Portail', room: '' }) && !e.$('#modal[open]') && e.texte('#toast') === 'Caméra Portail ajoutée · ONVIF · 2 flux', e.appel('POST /cameras')?.corps);
propre('ajout simple', e);

e = await ajout({ api: { 'POST /cameras/discover': ({ corps }) => TROUVE([], { savedNetworks: corps.networks || '' }), 'POST /cameras': { statut: 502, corps: { error: 'Identifiant ou mot de passe refusé', reason: 'auth' } } } });
e.soumettre(); await attendre(30);
check('sans adresse : rien n\'est envoyé', e.texte('#modal .form-erreur').includes('saisissez son adresse IP') && !nb(e, 'POST /cameras'));
e.remplir('#modal details input', '10.9.0.0/24');
check('autres réseaux : envoyés seulement si modifiés', egal(await faire(e, 'POST /cameras/discover', () => e.cliquer(bouton(e, 'Rechercher de nouveau'))), { networks: '10.9.0.0/24' }) && egal(await faire(e, 'POST /cameras/discover', () => e.cliquer(bouton(e, 'Rechercher de nouveau'))), {}));
e.remplir(champ(e, 'Adresse IP'), '10.0.0.40'); await faire(e, 'POST /cameras', () => e.soumettre()); await attendre(600);
check('ajout refusé : message, un seul essai', e.texte('#modal .form-erreur') === 'Identifiant ou mot de passe refusé' && nb(e, 'POST /cameras') === 1 && e.$('#modal[open]'));
propre('ajout refusé', e);

e = await ajout({ api: { 'POST /cameras/discover': TROUVE([vue(11, { refusedAt: Date.now() - 60000 }), vue(12), vue(13)]), 'POST /cameras': { statut: 502, corps: { error: 'Identifiant ou mot de passe refusé', reason: 'auth' } } } });
e.cliquer(bouton(e, 'Tout sélectionner (3)')); await attendre(20);
check('trois cochées : ajout groupé', bouton(e, 'Ajouter les 3 caméras') && e.texte('#modal').includes("essayés sur une seule caméra"));
e.soumettre(); await e.jusqua(() => e.texte('#modal').includes('Non essayée')); await attendre(300);
check('groupe : arrêt au premier refus, une seule caméra contactée', nb(e, 'POST /cameras') === 1 && e.appel('POST /cameras').corps.host === '10.0.0.12', e.appels.filter((a) => a.cle === 'POST /cameras').map((a) => a.corps.host));
check('groupe : les autres sont dites non essayées et restent cochées', e.texte('#modal').split('Non essayée : identifiants refusés par 10.0.0.12').length === 3 && e.$$('#modal .vid-coche input').filter((c) => c.checked).length === 3 && e.texte('#modal').includes('0 ajoutée · 1 en échec · 2 non essayées.'), e.texte('#modal'));
propre('groupe refusé', e);

let vol = 0, max = 0;
e = await ajout({ cams: [cam(1, { name: 'Caméra 11' })], api: { 'POST /cameras/discover': TROUVE([11, 12, 13, 14, 15].map((n) => vue(n))), 'POST /cameras': async (x) => { vol++; max = Math.max(max, vol); await attendre(30); vol--; return x.corps.host.endsWith('.13') ? { statut: 409, corps: { error: 'Cette caméra est déjà enregistrée : Cour', reason: 'duplicate' } } : NOUVELLE(x); } } });
e.cliquer(bouton(e, 'Tout sélectionner (5)')); await attendre(20); e.remplir(champ(e, 'Mot de passe'), 'secret'); e.remplir(champ(e, 'Espace'), 'Cour');
e.soumettre(); await attendre(10);
check('groupe en cours : ni Échap ni clic à côté', (e.$('#modal').dispatchEvent(new e.win.Event('cancel', { cancelable: true })), e.$('#modal[open]')) && bouton(e, 'Arrêter'));
await e.jusqua(() => !e.$('#modal[open]'));
const envois = e.appels.filter((a) => a.cle === 'POST /cameras').map((a) => a.corps);
check('groupe : une requête par caméra, corps exact, nom libre', envois.length === 5 && egal(envois[0], { username: 'admin', password: 'secret', room: 'Cour', batch: true, host: '10.0.0.11', name: 'Caméra 0.11' }) && envois[1].name === 'Caméra 12', envois[0]);
check('groupe : trois à la fois au plus après le premier accepté', max === 3, max);
check('groupe : bilan', e.texte('#toast') === '4 caméras ajoutées. Renommez-les avec « Modifier ».', e.texte('#toast'));
propre('groupe accepté', e);

e = await ajout({ api: { 'POST /cameras/discover': TROUVE([11, 12, 13].map((n) => vue(n))), 'POST /cameras': async (x) => { await attendre(60); return NOUVELLE(x); } } });
e.cliquer(bouton(e, 'Tout sélectionner')); await attendre(20); e.soumettre(); await attendre(20); e.cliquer(bouton(e, 'Arrêter'));
await e.jusqua(() => e.texte('#modal').includes('Non essayée : ajout arrêté'));
check('groupe arrêté à la demande : les suivantes ne partent pas', nb(e, 'POST /cameras') === 1);
e.fermer();

e = await ajout({ api: { 'GET /boxes': [{ id: 'b1', name: 'Dépôt', connected: true }], 'POST /cameras/discover': TROUVE([vue(11)]), 'POST /boxes/:id/scan': TROUVE([vue(21)]), 'POST /cameras': NOUVELLE } });
await cocher(e, 0);
check('boîtier : recherche sur son réseau', egal(await faire(e, 'POST /boxes/:id/scan', () => e.remplir(champ(e, 'La caméra est sur'), 'b1')), { kind: 'cameras' }) && champ(e, 'Adresse IP').value === '' && e.texte('#modal .recherche').includes('10.0.0.21'));
await cocher(e, 0);
check('boîtier : envoyé à l\'ajout', (await faire(e, 'POST /cameras', () => e.soumettre()))?.via === 'b1');
propre('boîtier', e);
e = await ouvrir({ hosted: true }); e.cliquer(bouton(e, 'Ajouter une caméra', '.head')); await attendre(60);
check('serveur en ligne sans boîtier : ni recherche ni ajout', !nb(e, 'POST /cameras/discover') && bouton(e, 'Détecter et ajouter').disabled && e.texte('#modal').includes("Ajoutez d'abord un boîtier de site"));
e.fermer();

// --- Reconnaissance
const onglet = async (x, t) => { x.cliquer(bouton(x, t, '.main .section-head')); await attendre(60); };
e = await ouvrir({ api: { 'GET /detection/events': ({ params }) => (params.get('avant') ? vues({ events: [{ ...vues().events[1], id: 'e0' }] }) : params.get('plaque') ? { total: 0, events: [], suite: false } : vues({ total: 61, suite: true })), 'DELETE /detection/events': { effacees: 2 } } });
await e.jusqua(() => e.$$('.vid-carte').length === 2);
check('détections : titres, plaque inconnue, hors horaires, conservation', ['DK9999ZZ', 'Plaque non enregistrée', 'Hors horaires', '2 personnes', '61 détections, conservées 30 jours.'].every((t) => e.texte().includes(t)), e.texte());
e.cliquer(bouton(e, 'Voir les plus anciennes', '.main')); await e.jusqua(() => e.$$('.vid-carte').length === 3);
check('détections : page suivante par « avant »', /avant=\d+/.test(e.appel('GET /detection/events').recherche) && e.$$('.vid-carte').length === 3);
e.cliquer('.vid-carte'); await attendre(30);
check('détection agrandie, avec son cadre', e.$('#modal .vid-detection img').getAttribute('src') === '/api/detection/events/e2/image' && e.$('#modal .vid-detection span').style.left === '10%');
e.cliquer(bouton(e, 'Fermer')); await attendre(20);
e.cliquer(bouton(e, 'Effacer toutes', '.main')); await attendre(20); await faire(e, 'DELETE /detection/events', () => e.cliquer(bouton(e, 'Confirmer : tout effacer', '.main')));
check('détections effacées après confirmation', e.texte('#toast') === '2 détections effacées', e.texte('#toast'));
e.remplir('.main .filterbar input', 'DK 1'); await e.jusqua(() => e.texte().includes('Aucune détection pour ce filtre.'));
check('détections : filtre par plaque', e.appel('GET /detection/events').recherche.includes('plaque=DK+1') && e.texte().includes('Aucune détection pour ce filtre.'));
e.remplir('.main .filterbar select[aria-label="Caméra"]', 'cam-2'); await attendre(40);
check('détections : filtre par caméra', e.appel('GET /detection/events').recherche.includes('camera=cam-2'));
propre('détections', e);

e = await ouvrir({ role: 'manager', api: { 'POST /detection/vehicles': ({ corps }) => (corps.plaque === 'X' ? { statut: 400, corps: { error: 'Plaque trop courte' } } : [...etatReco().vehicules, { id: 'v2', ...corps }]), 'DELETE /detection/vehicles/:id': [], 'POST /detection': ({ corps }) => (corps.joursGardes ? { statut: 400, corps: { error: 'Durée refusée' } } : etatReco(corps.actif === false ? { actif: false } : {})) } });
await onglet(e, 'Véhicules autorisés'); await e.jusqua(() => e.texte().includes('DK1234AB'));
const saisie = (v, l) => { const [a, b] = e.$$('.vid-vehicule input'); e.remplir(a, v); e.remplir(b, l); };
saisie('AA 1 BB', 'Livraison');
check('véhicule ajouté', egal(await faire(e, 'POST /detection/vehicles', () => e.soumettre('.vid-vehicule')), { plaque: 'AA 1 BB', libelle: 'Livraison' }) && e.texte().includes('Livraison') && !e.$('.vid-vehicule input').value);
saisie('X', ''); await faire(e, 'POST /detection/vehicles', () => e.soumettre('.vid-vehicule'));
check('véhicule refusé : message, saisie gardée', e.texte('.main .form-erreur') === 'Plaque trop courte' && e.$('.vid-vehicule input').value === 'X');
e.cliquer(bouton(e, 'Retirer', '.main .defile')); await attendre(20); await faire(e, 'DELETE /detection/vehicles/:id', () => e.cliquer(bouton(e, 'Confirmer', '.main .defile')));
check('véhicule retiré', e.texte().includes('Aucun véhicule enregistré.'));
await onglet(e, 'Réglages');
await e.jusqua(() => e.$('.main table'));
const caseDe = (l) => e.$(`.main table input[aria-label="${l}"]`);
check('caméra sans image fixe : cases bloquées', caseDe('Personnes, Caméra 2').disabled && !caseDe('Animaux, Caméra 1').disabled && e.texte().includes('Sans image fixe'));
check('case d\'une caméra : ses quatre choix', egal(await faire(e, 'POST /detection', () => e.remplir(caseDe('Animaux, Caméra 1'), true)), { cameras: { 'cam-1': { personne: true, animal: true, vehicule: false, plaque: false } } }));
check('colonne entière', egal(Object.values((await faire(e, 'POST /detection', () => e.cliquer(bouton(e, 'Plaques', '.main .vid-colonnes')))).cameras).map((c) => c.plaque), [true, true]));
const inter = (l) => e.$(`.main .switch[aria-label="${l}"]`);
check('alerte hors horaires', egal(await faire(e, 'POST /detection', () => e.cliquer(inter('Une personne est vue'))), { alertes: { personne: true } }));
check('conservation : refus affiché, valeur de la passerelle remise', egal(await faire(e, 'POST /detection', () => e.remplir('.main select[aria-label="Durée de conservation"]', '7')), { joursGardes: 7 }) && e.texte('.main .form-erreur') === 'Durée refusée' && e.$('.main select[aria-label="Durée de conservation"]').value === '30');
check('arrêt de la reconnaissance', egal(await faire(e, 'POST /detection', () => e.cliquer(inter('Reconnaissance sur les images'))), { actif: false }) && inter('Reconnaissance sur les images').getAttribute('aria-checked') === 'false');
propre('véhicules et réglages', e);
e = await ouvrir({ api: { 'GET /detection': etatReco({ moteur: { installe: false }, actif: false }), 'GET /detection/events': { total: 0, events: [], suite: false } } });
await e.jusqua(() => e.texte().includes('La reconnaissance est arrêtée'));
check('reconnaissance arrêtée : dit dans les détections', e.texte().includes("La reconnaissance est arrêtée. Elle s'active dans Réglages."));
await onglet(e, 'Réglages');
check('moteur absent : dit, sans interrupteur', e.texte().includes("Le moteur de reconnaissance n'est pas installé") && !inter2(e));
function inter2(x) { return x.$('.main .switch[aria-label="Reconnaissance sur les images"]'); }
e.fermer();

// --- Droits
e = await ouvrir({ cams: [cam(1, PTZ)], role: 'operator', api: { 'GET /cameras/:id/presets': [{ id: '1', name: 'Portail' }] } });
check('opérateur : pas d\'ajout', !bouton(e, 'Ajouter une caméra', '.main') && bouton(e, 'Mur de caméras', '.head'));
await details(e);
check('opérateur : contrôler, ni réglages ni fiche', bouton(e, 'Contrôler') && !bouton(e, 'Réglages') && !bouton(e, 'Modifier') && !bouton(e, 'Interface') && !bouton(e, 'Rechercher'));
e.cliquer(bouton(e, 'Contrôler')); await e.jusqua(() => bouton(e, 'Aller'));
check('opérateur : positions sans enregistrement ni effacement', bouton(e, 'Aller') && !bouton(e, 'Effacer') && !e.$('#modal form'));
e.cliquer(bouton(e, 'Fermer')); await attendre(20); await onglet(e, 'Réglages');
check('opérateur : réglages de reconnaissance en lecture', e.$$('.main table input, .main .switch, .main select.champ').every((x) => x.disabled) && !e.$('.vid-colonnes'));
await onglet(e, 'Détections');
check('opérateur : pas d\'effacement', !bouton(e, 'Effacer toutes', '.main'));
propre('opérateur', e);
e = await ouvrir({ cams: [cam(1)], role: 'manager' }); await details(e);
check('gestionnaire : réglages et fiche, pas de recherche de sorties ni d\'interface', bouton(e, 'Réglages') && bouton(e, 'Modifier') && !bouton(e, 'Rechercher') && !bouton(e, 'Interface') && !bouton(e, 'Ajouter une caméra', '.head'));
e.cliquer(bouton(e, 'Modifier')); await attendre(30);
check('gestionnaire : pas de retrait', !bouton(e, 'Retirer'));
e.fermer();
e = await ouvrir({ moi: compte('operator', { sites: ['local:principal'] }) }); await attendre(60);
check('compte limité par site : reconnaissance fermée, non demandée', !e.appels.some((a) => a.chemin.startsWith('/detection')) && !e.texte().includes('Reconnaissance'));
e.fermer();

// --- Supervision
const sansSecret = (e) => !/10\.0\.0\.|rtsp:|identifiant|admin/i.test(e.texte() + e.texte('#modal'));
e = await ouvrir({ app: 'supervision', cams: [cam(1, { ...PTZ, relays: [sortie({ active: true })] })] });
await details(e);
check('supervision sans session : état des sorties, aucune commande', e.texte('#modal').includes('ProjecteurActivée') && e.$('#modal .switch.temoin.on') && !e.$('#modal button.switch') && e.$$('#modal .btn').map((b) => b.textContent.trim()).join('|') === 'Fermer', e.texte('#modal'));
check('supervision : ni adresse ni identifiant ni lien du flux', sansSecret(e), e.texte('#modal'));
check('supervision : ni reconnaissance, ni ajout, ni détection demandée', !e.appels.some((a) => a.chemin.startsWith('/detection')) && !bouton(e, 'Ajouter', '.main') && e.texte('.head p').includes('lecture seule'));
propre('supervision', e);
e = await ouvrir({ app: 'supervision', role: 'admin', cams: [cam(1, { relays: [sortie({ active: true })] })], api: { 'POST /cameras/:id/relays/:jeton': { ok: true } } });
await details(e);
e.cliquer('#modal .switch'); await attendre(40);
check('supervision avec session : sortie en témoin, un clic n\'envoie rien', !e.appel('POST /cameras/:id/relays/:jeton') && !e.$('#modal button.switch') && !bouton(e, 'Modifier') && !bouton(e, 'Contrôler') && sansSecret(e));
propre('supervision avec session', e);
fin();
