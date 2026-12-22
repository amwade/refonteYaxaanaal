// Caméras : orientation (ISAPI et ONVIF) avec arrêt de sécurité, positions, réglages d'image sans ONVIF, puis
// reconnaissance (faux moteur) : nouveautés seulement, plaques, liste des véhicules, rôles et vie privée.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login, sansIp, sansSecret } from './outils.mjs';

const mock = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tools/mock-camera.js');
const tmp = mkdtempSync(path.join(tmpdir(), 'yax-scene-'));
const scene = path.join(tmp, 'scene.jpg');
const poser = (s) => writeFileSync(scene, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(JSON.stringify(s))]));
poser({});
const simu = (port, rtsp, mode, env = {}) => spawn(process.execPath, [mock, String(port), String(rtsp), 'admin', 'demo1234', mode], { env: { ...process.env, MOCK_HOST: '127.0.0.1', ...env }, stdio: 'ignore' });
const sims = [simu(8594, 9594, 'ptz', { MOCK_IMAGE: scene }), simu(8595, 9595, 'rtsp'), simu(8596, 9596, 'onvif', { MOCK_PTZ: '1' })];
const recu = async (port) => (await fetch(`http://127.0.0.1:${port}/sim/ptz`)).json();
const ajoutees = [];
let admin;
const jusqua = async (f, ms = 12000) => { const fin_ = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > fin_) return null; await attendre(200); } };

try {
  await attendre(800);
  admin = await login('admin');
  const manager = await login('manager'), operator = await login('operator');
  const ajouter = async (port, rtsp, name, rtspSeul) => {
    const r = await call(admin, 'POST', '/cameras', { host: `127.0.0.1:${port}`, rtspPort: rtsp, username: 'admin', password: 'demo1234', name });
    if (r.status !== 201) throw new Error(`ajout ${name} : ${r.text}`);
    ajoutees.push(r.body.id);
    return r.body.id;
  };
  const ptz = await ajouter(8594, 9594, 'Essai PTZ'), fixe = await ajouter(8595, 9595, 'Essai fixe'), onvif = await ajouter(8596, 9596, 'Essai ONVIF');
  const fiche = async (id) => (await call(admin, 'GET', `/cameras/${id}`)).body;
  const capacites = (id) => jusqua(async () => (await call(admin, 'POST', `/cameras/${id}/controls`, {})).body?.controls);

  let c = await capacites(ptz);
  check('PTZ détectée sur une Hikvision sans ONVIF', c?.driver === 'isapi' && c.pan && c.zoom && c.image === 'isapi', c);
  c = await capacites(fixe);
  check('caméra fixe reconnue comme telle', c && c.driver === null && c.image === 'isapi', c);
  c = await capacites(onvif);
  check('PTZ détectée en ONVIF', c?.driver === 'onvif' && c.pan && c.zoom, c);
  check('image fixe d’une Hikvision ajoutée par son flux RTSP', (await fiche(fixe)).hasSnapshot === true);

  for (const [id, port, attendu, nom] of [[ptz, 8594, [50, 0, 0], 'ISAPI'], [onvif, 8596, [0.5, 0, 0], 'ONVIF']]) {
    let r = await call(operator, 'POST', `/cameras/${id}/ptz`, { pan: 0.5 });
    check(`${nom} : un opérateur oriente la caméra`, r.status === 200 && JSON.stringify((await recu(port)).ordres.at(-1)) === JSON.stringify(attendu), r.text);
    await attendre(2200);
    check(`${nom} : arrêt tout seul sans nouvel ordre`, JSON.stringify((await recu(port)).ordres.at(-1)) === '[0,0,0]', (await recu(port)).ordres);
    await call(operator, 'POST', `/cameras/${id}/ptz`, { zoom: -1 });
    r = await call(operator, 'POST', `/cameras/${id}/ptz`, { pan: 0, tilt: 0, zoom: 0 });
    check(`${nom} : arrêt demandé`, r.status === 200 && JSON.stringify((await recu(port)).ordres.at(-1)) === '[0,0,0]');
    r = await call(manager, 'POST', `/cameras/${id}/presets`, { name: 'Parking <b>' });
    check(`${nom} : position enregistrée, balises retirées du nom`, r.status === 201 && r.body.some((p) => p.name === 'Parking b'), r.text);
    const p = r.body.find((x) => x.name === 'Parking b');
    r = await call(operator, 'POST', `/cameras/${id}/presets/${p.id}/goto`);
    check(`${nom} : aller à une position`, r.status === 200 && (await recu(port)).allee === p.id, r.text);
    r = await call(manager, 'DELETE', `/cameras/${id}/presets/${p.id}`);
    check(`${nom} : position effacée`, r.status === 200 && !r.body.some((x) => x.id === p.id), r.text);
  }
  check('position inconnue : 404', (await call(operator, 'POST', `/cameras/${ptz}/presets/31/goto`)).status === 404);
  check('caméra fixe : orientation refusée (409)', (await call(operator, 'POST', `/cameras/${fixe}/ptz`, { pan: 1 })).status === 409);
  check('sans session : 401', (await call(null, 'POST', `/cameras/${ptz}/ptz`, { pan: 1 })).status === 401);
  check('autre origine : 403', (await call(admin, 'POST', `/cameras/${ptz}/ptz`, { pan: 1 }, { origine: 'http://ailleurs.example' })).status === 403);
  check('opérateur : ni enregistrer ni effacer une position', (await call(operator, 'POST', `/cameras/${ptz}/presets`, { name: 'x' })).status === 403
    && (await call(operator, 'DELETE', `/cameras/${ptz}/presets/1`)).status === 403);
  const vue = await call(null, 'GET', '/cameras?vue=supervision');
  check('supervision : ni capacités, ni mot de passe, ni adresse', !/"(controls|password|host|username)"|demo1234/.test(vue.text), vue.text.slice(0, 200));

  let r = await call(manager, 'GET', `/cameras/${fixe}/image`);
  check('réglages d’image par ISAPI', r.status === 200 && r.body.niveaux.length === 4 && r.body.irCut?.value === 'AUTO', r.text);
  r = await call(manager, 'POST', `/cameras/${fixe}/image`, { brightness: 72, irCut: 'OFF' });
  check('modifiés dans la caméra', r.status === 200 && r.body.niveaux[0].value === 72 && r.body.irCut.value === 'OFF', r.text);
  r = await call(manager, 'POST', `/cameras/${fixe}/image/restore`);
  check('anciens réglages rétablis', r.status === 200 && r.body.niveaux[0].value === 50 && r.body.irCut.value === 'AUTO', r.text);

  // ---------- Reconnaissance ----------
  r = await call(operator, 'GET', '/detection');
  check('état de la reconnaissance (moteur d’essai)', r.status === 200 && r.body.moteur.installe && !r.body.actif && sansSecret(r) && sansIp(r), r.text.slice(0, 200));
  check('sans session : 401 sur l’état, les détections et les images', (await call(null, 'GET', '/detection')).status === 401
    && (await call(null, 'GET', '/detection/events')).status === 401 && (await call(null, 'GET', '/detection/events/x/image')).status === 401
    && (await call(null, 'GET', '/detection?vue=supervision')).status === 401);
  check('opérateur : pas de réglage', (await call(operator, 'POST', '/detection', { actif: true })).status === 403);
  await call(admin, 'DELETE', '/detection/events');
  r = await call(manager, 'POST', '/detection/vehicles', { plaque: 'dk-1234 ab', libelle: 'Véhicule de service' });
  check('véhicule autorisé ajouté, plaque normalisée', r.status === 200 && r.body.some((v) => v.plaque === 'DK1234AB'), r.text);
  check('plaque en double : 409', (await call(manager, 'POST', '/detection/vehicles', { plaque: 'DK1234AB' })).status === 409);
  check('plaque trop courte : 400', (await call(manager, 'POST', '/detection/vehicles', { plaque: 'A1' })).status === 400);
  r = await call(manager, 'POST', '/detection', { actif: true, cameras: { [ptz]: { personne: true, animal: true, vehicule: true, plaque: true } } });
  check('reconnaissance activée sur une caméra', r.status === 200 && r.body.actif && r.body.cameras.find((x) => x.id === ptz).choix.plaque, r.text.slice(0, 300));

  const events = async (q = '') => (await call(operator, 'GET', `/detection/events${q}`)).body.events;
  const personne = { genre: 'personne', nom: 'personne', score: 0.9, boite: [0.1, 0.1, 0.2, 0.6] };
  poser({ objets: [personne] });
  check('une personne est signalée', await jusqua(async () => (await events('?genre=personne')).length === 1));
  await attendre(5000);
  check('restée devant la caméra : pas signalée de nouveau', (await events('?genre=personne')).length === 1);
  poser({ objets: [personne, { ...personne, boite: [0.6, 0.1, 0.2, 0.6] }] });
  check('une deuxième arrive : signalée', await jusqua(async () => (await events('?genre=personne'))[0]?.nombre === 2));

  poser({ objets: [{ genre: 'animal', nom: 'chien', score: 0.55, boite: [0.4, 0.5, 0.2, 0.2] }] });
  check('animal peu net : signalé après une seconde image', await jusqua(async () => (await events('?genre=animal'))[0]?.objets[0] === 'chien'));

  const voiture = { genre: 'vehicule', nom: 'voiture', score: 0.9, boite: [0.2, 0.3, 0.4, 0.4] };
  poser({ objets: [voiture], plaques: [{ texte: 'DK1234AB', score: 0.95, boite: [0.35, 0.6, 0.1, 0.04] }] });
  let p = await jusqua(async () => (await events('?genre=plaque'))[0]);
  check('plaque lue et reconnue comme autorisée', p?.plaque === 'DK1234AB' && p.connu === true && p.vehicule === 'Véhicule de service', p);
  check('véhicule signalé', (await events('?genre=vehicule')).length === 1);
  poser({ objets: [voiture], plaques: [{ texte: 'DK1234A8', score: 0.95, boite: [0.35, 0.6, 0.1, 0.04] }] });
  await attendre(4000);
  check('même plaque mal lue d’un caractère : pas de second signalement, ni du véhicule garé', (await events('?genre=plaque')).length === 1 && (await events('?genre=vehicule')).length === 1);
  poser({ objets: [voiture], plaques: [{ texte: 'TH9876C', score: 0.6, boite: [0.35, 0.6, 0.1, 0.04] }] });
  p = await jusqua(async () => (await events('?genre=plaque&plaque=th98'))[0]);
  check('plaque inconnue, confirmée par deux images, retrouvée par recherche', p?.plaque === 'TH9876C' && p.connu === false, p);

  const img = await fetch(`${B}/api/detection/events/${p.id}/image`, { headers: { Cookie: operator } });
  check('image de la détection pour une session', img.status === 200 && img.headers.get('content-type') === 'image/jpeg' && (await img.arrayBuffer()).byteLength > 10);
  const journal = await call(null, 'GET', '/events?vue=supervision');
  check('aucune plaque dans la vue libre', !/TH9876C|DK1234AB/.test(journal.text));

  await call(manager, 'POST', '/detection', { cameras: { [ptz]: {} } });
  const avant = (await events()).length;
  poser({ objets: [{ ...personne, boite: [0.3, 0.3, 0.2, 0.5] }, personne, personne] });
  await attendre(3000);
  check('caméra décochée : plus rien', (await events()).length === avant);

  check('gestionnaire : pas d’effacement total', (await call(manager, 'DELETE', '/detection/events')).status === 403);
  r = await call(admin, 'DELETE', '/detection/events');
  check('administrateur : tout effacé', r.status === 200 && r.body.effacees === avant && (await events()).length === 0, r.text);
  check('image effacée avec sa ligne', (await fetch(`${B}/api/detection/events/${p.id}/image`, { headers: { Cookie: operator } })).status === 404);
  const v = (await call(manager, 'GET', '/detection')).body.vehicules.find((x) => x.plaque === 'DK1234AB');
  check('véhicule retiré', (await call(manager, 'DELETE', `/detection/vehicles/${v.id}`)).body.every((x) => x.plaque !== 'DK1234AB'));
} catch (e) {
  check('déroulement', false, e.stack);
} finally {
  if (admin) {
    await call(admin, 'POST', '/detection', { actif: false }).catch(() => {});
    for (const id of ajoutees) await call(admin, 'DELETE', `/cameras/${id}`).catch(() => {});
  }
  sims.forEach((p) => p.kill());
  rmSync(tmp, { recursive: true, force: true });
  fin();
}
