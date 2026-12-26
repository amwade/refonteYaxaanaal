// Jumeau numérique d'une pièce : règles de la scène, section de Domotique, aucune photo, page de l'espace client, édition des repères, commandes, import, supervision, droits.
// La fausse passerelle rend les fiches du vrai service du serveur, sur une pièce de synthèse (aucune donnée de client). jsdom n'a pas de 3D :
// la page montre son repli, le plan 2D ; la vue 3D elle-même se contrôle en capture (tests/outils/capture.mjs, WEBGL=1).
// Usage : node tests/outils/construire.mjs client supervision && node tests/jumeau.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { CADRE, paquet, piece, scene } from '../../backend/tests/outils/piece.mjs';
import { creerEtiquettes } from '../src/pages/jumeau/etiquettes.js';
import { cadrer, groupesVisibles, puissanceSource, sceneDuScan, versLocal, versScan } from '../src/pages/jumeau/scene.js';
import { attendre, check, compte, fin, ouvrir, releve } from './outils/ecran.mjs';

const require = createRequire(import.meta.url), { Twins } = require('../../backend/modules/jumeau/service/jumeaux.js'), serveur = require('../../backend/modules/jumeau/service/scene.js');
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'jumeau-ecran-')), egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
process.on('exit', () => fs.rmSync(dossier, { recursive: true, force: true }));

// ---------- Règles sans écran ----------
{
  const p = [3.25, 1.4, 0.75], l = versLocal(CADRE, p), s = serveur.toLocal(CADRE, p);
  check('repères de coordonnées : aller et retour au millimètre, même calcul que le serveur', egal(versScan(CADRE, l), p) && l.every((v, i) => Math.abs(v - s[i]) < 1e-5));
  const sc = scene(), vus = (o) => groupesVisibles(sc, { view: 'ensemble', walls: 'auto', yaw: 0.6, flat: false, mode: 'amenage', ...o });
  check('murs : coupés devant la vue, entiers à la demande, tous abaissés en « murs bas » et vus de dessus', !vus({}).has('mur-1') && vus({ yaw: 3.9 }).has('mur-1') && vus({ walls: 'entiers' }).has('mur-1') && !vus({ walls: 'bas', yaw: 3.9 }).has('mur-1') && !vus({ yaw: 3.9, flat: true }).has('mur-1') && vus({ walls: 'bas' }).has('canape'));
  check('structure : ni meuble ni équipement', !vus({ mode: 'structure' }).has('canape') && vus({ mode: 'structure', walls: 'entiers' }).has('mur-1'));
  check('lampe du rendu : éteinte, allumée, réglée ; inconnue : la scène telle quelle', egal([{ lampe: { on: false } }, { lampe: { on: true } }, { lampe: { on: true, level: 40 } }, { lampe: { on: null } }, {}].map((e) => puissanceSource({ mark: 'lampe' }, e)), [0, 1, 0.4, 1, 1]));
  const v = cadrer([[0, 0, 0], [4, 2, 3]], 0, Math.PI / 2, 1);
  check('cadrage d’une vue de dessus : la largeur et la profondeur de la pièce', Math.abs(v.width - 4) < 1e-9 && Math.abs(v.height - 3) < 1e-9);
  const faux = (texte, largeur) => ({ dataset: {}, querySelector: () => ({ textContent: texte, offsetWidth: largeur, offsetHeight: 38 }) }), et = creerEtiquettes();
  const ranger = (l, ...r) => { et.ranger(l, r); return r.map((x) => x.b.dataset.nom).join('|'); };
  check('noms des repères : côte à côte, ils s’écartent', ranger(600, { id: 'a', b: faux('A', 120), x: 300, y: 100 }, { id: 'b', b: faux('B', 120), x: 330, y: 110 }) === 'gauche|droite');
  check('sans place : le numéro seul, sauf pour le repère choisi', ranger(200, { id: 'c', b: faux('C', 160), x: 100, y: 50 }, { id: 'd', b: faux('D', 160), x: 100, y: 60, choisi: true }) === 'aucun|droite');
}

// ---------- Fausse passerelle ----------
const lieux = releve('/devices'), DEV = { frigo: 'clim-salle-1', lampe: 'lampe-hall', tv: 'eclairage-atelier-relais-1' };
const sites = { multi: false, check: (s) => (s === 'principal' ? null : s), name: () => 'Site' };
const tw = new Twins({ file: path.join(dossier, 'jumeaux.json'), dir: path.join(dossier, 'jumeaux'), sites, logEvent: () => {}, device: (id) => { const d = lieux.find((x) => x.id === id); return d ? { kind: 'device', name: d.name, site: 'principal', building: d.building, room: d.room } : null; } });
const t = (await tw.importPackage(tw.readPackage(paquet()), { site: 'principal', name: 'Cuisine d’essai' }, 'Essai')).twin;
for (const [m, d] of Object.entries(DEV)) tw.setMark(t, m, { version: 1, rev: tw.mark(t, m).rev, deviceId: d }, 'Essai');
tw.publish(t, 1, 'Essai');
const parc = (plus = {}) => lieux.map((d) => ({ ...d, status: { ...d.status, output: true, apower: 50, ts: Date.now() }, ...(d.id === DEV.frigo && { guarded: true }), ...plus[d.id] }));
const acces = (raison = null) => ({ principal: raison }), liste = (gere) => ({ items: tw.items.map((x) => tw.summary(x, gere)), access: acces() });
const api = (gere = true, plus = {}) => ({ 'GET /devices': parc(), 'GET /twins': () => liste(gere), 'GET /twins/:id': ({ id }) => tw.view(tw.find(id), gere), ...plus });
const habilite = (role) => compte(role, { interieurs: ['principal'] });
const refus = (statut, error, plus = {}) => ({ statut, corps: { error, ...plus } });
const bouton = (e, texte, dans = '.main') => e.$$(`${dans} .btn, ${dans} .text-btn`).find((b) => b.textContent.trim().startsWith(texte));
// Deuxième jumeau, rangé dans une pièce de Domotique ; le premier ne porte le nom d'aucune : il s'ouvre par son numéro
const salle = (await tw.importPackage(tw.readPackage(paquet({ photos: 1 })), { site: 'principal', name: 'Salle de réunion', building: 'Bâtiment A', rooms: ['Salle 1'] }, 'Essai')).twin;
tw.publish(salle, 1, 'Essai');
const SALLE = 'Bâtiment A\u001fSalle 1', HALL = 'Bâtiment A\u001fHall';
// Un opérateur n'a pas les horaires : la section est alors la dernière
const SANS = 'Équipements|Capteurs', AVEC = `${SANS}|Jumeau numérique`, PLANNINGS = '|Horaires et plannings';
const onglets = (e) => e.$$('.subnav-btn').map((b) => b.textContent).join('|'), menuOuvert = (e) => e.$('.nav-btn.active span')?.textContent;
const sansPhoto = (e) => !/photo/i.test(e.texte()) && !e.$('.main img') && !e.appels.some((a) => /photo/i.test(a.chemin));
const page = `twins/${t.id}`, propre = (nom, e) => check(`${nom} : aucune erreur`, !e.erreurs.length, e.erreurs);
const prete = (e) => e.jusqua(() => e.$('.jumeau-ligne'));
let e;

// ---------- Espace client, gestionnaire habilité ----------
let commande = null, reponse = { ok: true };
e = await ouvrir({ page, moi: habilite('manager'), api: api(true, { 'POST /devices/:id/switch': ({ id, corps }) => { commande = { id, ...corps }; return typeof reponse === 'function' ? reponse(corps) : reponse; } }) });
await prete(e);
check('section de Domotique, page ouverte sur le jumeau demandé', menuOuvert(e) === 'Domotique' && e.texte('.main h1') === 'Jumeau numérique' && e.texte('.jumeau-vue h2') === 'Cuisine d’essai');
check('aucune photo de la pièce : ni image, ni bouton, ni requête', sansPhoto(e));
check('sans 3D : le plan 2D et la liste la remplacent, et c’est dit', /WebGL absent/.test(e.texte('.jumeau-secours')) && Boolean(e.$('.jumeau-plan svg polygon')) && e.$$('.jumeau-repere').length === 3 && !e.$('canvas'));
check('trois équipements, états et puissances lus, aucun chiffre de maquette', e.$$('.jumeau-ligne').length === 3 && e.$$('.jumeau-ligne').every((l) => /Actif · 50 W/.test(l.textContent)) && /150 W/.test(e.texte('.jumeau-total')), e.texte('.jumeau-liste'));
check('réfrigérateur : protégé, et c’est visible', Boolean(e.$('[data-id="frigo"] .jumeau-texte svg')));
e.cliquer('[data-id="frigo"] .jumeau-choix'); await attendre(20);
check('nom choisi : fiche avec énergie du jour et relevé daté', /Énergie aujourd’hui/.test(e.texte('[data-id="frigo"] .jumeau-fiche')) && /il y a \d+ s/.test(e.texte('[data-id="frigo"] .jumeau-fiche')) && /Protégé contre les arrêts/.test(e.texte('[data-id="frigo"] .jumeau-fiche')) && e.$$('.jumeau-repere.choisi').length === 1);
check('aucune température affichée sans capteur associé', !/Température|°C/.test(e.texte('.jumeau-cote')));
e.cliquer('[data-id="lampe"] .switch'); await e.jusqua(() => commande);
check('interrupteur : commande par la passerelle, sur l’équipement associé', egal(commande, { id: DEV.lampe, on: false }), commande);
commande = null; reponse = (c) => (c.confirm ? refus(403, 'Ce compte ne peut pas éteindre cet équipement protégé', { reason: 'guard' }) : refus(409, 'Confirmez', { reason: 'confirm' }));
await attendre(60); e.cliquer('[data-id="frigo"] .switch'); await e.jusqua(() => e.$('#modal[open]'));
check('réfrigérateur : l’arrêt demande une confirmation', /marche en continu/.test(e.texte('#modal')), e.texte('#modal'));
e.cliquer(bouton(e, 'Éteindre', '#modal')); e.$('#modal form') && e.soumettre(); await e.jusqua(() => /ne peut pas éteindre/.test(e.doc.body.textContent));
check('arrêt refusé par la passerelle : dit, l’état affiché ne change pas', /ne peut pas éteindre/.test(e.doc.body.textContent) && /Actif/.test(e.texte('[data-id="frigo"] .jumeau-texte')));
bouton(e, 'Annuler', '#modal')?.click(); await attendre(20); reponse = { ok: true };
e.cliquer(bouton(e, 'Tout éteindre')); await e.jusqua(() => /Tout éteindre/.test(e.texte('#modal h2')));
const cases = e.$$('#modal input[type=checkbox]');
check('« Tout éteindre » : liste exacte de la pièce, réfrigérateur exclu et dit', cases.length === 2 && cases.every((c) => c.checked) && /Lampe hall/.test(e.texte('#modal')) && !/relais 2/.test(e.texte('#modal')) && /Climatiseur salle 1 : protégé/.test(e.texte('#modal')), e.texte('#modal'));
e.cliquer(bouton(e, 'Annuler', '#modal')); await attendre(20);
propre('pièce', e); e.fermer();

// ---------- Édition ----------
let conflit = false;
const ecrire = ({ corps, chemin }) => { const m = decodeURIComponent(chemin.split('/').pop()); if (conflit) return refus(409, 'Ce repère vient d’être modifié ailleurs', { conflict: true }); tw.setMark(t, m, corps, 'Essai'); return tw.view(t, true); };
e = await ouvrir({ page, moi: habilite('manager'), api: api(true, { 'POST /twins/:id/marks/:mark': ecrire, 'POST /twins/:id/marks': ({ corps }) => { tw.addMark(t, corps, 'Essai'); return tw.view(t, true); }, 'DELETE /twins/:id/marks/:mark': ({ chemin }) => { tw.dropMark(t, chemin.split('/').pop(), 'Essai'); return tw.view(t, true); } }) });
await prete(e);
e.cliquer(bouton(e, 'Modifier les repères')); await attendre(20);
check('édition : associer et déplacer pour chaque repère', e.$$('.jumeau-gestes').length === 3 && Boolean(bouton(e, 'Exporter les repères')) && Boolean(bouton(e, 'Importer des repères')));
e.cliquer(bouton(e, 'Déplacer', '[data-id="lampe"]')); await attendre(20);
const feuille = e.$('.jumeau-feuille'); feuille.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 500, right: 500, bottom: 500 });
e.$('.jumeau-feuille svg').dispatchEvent(new e.win.MouseEvent('click', { bubbles: true, clientX: 250, clientY: 250 })); await attendre(20);
const avant = tw.view(t, true).marks[1].xyz, prets = e.$$('.jumeau-axes input').map((i) => Number(i.value));
check('point visé sur le plan : position prête, hauteur gardée, rien d’écrit', prets.length === 3 && prets[1] === avant[1] && !egal(prets, avant) && Boolean(e.$('.jumeau-repere.provisoire')) && !e.appel('POST /twins/:id/marks/:mark'), { prets, avant });
e.cliquer(bouton(e, 'Enregistrer la position')); await e.jusqua(() => !e.$('.jumeau-axes'));
check('position enregistrée sur la passerelle, avec version et révision', egal(tw.view(t, true).marks[1].xyz, prets) && e.appel('POST /twins/:id/marks/:mark').corps.version === 1 && e.appel('POST /twins/:id/marks/:mark').corps.rev > 0);
e.cliquer(bouton(e, 'Annuler la dernière modification')); await e.jusqua(() => egal(tw.view(t, true).marks[1].xyz, avant));
check('dernière modification annulée', egal(tw.view(t, true).marks[1].xyz, avant));
conflit = true; const lectures = e.appels.filter((a) => a.cle === 'GET /twins/:id').length;
await attendre(40); e.cliquer(bouton(e, 'Déplacer', '[data-id="tv"]')); await attendre(20); e.remplir('.jumeau-axes input', '1.5'); await attendre(10); e.cliquer(bouton(e, 'Enregistrer la position')); await e.jusqua(() => e.$('.jumeau-edition .error'));
check('modifié ailleurs : refus dit, fiche relue, position préparée gardée', /modifié ailleurs/.test(e.texte('.jumeau-edition .error')) && await e.jusqua(() => e.appels.filter((a) => a.cle === 'GET /twins/:id').length > lectures) && Boolean(e.$('.jumeau-axes')));
conflit = false; e.cliquer(bouton(e, 'Abandonner')); await attendre(20);
e.remplir('.jumeau-ajout input', 'Hotte'); await attendre(10); e.soumettre('.jumeau-ajout'); await attendre(20);
e.$('.jumeau-feuille').getBoundingClientRect = feuille.getBoundingClientRect; e.$('.jumeau-feuille svg').dispatchEvent(new e.win.MouseEvent('click', { bubbles: true, clientX: 200, clientY: 220 })); await attendre(20);
e.cliquer(bouton(e, 'Enregistrer la position')); await e.jusqua(() => e.$$('.jumeau-ligne').length === 4);
check('repère ajouté : à associer, retirable', /Hotte.*À associer/.test(e.texte('.jumeau-liste')) && Boolean(bouton(e, 'Retirer', '.jumeau-ligne:last-child')));
e.cliquer(bouton(e, 'Associer', '.jumeau-ligne:last-child')); await e.jusqua(() => /Associer · Hotte/.test(e.texte('#modal h2')));
const choix = e.$$('#modal select option').map((o) => o.textContent).join('|');
check('association : choix à la main parmi les équipements, aucun présélectionné ; déjà placé : dit', e.$('#modal select').value === '' && /Éclairage atelier/.test(choix), choix);
e.cliquer(bouton(e, 'Annuler', '#modal')); await attendre(20);
tw.dropMark(t, tw.view(t, true).marks.at(-1).id, 'Essai');
propre('édition', e); e.fermer();

// ---------- Nouvelle version en brouillon, positions à contrôler, archive ----------
await tw.replace(t, piece({ solBon: true }), '260202-1000', 'Essai');
e = await ouvrir({ page, moi: habilite('manager'), api: api(true, { 'POST /twins/:id/publish': ({ corps }) => { tw.publish(t, corps.v, 'Essai'); return tw.view(t, true); }, 'POST /twins/:id/undo': () => tw.undoImport(t, 'Essai').then(() => tw.view(t, true)) }) });
await prete(e);
check('nouveau scan : brouillon annoncé, version publiée gardée, positions à contrôler', /Brouillon, version 2\. Les autres comptes voient encore la version 1/.test(e.texte()) && /Positions à contrôler/.test(e.texte()) && Boolean(bouton(e, 'Publier')));
e.cliquer(bouton(e, 'Annuler l\'import')); await attendre(10); e.cliquer(bouton(e, 'Annuler l\'import')); await e.jusqua(() => t.versions.length === 1);
await e.jusqua(() => !/Brouillon/.test(e.texte()));
check('import annulé depuis l’écran : la version publiée reprend', t.versions.length === 1 && t.current === 1 && !/Brouillon/.test(e.texte()), e.texte().slice(0, 200));
propre('brouillon', e); e.fermer();

// ---------- Section de la pièce choisie ----------
e = await ouvrir({ page: 'devices', moi: habilite('operator'), api: api(false) });
check('aucune pièce choisie : pas de section, et rien dans le menu', onglets(e) === SANS && !e.$$('.nav-btn span').some((s) => /jumeau/i.test(s.textContent)), onglets(e));
e.remplir('.dom-filtres select[aria-label="Espace"]', SALLE); await e.jusqua(() => onglets(e) === AVEC);
check('pièce choisie : « Jumeau numérique » après Capteurs', onglets(e) === AVEC, onglets(e));
e.cliquer('texte:Capteurs'); await e.jusqua(() => e.texte('.main h1') === 'Capteurs'); 
check('autre section de Domotique : la pièce reste choisie', onglets(e) === AVEC, onglets(e));
e.cliquer('texte:Jumeau numérique'); await prete(e);
check('section ouverte : le jumeau de cette pièce, et lui seul', e.texte('.jumeau-vue h2') === 'Salle de réunion' && decodeURIComponent(e.win.location.hash) === `#twins/${SALLE}` && /Bâtiment A › Salle 1/.test(e.texte('.main')) && !/Cuisine d’essai/.test(e.texte()) && sansPhoto(e), e.texte().slice(0, 200));
e.cliquer('texte:Équipements'); await e.jusqua(() => e.$('.dom-filtres'));
check('retour aux équipements : la même pièce est affichée', e.$('.dom-filtres select[aria-label="Espace"]').value === SALLE);
e.remplir('.dom-filtres select[aria-label="Espace"]', HALL); await e.jusqua(() => onglets(e) === SANS);
check('pièce sans jumeau : pas de section pour un opérateur', onglets(e) === SANS, onglets(e));
e.remplir('.dom-filtres select[aria-label="Espace"]', SALLE); await e.jusqua(() => onglets(e) === AVEC);
e.win.location.hash = '#energy'; await e.jusqua(() => menuOuvert(e) === 'Énergie'); e.win.location.hash = '#devices'; await e.jusqua(() => e.$('.dom-filtres'));
check('Domotique quittée puis rouverte : plus de pièce choisie, plus de section', onglets(e) === SANS && e.$('.dom-filtres select[aria-label="Espace"]').value === '', onglets(e));
propre('section', e); e.fermer();
e = await ouvrir({ page: `twins/${encodeURIComponent(SALLE)}`, moi: habilite('manager'), api: api() });
await prete(e);
check('page rechargée : la même pièce ; le jumeau sans pièce est signalé au gestionnaire', e.texte('.jumeau-vue h2') === 'Salle de réunion' && /Jumeaux sans pièce/.test(e.texte()) && Boolean(bouton(e, 'Gérer la pièce')) && sansPhoto(e));
e.cliquer(bouton(e, 'Gérer la pièce')); await e.jusqua(() => e.$('#modal[open]'));
check('gestion : aucune photo à voir, à ajouter ni à retirer', !e.$$('#modal button').some((b) => /photo/i.test(b.textContent)) && !e.$('#modal img'));
check('gestionnaire : « Jumeau numérique » entre Capteurs et Horaires et plannings', onglets(e) === AVEC + PLANNINGS, onglets(e));
propre('pièce rechargée', e); e.fermer();

// ---------- Import ----------
let recu = null; const vers = `twins/${encodeURIComponent(HALL)}`;
e = await ouvrir({ page: vers, moi: habilite('manager'), api: api(true, { 'POST /twins': ({ params, corps }) => { recu = { params: Object.fromEntries(params), corps }; return params.get('check') ? tw.reportScan(piece({ decale: 3 }), 'principal') : tw.view(t, true); } }) });
await e.jusqua(() => bouton(e, 'Importer cette pièce'));
e.cliquer(bouton(e, 'Importer cette pièce')); await e.jusqua(() => e.$('#modal input[type=file]'));
check('pièce sans jumeau : dit au gestionnaire, avec l’import et le format attendu', /Aucun jumeau numérique pour « Hall »/.test(e.texte()) && /yaxjumeau\.json/.test(e.texte()) && onglets(e) === AVEC + PLANNINGS);
check('import : rien à envoyer sans fichier, avertissement sur les images', e.$('#modal button[type=submit]').disabled && /seuls les comptes autorisés/.test(e.texte('#modal')));
const deposer = async (nom, octets) => { const f = new e.win.File([octets], nom), c = e.$('#modal input[type=file]'); f.slice = (a, b) => ({ arrayBuffer: async () => new Uint8Array(octets.subarray(a, b)).buffer }); Object.defineProperty(c, 'files', { value: [f], configurable: true }); c.dispatchEvent(new e.win.Event('change', { bubbles: true })); await attendre(60); };
await deposer('piece.glb', Buffer.from('pas un modèle'));
check('mauvais fichier : dit sur le champ, rien d’envoyé', /n'est pas un GLB/.test(e.texte('#modal')) && !recu);
await deposer('Scan 260303-0800.glb', piece({ decale: 3 })); await e.jusqua(() => /Où la ranger/.test(e.texte('#modal')));
check('bilan avant import : dimensions, triangles, choix du rangement ; appel de contrôle seulement', recu?.params.check === '1' && /Dimensions/.test(e.texte('#modal')) && /Nouvelle version de « Cuisine d’essai »/.test(e.texte('#modal')) && e.$('#modal input[name=scan]').value === '260303-0800' && e.$$('#modal input[type=checkbox]').filter((c) => c.checked).map((c) => c.closest('label').textContent.trim()).join() === 'Hall', e.texte('#modal').slice(0, 300));
propre('import', e); e.fermer();
// Configuration restaurée sur un autre poste : la pièce est connue, ses fichiers manquent
const perdu = async () => ({ ...await tw.reportScan(piece({ decale: 3 }), 'principal'), existing: { id: t.id, name: t.name, archived: false, lost: 3 } });
e = await ouvrir({ page: vers, moi: habilite('manager'), api: api(true, { 'POST /twins': ({ params, corps }) => { recu = { params: Object.fromEntries(params), corps }; return params.get('check') ? perdu() : { ...tw.view(t, true), already: true, restored: 3 }; } }) });
await e.jusqua(() => bouton(e, 'Importer cette pièce'));
e.cliquer(bouton(e, 'Importer cette pièce')); await e.jusqua(() => e.$('#modal input[type=file]'));
await deposer('Scan 260303-0800.glb', piece({ decale: 3 })); await e.jusqua(() => /Déjà importé/.test(e.texte('#modal')));
check('pièce connue dont les fichiers manquent : dit, et le même fichier peut les remettre', /3 fichiers de cette pièce manquent/.test(e.texte('#modal')) && !e.$('#modal button[type=submit]').disabled && /Remettre les fichiers/.test(e.texte('#modal button[type=submit]')) && !/Où la ranger/.test(e.texte('#modal')));
recu = null; e.soumettre(); await e.jusqua(() => recu);
check('remise en place : ni nom ni pièce envoyés, résultat dit', !recu.params.check && !('name' in recu.params) && !('twin' in recu.params) && await e.jusqua(() => /3 fichiers remis en place/.test(e.doc.body.textContent)));
propre('remise en place', e); e.fermer();

// ---------- Droits ----------
e = await ouvrir({ page, moi: compte('admin'), api: api(true, { 'GET /twins': { items: [], access: acces('grant') }, 'GET /auth/accounts/interiors': [] }) });
await e.jusqua(() => /habilité/.test(e.texte()));
check('administrateur non habilité : raison dite, aucune image, aucun import', /n'est pas habilité/.test(e.texte()) && !e.$('.jumeau-vue') && !bouton(e, 'Importer cette pièce') && Boolean(bouton(e, 'Choisir les comptes autorisés')));
propre('non habilité', e); e.fermer();
e = await ouvrir({ page: `devices/${encodeURIComponent(SALLE)}`, moi: compte('operator'), api: api(false) });
await attendre(60);
check('opérateur non habilité : pas de section, aucune lecture des pièces', onglets(e) === SANS && e.$('.dom-filtres select[aria-label="Espace"]').value === SALLE && !e.appels.some((a) => a.chemin.startsWith('/twins')));
e.fermer();
e = await ouvrir({ page, moi: habilite('operator'), api: api(false) });
await prete(e);
check('opérateur habilité : pièce et commandes, ni édition, ni gestion, ni import', e.$$('.jumeau-ligne .switch').length === 3 && !['Modifier les repères', 'Gérer la pièce', 'Importer cette pièce', 'Enregistrer cette vue'].some((x) => bouton(e, x)));
propre('opérateur', e); e.fermer();
e = await ouvrir({ page: 'twins', moi: habilite('manager'), api: api() });
await e.jusqua(() => /s'ouvre depuis une pièce/.test(e.texte()));
check('adresse sans pièce : dit où choisir la pièce, aucun jumeau montré', /choisissez-la dans Équipements/.test(e.texte()) && !e.$('.jumeau-vue') && Boolean(bouton(e, 'Voir les équipements')));
e.fermer();

// ---------- Supervision ----------
e = await ouvrir({ app: 'supervision', page, moi: habilite('manager'), api: api(false) });
await prete(e);
check('supervision : mêmes équipements, interrupteurs montrés mais jamais cliquables', e.$$('.jumeau-ligne').length === 3 && e.$$('.jumeau-ligne .switch').length === 3 && e.$$('.jumeau-ligne .switch').every((s) => s.tagName !== 'BUTTON' || s.disabled || s.classList.contains('temoin')) && !['Tout éteindre', 'Modifier les repères', 'Gérer la pièce', 'Importer cette pièce'].some((x) => bouton(e, x)) && sansPhoto(e));
e.cliquer('[data-id="lampe"] .jumeau-choix'); await attendre(20);
check('supervision : fiche sans bouton Allumer ni Éteindre', Boolean(e.$('[data-id="lampe"] .jumeau-fiche')) && !bouton(e, 'Éteindre') && !bouton(e, 'Allumer') && !e.appels.some((a) => a.methode !== 'GET' && a.chemin !== '/auth/touch'));
check('supervision : lecture demandée en vue réduite', e.appels.some((a) => a.chemin.startsWith('/twins')) && e.appels.filter((a) => a.chemin.startsWith('/twins')).every((a) => a.reduit));
propre('supervision', e); e.fermer();
e = await ouvrir({ app: 'supervision', page: 'devices', moi: habilite('operator'), api: api(false) });
check('supervision : pas de section sans pièce choisie', !/Jumeau/.test(onglets(e)) && !e.$$('.nav-btn span').some((s) => /jumeau/i.test(s.textContent)), onglets(e));
e.remplir('.dom-filtres select[aria-label="Espace"]', SALLE); await e.jusqua(() => /Jumeau numérique/.test(onglets(e))); e.cliquer('texte:Jumeau numérique'); await prete(e);
check('supervision : jumeau de la pièce choisie', e.texte('.jumeau-vue h2') === 'Salle de réunion' && sansPhoto(e));
propre('supervision, section', e); e.fermer();
e = await ouvrir({ app: 'supervision', page });
check('supervision sans session : ni section, ni lecture des pièces', !/Jumeau/.test(onglets(e)) && !e.$$('.nav-btn span').some((s) => /jumeau/i.test(s.textContent)) && !e.appels.some((a) => a.chemin.startsWith('/twins')) && !e.$('.jumeau-vue'));
e.fermer();
fin();
