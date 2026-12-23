// Modules raccordés par Internet, sur le banc : ajout par l'administrateur seul, adresse de raccordement rendue une fois,
// HTTPS obligatoire, jeton inconnu refusé, simulateur raccordé (mesures, commandes, journal avec l'auteur), autre module
// refusé, coupure et retour, nouvelle adresse, retrait. Rien d'autre sur le banc n'est modifié (équipements retirés à la fin).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login, sansIp, sansSecret } from './outils.mjs';

const require = createRequire(import.meta.url);
const { connectWebSocket } = require('../../core/websocket.js');
const RACINE = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const dir = mkdtempSync(join(tmpdir(), 'yax-liens-'));
const mocks = [];

const A = await login('admin');
const G = await login('manager');
const O = await login('operator');

// Simulateur raccordé par Internet (port HTTP propre, donc identité propre)
function module(port, url, profil = 'clim') {
  const p = spawn(process.execPath, [join(RACINE, 'tools', 'mock-shelly.js'), String(port), '', profil],
    { env: { ...process.env, MOCK_HOST: '127.0.0.1', MOCK_BLU: '0', MOCK_LIEN: url, MOCK_LIEN_CA: join(dir, 'ca.der') }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = '';
  p.stdout.on('data', (d) => { p.log += d; });
  p.stderr.on('data', (d) => { p.log += d; });
  mocks.push(p);
  return p;
}
const stopModule = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill(); });
const device = async (id) => (await call(A, 'GET', `/devices/${id}`)).body;
async function until(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await attendre(250); } return Boolean(await fn()); }
const status = (url) => connectWebSocket(url, { ca: caPem }).then((ws) => { ws.close(); return 101; }, (e) => e.status);
let caPem = null;

const created = [];
try {
  // Autorité HTTPS du banc (comme l'autorité déposée dans un vrai module)
  const der = Buffer.from(await (await fetch(`${B}/certificat/yaxaanaal-autorite.crt`)).arrayBuffer());
  writeFileSync(join(dir, 'ca.der'), der);
  caPem = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;

  // ---------- Ajout ----------
  const body = { internet: true, name: 'Prise essai Internet', type: 'outlet', building: 'Bâtiment essai', room: 'Salle 9' };
  let r = await call(O, 'POST', '/devices', body);
  check('opérateur : ajout par Internet refusé (403)', r.status === 403, r.status);
  r = await call(G, 'POST', '/devices', body);
  check('gestionnaire : ajout par Internet refusé (403)', r.status === 403, r.status);
  r = await call(null, 'POST', '/devices', body);
  check('sans session : refusé (401)', r.status === 401, r.status);
  r = await call(A, 'POST', '/devices', body, { origine: 'http://autre.example' });
  check('autre origine : refusé (403)', r.status === 403, r.status);
  r = await call(A, 'POST', '/devices', { internet: true, name: '  ' });
  check('nom vide : refusé (400)', r.status === 400, r.body);
  r = await call(A, 'POST', '/devices', body);
  const id = r.body?.id, url = r.body?.linkUrl || '', token = url.split('/m/')[1] || '';
  if (id) created.push(id);
  check('administrateur : équipement créé (201)', r.status === 201 && r.body.internet === true, r.body);
  check('adresse de raccordement : wss, port HTTPS, jeton de 32 signes', /^wss:\/\/127\.0\.0\.1:\d+\/m\/[A-Za-z0-9_-]{32}$/.test(url), url);
  check('en attente de raccordement, hors ligne', r.body?.link?.state === 'waiting' && r.body.online === false, r.body?.link);

  r = await call(A, 'GET', '/devices');
  check('liste du back-office : jeton absent, ni empreinte', !r.text.includes(token) && sansSecret(r), r.text.slice(0, 200));
  r = await call(A, 'GET', `/devices/${id}`);
  check('fiche : adresse de raccordement jamais relue', !r.text.includes(token) && !('linkUrl' in r.body));
  r = await call(null, 'GET', '/devices?vue=supervision');
  const front = r.body?.find?.((d) => d.id === id);
  check('supervision : équipement en attente, sans adresse ni jeton', front && front.link?.state === 'waiting' && !('host' in front) && !r.text.includes(token) && sansSecret(r) && sansIp(r), front);
  r = await call(A, 'GET', '/alerts');
  check('en attente : aucune alerte « injoignable »', !r.body.some((a) => a.deviceId === id), r.body.filter((a) => a.deviceId === id));
  let ev = await call(A, 'GET', '/events?limit=30');
  check('journal : ajout « par Internet » avec son auteur, sans jeton', ev.body.some((e) => e.deviceId === id && e.kind === 'added' && e.detail === 'par Internet' && /Essai administrateur/.test(e.by || '')) && !ev.text.includes(token));

  // ---------- Refus avant toute liaison ----------
  const httpUrl = url.replace(/^wss:\/\/([^/]+):\d+/, `ws://$1:${new URL(B).port}`);
  check('liaison en HTTP (sans chiffrement) : refusée (403)', await status(httpUrl) === 403);
  check('jeton inconnu : refusé (404)', await status(url.replace(/\/m\/.*/, `/m/${'A'.repeat(32)}`)) === 404);

  // ---------- Module raccordé ----------
  const m1 = module(8191, url);
  check('module raccordé : en ligne', await until(async () => (await device(id))?.online), m1.log);
  let d = await device(id);
  check('liaison « connecté », modèle et mesures lus', d.link?.state === 'connected' && d.modelLabel === '1PM Gen3' && typeof d.status?.apower === 'number', { link: d.link, m: d.modelLabel });
  ev = await call(A, 'GET', '/events?limit=30');
  check('journal : première connexion du module', ev.body.some((e) => e.deviceId === id && e.kind === 'admin' && /raccordé par Internet/.test(e.text)));

  r = await call(A, 'POST', `/devices/${id}/switch`, { on: false });
  check('commande par Internet : acceptée', r.status === 200, r.body);
  check('commande par Internet : relais éteint', await until(async () => (await device(id))?.status?.output === false, 8000));
  ev = await call(A, 'GET', '/events?limit=30');
  const off = ev.body.find((e) => e.deviceId === id && e.kind === 'off');
  check('journal : arrêt attribué au back-office et à son auteur', off && off.detail === 'espace client Yaxaanaal' && /Essai administrateur/.test(off.by || ''), off);
  r = await call(A, 'POST', `/devices/${id}/switch`, { on: true });
  await until(async () => (await device(id))?.status?.output === true, 8000);
  r = await call(A, 'POST', `/devices/${id}/timer`, { minutes: 30 });
  check('minuterie par Internet : posée', r.status === 200 && await until(async () => (await device(id))?.status?.timerEndsAt > Date.now(), 8000), r.body);
  await call(A, 'POST', `/devices/${id}/timer`, { minutes: 0 });
  r = await call(A, 'POST', `/devices/${id}/address`, { address: '10.0.0.9' });
  check("« Mettre à jour l'adresse » : sans objet (409)", r.status === 409, r.body);

  // ---------- Autre module avec la même adresse ----------
  const intrus = module(8192, url);
  check('autre module : refusé, journal', await until(async () => (await call(A, 'GET', '/events?limit=30')).body.some((e) => e.deviceId === id && /autre module refusée/.test(e.text)), 8000), intrus.log);
  d = await device(id);
  check('le module raccordé reste en ligne', d.online && d.link.state === 'connected');
  await stopModule(intrus);

  // ---------- Coupure d'Internet sur le site, puis retour ----------
  await fetch('http://127.0.0.1:8191/sim/power?off=4&net=1');
  check('coupure : hors ligne, liaison coupée', await until(async () => { const x = await device(id); return !x.online && x.link.state === 'disconnected'; }, 8000));
  r = await call(A, 'GET', '/alerts');
  check('coupure : alerte « injoignable »', r.body.some((a) => a.deviceId === id && /injoignable/.test(a.title)), r.body.map((a) => a.title));
  check('retour : de nouveau en ligne', await until(async () => (await device(id))?.online, 20000), m1.log.slice(-300));

  // ---------- Nouvelle adresse ----------
  r = await call(O, 'POST', `/devices/${id}/link`, {});
  check('opérateur : nouvelle adresse refusée (403)', r.status === 403, r.status);
  r = await call(A, 'POST', `/devices/${id}/link`, {}, { origine: 'http://autre.example' });
  check('nouvelle adresse depuis une autre origine : refusée (403)', r.status === 403 && (await device(id)).online, r.status);
  r = await call(A, 'POST', `/devices/clim-salle-1/link`, {});
  check('module du réseau local : pas d\'adresse de raccordement (409)', r.status === 409, r.status);
  r = await call(A, 'POST', `/devices/${id}/link`, {});
  const url2 = r.body?.linkUrl || '';
  check('administrateur : nouvelle adresse, différente', r.status === 200 && /\/m\/[A-Za-z0-9_-]{32}$/.test(url2) && url2 !== url, r.body);
  check('ancienne adresse : module déconnecté et refusé', await until(async () => !(await device(id))?.online, 8000) && await status(url) === 404);
  d = await device(id);
  check('nouvelle adresse : équipement « en attente », sans alerte', d.link?.state === 'waiting' && !(await call(A, 'GET', '/alerts')).body.some((a) => a.deviceId === id), d.link);
  ev = await call(A, 'GET', '/events?limit=30');
  check('journal : nouvelle adresse avec son auteur, sans jeton', ev.body.some((e) => e.deviceId === id && /nouvelle adresse de raccordement/.test(e.text) && /Essai administrateur/.test(e.by || '')) && !ev.text.includes(url2.split('/m/')[1]));
  await stopModule(m1);
  const m2 = module(8193, url2);
  check('nouvelle adresse : un autre module prend la place', await until(async () => (await device(id))?.online, 15000), m2.log);

  // ---------- Retrait ----------
  r = await call(A, 'DELETE', `/devices/${id}`);
  check('retrait : accepté', r.status === 200, r.body);
  created.length = 0;
  check('retrait : adresse refusée ensuite (404)', await until(async () => await status(url2) === 404, 8000));
  await stopModule(m2);

  // ---------- Module à deux relais ----------
  r = await call(A, 'POST', '/devices', { internet: true, name: 'Salle 9 double', type: 'light', building: 'Bâtiment essai' });
  const id2 = r.body?.id, url3 = r.body?.linkUrl || '';
  if (id2) created.push(id2);
  const m3 = module(8194, url3, '2pm');
  check('deux relais : premier relais en ligne', await until(async () => (await device(id2))?.online, 15000), m3.log);
  check('deux relais : le second est signalé', JSON.stringify((await device(id2)).missingChannels) === '[1]', (await device(id2)).missingChannels);
  r = await call(A, 'POST', `/devices/${id2}/channels`, {});
  const id3 = r.body?.added?.[0]?.id;
  if (id3) created.push(id3);
  check('deux relais : second relais ajouté, en ligne par la même liaison', r.status === 201 && r.body.added[0].internet && await until(async () => (await device(id3))?.online, 8000), r.body);
  await call(A, 'POST', `/devices/${id3}/switch`, { on: false });
  check('deux relais : commande du second relais seul', await until(async () => (await device(id3))?.status?.output === false && (await device(id2))?.status?.output === true, 8000));
  await call(A, 'DELETE', `/devices/${id3}`);
  check('deux relais : un relais retiré, la liaison reste', await status(url3) !== 404 && (await device(id2)).online);
  await call(A, 'DELETE', `/devices/${id2}`);
  created.length = 0;
  check('deux relais : dernier relais retiré, adresse refusée (404)', await until(async () => await status(url3) === 404, 8000));
  await stopModule(m3);
} finally {
  for (const p of mocks) await stopModule(p);
  for (const x of created) await call(A, 'DELETE', `/devices/${x}`);
  rmSync(dir, { recursive: true, force: true });
}
fin();
