// Boîtier de site : caméra simulée jointe à travers le programme du boîtier (tools/boitier.js), image fixe, vidéo en
// direct, rôles, supervision, coupure, nouveau code, retrait.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, login, call, check, attendre, sansSecret, sansIp, fin } from './outils.mjs';

const { connectWebSocket } = createRequire(import.meta.url)('../../core/websocket.js');
const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const dossier = mkdtempSync(join(tmpdir(), 'yax-boitier-'));
const FICHIER = join(dossier, 'boitier.json');
const enfants = [];
function lancer(args, env = {}) {
  const p = spawn(process.execPath, args, { cwd: RACINE, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.texte = '';
  p.stdout.on('data', (d) => { p.texte += d; });
  p.stderr.on('data', (d) => { p.texte += d; });
  enfants.push(p);
  return p;
}
const boitier = (...a) => lancer(['tools/boitier.js', ...a, '--essai'], { YAX_BOITIER_FICHIER: FICHIER });
async function jusqua(fn, ms = 10000) {
  const fin_ = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > fin_) return null; await attendre(200); }
}
const arreter = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill(); });

const admin = await login('admin'), gest = await login('manager');
let boite = null, camId = null;
try {
  lancer(['tools/mock-camera.js', '8190', '9654', 'admin', 'demo1234', 'onvif'], {});
  await attendre(800);

  let r = await call(null, 'POST', '/boxes', { name: 'Essai' });
  check('sans session : ajout d\'un boîtier refusé (401)', r.status === 401, r.status);
  r = await call(null, 'GET', '/boxes');
  check('sans session : liste refusée (401)', r.status === 401, r.status);
  r = await call(gest, 'POST', '/boxes', { name: 'Essai' });
  check('gestionnaire : ajout refusé (403)', r.status === 403, r.status);
  r = await call(admin, 'POST', '/boxes', { name: '' });
  check('nom obligatoire (400)', r.status === 400, r.status);
  r = await call(admin, 'POST', '/boxes', { name: 'Essai' }, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);

  r = await call(admin, 'POST', '/boxes', { name: 'Essai' });
  const code = r.body?.code;
  boite = r.body?.box?.id;
  check('boîtier ajouté, code YAXB1 rendu', r.status === 201 && /^YAXB1-/.test(code || ''), r.text);
  r = await call(admin, 'GET', '/boxes');
  check('liste : hors ligne, sans jeton ni empreinte', r.body?.[0]?.connected === false && sansSecret(r) && !r.text.includes('YAXB1'), r.text);

  const cam = { host: '127.0.0.1:8190', username: 'admin', password: 'demo1234', name: 'Caméra du boîtier', via: boite };
  r = await call(admin, 'POST', '/cameras', cam);
  check('boîtier hors ligne : ajout de caméra refusé, avec la raison', r.status === 409 && /hors ligne/.test(r.body?.error), r.text);
  r = await call(admin, 'POST', '/cameras', { ...cam, via: 'boitier-inconnu' });
  check('boîtier inconnu (400)', r.status === 400, r.status);

  r = await fetch(`${B}/b/${'x'.repeat(32)}`, { headers: { Connection: 'Upgrade', Upgrade: 'websocket' } }).catch((e) => e);
  const clair = await connectWebSocket(`${B.replace('http', 'ws')}/b/${'x'.repeat(32)}`).then(() => 0, (e) => e.status);
  check('liaison en HTTP refusée (403)', clair === 403, clair);

  let p = boitier(code);
  const enLigne = async () => (await call(admin, 'GET', '/boxes')).body?.[0]?.connected;
  check('le programme se raccorde avec le code', await jusqua(enLigne), p.texte);
  check('code gardé sur le boîtier, lisible par lui seul', (statSync(FICHIER).mode & 0o777) === 0o600);

  r = await call(admin, 'POST', '/cameras', cam);
  camId = r.body?.id;
  check('caméra détectée et ajoutée à travers le boîtier', r.status === 201 && r.body?.via === boite && r.body?.streams?.length > 0, r.text);
  check('ni lien du flux ni interface de la caméra', r.body?.rtspUrl === null && r.body?.webUrl === null, r.text);
  check('réponse sans mot de passe', !/"password"/.test(r.text) && !r.text.includes('demo1234'), r.text);
  r = await call(admin, 'POST', '/cameras', cam);
  check('même adresse sur le même boîtier : doublon (409)', r.status === 409, r.status);

  let img = await fetch(`${B}/api/cameras/${camId}/snapshot?vue=supervision`);
  let octets = Buffer.from(await img.arrayBuffer());
  check('image fixe à travers le boîtier', img.status === 200 && octets.length > 500 && /image/.test(img.headers.get('content-type')), `${img.status} ${octets.length}`);

  r = await call(null, 'GET', '/cameras?vue=supervision');
  const vue = r.body?.find((c) => c.id === camId);
  check('supervision : en ligne, sans boîtier ni adresse', vue?.online === true && !('via' in vue) && !('boxName' in vue) && sansIp(r), r.text);

  // go2rtc n'est pas dans le dépôt (bin/) : la vidéo en direct ne s'essaie que là où il est installé
  if ((await call(admin, 'GET', '/video')).body?.installed) {
    // Vidéo en direct : go2rtc lit le flux RTSP à travers le boîtier et envoie des images au lecteur
    const video = await (async () => {
      const ws = await connectWebSocket(`${B.replace('http', 'ws')}/api/cameras/${camId}/live`, { binary: true, maxPayload: 4e6 });
      let octetsVideo = 0, texte = '';
      ws.on('binary', (b) => { octetsVideo += b.length; });
      ws.on('message', (m) => { texte += m; });
      ws.send(JSON.stringify({ type: 'mse', value: 'avc1.640029,avc1.64002A,avc1.640033,hvc1.1.6.L153.B0' }));
      await jusqua(() => octetsVideo > 2000, 15000);
      ws.terminate();
      return { octetsVideo, texte };
    })().catch((e) => ({ octetsVideo: 0, texte: e.message }));
    check('vidéo en direct à travers le boîtier', video.octetsVideo > 2000, video);
  } else console.log('--  vidéo en direct à travers le boîtier : non essayée (go2rtc absent)');

  r = await call(admin, 'POST', '/cameras', { ...cam, host: '8.8.8.8', name: 'Dehors' });
  check('le boîtier refuse une adresse hors du réseau local', r.status === 502 && /Refusé : 8\.8\.8\.8/.test(p.texte), r.text);
  r = await call(admin, 'DELETE', `/boxes/${boite}`);
  check('retrait refusé tant qu\'il a des caméras (409)', r.status === 409, r.status);

  await arreter(p);
  await jusqua(async () => !(await enLigne()));
  await attendre(1100);
  img = await fetch(`${B}/api/cameras/${camId}/snapshot?vue=supervision`);
  const panne = await img.text();
  check('boîtier arrêté : l\'image dit qu\'il est hors ligne', img.status === 502 && /boîtier de site hors ligne/.test(panne), panne);

  p = boitier();
  check('relancé sans code : il reprend le code gardé', await jusqua(enLigne), p.texte);
  img = await fetch(`${B}/api/cameras/${camId}/snapshot?vue=supervision`);
  check('image de nouveau disponible', img.status === 200, img.status);

  r = await call(admin, 'POST', `/boxes/${boite}/code`);
  const nouveau = r.body?.code;
  check('nouveau code : différent de l\'ancien', r.status === 200 && nouveau && nouveau !== code, r.text);
  check('l\'ancien programme s\'arrête', await jusqua(() => p.exitCode !== null), p.texte);
  const vieux = boitier(code);
  check('l\'ancien code n\'est plus accepté', await jusqua(() => vieux.exitCode === 3) && /ne reconnaît plus/.test(vieux.texte), vieux.texte);
  p = boitier(nouveau);
  check('le nouveau code raccorde', await jusqua(enLigne), p.texte);

  // Centrale d'alarme et lecteurs par le même boîtier
  lancer(['tools/mock-alarm.js', '8195', 'admin', 'demo1234', '2']);
  lancer(['tools/mock-access.js', 'hikvision', '8196', 'admin', 'demo1234']);
  lancer(['tools/mock-access.js', 'dahua', '8197', 'admin', 'demo1234']);
  await attendre(1000);
  r = await call(admin, 'POST', '/alarms', { host: '127.0.0.1:8195', username: 'admin', password: 'demo1234', code: '4827', name: 'Centrale du boîtier', via: boite });
  const alarme = r.body?.id;
  check('centrale ajoutée à travers le boîtier', r.status === 201 && r.body?.via === boite && r.body?.zones?.length > 0 && r.body?.webUrl === null, r.text);
  const part = r.body?.subsystems?.[0]?.id;
  r = await call(admin, 'POST', `/alarms/${alarme}/command`, { action: 'arm', subsystem: part, mode: 'away', code: '4827' });
  check('armement à travers le boîtier', r.status === 200, r.text);
  const armee = await jusqua(async () => { const a = (await call(admin, 'GET', `/alarms/${alarme}`)).body; return a?.online && a.subsystems[0].arming !== 'disarm' ? a : null; }, 12000);
  check('état armé relevé', armee, (await call(admin, 'GET', `/alarms/${alarme}`)).text.slice(0, 300));
  r = await call(admin, 'POST', `/alarms/${alarme}/command`, { action: 'disarm', subsystem: part, code: '4827' });
  check('désarmement à travers le boîtier', r.status === 200, r.text);
  r = await call(null, 'GET', `/alarms/${alarme}?vue=supervision`);
  check('supervision : centrale sans boîtier ni adresse', r.status === 200 && !('via' in r.body) && !('boxName' in r.body) && sansIp(r), r.text.slice(0, 300));

  const terminaux = [];
  for (const [marque, port] of [['hikvision', 8196], ['dahua', 8197]]) {
    r = await call(admin, 'POST', '/access/terminals', { brand: 'auto', host: `127.0.0.1:${port}`, username: 'admin', password: 'demo1234', name: `Porte ${marque}`, via: boite });
    check(`lecteur ${marque} reconnu et ajouté à travers le boîtier`, r.status === 201 && r.body?.brand === marque && r.body?.via === boite && r.body?.webUrl === null, r.text);
    if (r.status !== 201) continue;
    terminaux.push(r.body.id);
    r = await call(admin, 'POST', `/access/terminals/${terminaux.at(-1)}/open`, { door: 1 });
    check(`porte ${marque} ouverte à travers le boîtier`, r.status === 200, r.text);
  }
  r = await call(admin, 'POST', '/access/terminals', { brand: 'zkteco', serial: 'ZK0001', via: boite });
  check('ZKTeco refusé par un boîtier (400)', r.status === 400, r.text);
  // Visage et empreinte pris par le lecteur, à travers le boîtier
  r = await call(admin, 'POST', '/access/users', { id: '990002', name: 'Essai Boîtier', doors: 'all' });
  check('personne ajoutée', r.status === 201, r.text);
  r = await call(admin, 'POST', '/access/users/990002/face', { terminal: terminaux[0] });
  check('photo prise par le lecteur à travers le boîtier', r.status === 200 && r.body?.user?.face?.source?.startsWith('capturée sur'), r.text);
  r = await call(admin, 'POST', '/access/users/990002/fingers', { terminal: terminaux[0], finger: 1 });
  check('empreinte lue par le lecteur à travers le boîtier', r.status === 200 && r.body?.user?.fingers?.[0]?.finger === 1, r.text);
  const envoyee = await jusqua(async () => (await (await fetch('http://127.0.0.1:8196/simulateur/etat')).json()).users.find((u) => u.id === '990002' && u.face && u.fingers.includes(1)), 20000);
  check('photo et empreinte envoyées au lecteur', envoyee, (await (await fetch('http://127.0.0.1:8196/simulateur/etat')).text()).slice(0, 300));
  await call(admin, 'DELETE', '/access/users/990002');
  r = await call(admin, 'GET', '/boxes');
  check('boîtier : appareils comptés', r.body?.[0]?.cameras === 1 && r.body[0].alarms === 1 && r.body[0].terminals === 2, r.text);
  lancer(['tools/mock-shelly.js', '8198', '', '3em']);
  await attendre(800);
  r = await call(admin, 'POST', '/meters', { host: '127.0.0.1:8198', name: 'Compteur du boîtier', via: boite });
  const compteur = r.body?.id;
  check('compteur général ajouté par le boîtier', r.status === 201 && r.body.powerKw === 30, r.text);
  r = await call(null, 'GET', '/meters?vue=supervision');
  check('supervision : compteur sans boîtier ni adresse', r.body?.[0]?.powerKw === 30 && !('via' in r.body[0]) && sansIp(r), r.text);
  await call(admin, 'DELETE', `/meters/${compteur}`);
  lancer(['tools/mock-compteur.js', '8196', '0123456789abcdef', '3.4', 'phase']);
  await attendre(800);
  r = await call(admin, 'POST', '/meters', { host: '127.0.0.1:8196', name: 'Compteur Wi-Fi du boîtier', phases: 1, protocol: 'cle-locale', deviceId: 'bfsimulateur0000000001', password: '0123456789abcdef', via: boite });
  check('compteur à clé locale ajouté à travers le boîtier', r.status === 201 && r.body.powerKw === 1.2 && r.body.boxName && /par boîtier/.test(r.body.protocol), r.text);
  if (r.status === 201) await call(admin, 'DELETE', `/meters/${r.body.id}`);
  r = await call(admin, 'DELETE', `/alarms/${alarme}`, { code: '4827' });
  check('centrale retirée', r.status === 200, r.text);
  for (const t of terminaux) await call(admin, 'DELETE', `/access/terminals/${t}`);

  // Recherche faite par le boîtier, puis module ajouté et commandé à travers lui
  lancer(['tools/mock-shelly.js', '8194', 'demo1234', 'lampe'], { MOCK_HOST: '127.0.0.1' });
  await attendre(800);
  r = await call(null, 'POST', `/boxes/${boite}/scan`, { kind: 'modules' });
  check('recherche sans session refusée (401)', r.status === 401, r.status);
  r = await call(gest, 'POST', `/boxes/${boite}/scan`, { kind: 'modules' });
  check('gestionnaire : recherche refusée (403)', r.status === 403, r.status);
  r = await call(admin, 'POST', `/boxes/${boite}/scan`, { kind: 'imprimantes' });
  check('recherche inconnue (400)', r.status === 400, r.status);
  r = await call(admin, 'POST', `/boxes/${boite}/scan`, { kind: 'modules' });
  const trouve = r.body?.items?.find((x) => x.address === '127.0.0.1:8194');
  check('le boîtier trouve le module, avec son modèle et sa protection', trouve?.supported && trouve.authEnabled === true && trouve.label && !trouve.known && /Recherche sur le réseau du site/.test(p.texte), `${JSON.stringify(trouve)} · ${p.texte.slice(-200)}`);
  check('recherche : ni secret ni marque', sansSecret(r) && !/shelly/i.test(r.text), r.text.slice(0, 400));

  const mod = { host: '127.0.0.1:8194', name: 'Lampe du boîtier', type: 'light', via: boite };
  r = await call(admin, 'POST', '/devices', mod);
  check('module protégé : mot de passe demandé', r.status === 502 || r.status === 400 || r.status === 401, r.text);
  r = await call(admin, 'POST', '/devices', { ...mod, password: 'demo1234' });
  const equip = r.body?.id;
  check('module ajouté à travers le boîtier', r.status === 201 && r.body?.via === boite && r.body?.online === true && !/"password"/.test(r.text), r.text);
  r = await call(admin, 'POST', '/devices', { ...mod, password: 'demo1234' });
  check('même module sur le même boîtier : doublon (409)', r.status === 409, r.text);
  const avant = (await call(admin, 'GET', `/devices/${equip}`)).body?.status?.output;
  r = await call(admin, 'POST', `/devices/${equip}/switch`, { on: !avant });
  check('commande du relais à travers le boîtier', r.status === 200 && r.body?.status?.output === !avant, r.text);
  r = await call(admin, 'POST', `/boxes/${boite}/scan`, { kind: 'modules' });
  check('recherche suivante : le module est marqué déjà ajouté', r.body?.items?.find((x) => x.address === '127.0.0.1:8194')?.known?.id === equip, r.text.slice(0, 400));
  r = await call(null, 'GET', '/devices?vue=supervision');
  const vueEq = r.body?.find((d) => d.id === equip);
  check('supervision : équipement sans boîtier ni adresse', vueEq && !('via' in vueEq) && !('boxName' in vueEq) && !('host' in vueEq) && sansIp(r), r.text.slice(0, 400));
  for (const [kind, liste] of [['cameras', 'cameras'], ['alarm', 'items'], ['access', 'items']]) {
    r = await call(admin, 'POST', `/boxes/${boite}/scan`, { kind });
    check(`recherche « ${kind} » transmise au boîtier`, r.status === 200 && Array.isArray(r.body?.[liste]) && r.body.savedNetworks === '', r.text);
  }
  r = await call(admin, 'POST', `/boxes/${boite}/scan`, { kind: 'modules', networks: '8.8.8.0/24' }, {});
  check('autre réseau public refusé (400)', r.status === 400 && /réseau privé/.test(r.body?.error), r.text);
  r = await call(admin, 'POST', `/boxes/${boite}/scan`, { kind: 'modules', networks: '192.168.20.0/28' });
  check('autre réseau retenu et transmis au boîtier', r.status === 200 && r.body?.savedNetworks === '192.168.20.0/28' && /autres réseaux : 192\.168\.20\.0\/28/.test(p.texte), r.text);
  r = await call(admin, 'POST', `/boxes/${boite}/scan`, { kind: 'cameras' });
  check('autre réseau gardé pour le boîtier', r.status === 200 && r.body?.savedNetworks === '192.168.20.0/28', r.text);
  r = await call(admin, 'POST', `/boxes/${boite}/scan`, { kind: 'modules', networks: '' });
  check('autre réseau retiré', r.status === 200 && r.body?.savedNetworks === '', r.text);
  r = await call(admin, 'GET', '/boxes');
  check('boîtier : module compté', r.body?.[0]?.modules === 1, r.text);
  r = await call(admin, 'DELETE', `/devices/${equip}`);
  check('équipement retiré', r.status === 200, r.text);

  await arreter(p);
  rmSync(FICHIER);
  const enreg = boitier(nouveau, '--enregistrer');
  check('--enregistrer : vérifie, garde le code et s\'arrête', await jusqua(() => enreg.exitCode === 0) && statSync(FICHIER).size > 0, enreg.texte);
  p = boitier();
  check('puis démarre sans code', await jusqua(enLigne), p.texte);

  r = await call(admin, 'DELETE', `/cameras/${camId}`);
  camId = null;
  check('caméra retirée', r.status === 200, r.status);
  r = await call(admin, 'DELETE', `/boxes/${boite}`);
  boite = null;
  check('boîtier retiré', r.status === 200, r.text);
  check('le programme retiré s\'arrête', await jusqua(() => p.exitCode !== null) && /retiré/.test(p.texte), p.texte);

  r = await call(admin, 'GET', '/events');
  const journal = (r.body?.events || r.body || []).map((e) => e.text).join('\n');
  check('journal : ajout, raccordement, nouveau code, retrait', /ajouté/.test(journal) && /raccordé/.test(journal) && /nouveau code/.test(journal) && /retiré/.test(journal), journal.slice(0, 300));
} finally {
  if (camId) await call(admin, 'DELETE', `/cameras/${camId}`);
  if (boite) await call(admin, 'DELETE', `/boxes/${boite}`);
  for (const p of enfants) await arreter(p);
  rmSync(dossier, { recursive: true, force: true });
}
fin();
