// Outil de raccordement (tools/raccordement.js) sur le banc : code de raccordement rendu par la passerelle (adresse,
// empreinte de l'autorité, une seule fois), page de l'outil protégée (clé, cookie, nom d'hôte, origine), simulateurs
// raccordés de bout en bout (mot de passe défini, autorité et adresse écrites, redémarrage, équipement en ligne), refus
// sans écriture (code faux, empreinte fausse, mot de passe absent ou refusé, MQTT, autre serveur), nouvelle adresse,
// rétablissement, réglages gardés en 0600 sans secret. Équipements retirés et processus arrêtés à la fin.
import { spawn } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login, sansSecret } from './outils.mjs';

const require = createRequire(import.meta.url);
const { readCode } = require('../../modules/energie/adapter/raccordement.js');
const { ShellyClient } = require('../../modules/energie/adapter/shelly.js');
const RACINE = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const dir = mkdtempSync(join(tmpdir(), 'yax-raccordement-'));
const FICHIER = join(dir, 'outil', 'raccordements.json');
const procs = [], created = [];
const PW = crypto.randomBytes(9).toString('base64url');    // mot de passe défini par l'outil (essai)
const PW2 = crypto.randomBytes(9).toString('base64url');   // mot de passe d'origine du second simulateur (essai)
const A = await login('admin');

function start(args, env = {}) {
  const p = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = '';
  p.stdout.on('data', (d) => { p.log += d; });
  p.stderr.on('data', (d) => { p.log += d; });
  procs.push(p);
  return p;
}
const module = (port, password = '', env = {}) => start([join(RACINE, 'tools', 'mock-shelly.js'), String(port), password, 'clim'], { MOCK_HOST: '127.0.0.1', MOCK_BLU: '0', ...env });
const stop = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill(); });
async function until(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await attendre(250); } return Boolean(await fn()); }
const device = async (id) => (await call(A, 'GET', `/devices/${id}`)).body;
const wsConfig = (port, password) => new ShellyClient({ host: `127.0.0.1:${port}`, password }).callPost('Ws.GetConfig');

// Requête vers la page de l'outil (nom d'hôte et origine choisis)
let TOOL = '', PORT = 0, CK = '';
function tool(method, path, body, { cookie = CK, origin = TOOL, host } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const headers = { Host: host || `127.0.0.1:${PORT}`, ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}),
      ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) };
    const q = http.request({ host: '127.0.0.1', port: PORT, method, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString(); let j = null; try { j = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, body: j }); });
    });
    q.on('error', reject);
    q.end(data);
  });
}
async function job(kind, body) {
  const r = await tool('POST', `/api/${kind}`, body);
  if (r.status !== 202) return { refused: r.status, error: r.body?.error };
  let j = r.body.job;
  const t = Date.now();
  while (!j.done && Date.now() - t < 45000) { await attendre(300); j = (await tool('GET', '/api/travail')).body.job; }
  return j;
}
const failedAt = (j) => j.steps?.find((s) => s.state === 'echec')?.key;

try {
  // ---------- Code de raccordement rendu par la passerelle ----------
  const der = Buffer.from(await (await fetch(`${B}/certificat/yaxaanaal-autorite.crt`)).arrayBuffer());
  const fp = crypto.createHash('sha256').update(der).digest('base64url');
  let r = await call(A, 'POST', '/devices', { internet: true, name: 'Prise raccordement 1', type: 'outlet', building: 'Bâtiment essai', room: 'Salle 7' });
  const id1 = r.body?.id; if (id1) created.push(id1);
  const code1 = r.body?.linkCode || '';
  let c1 = null; try { c1 = readCode(code1, { loopback: true }); } catch {}
  check('création : code de raccordement rendu', r.status === 201 && c1 && c1.url === r.body.linkUrl && r.body.linkCa === true, r.body);
  check('code : empreinte de l\'autorité de la passerelle et nom de l\'équipement', c1?.fp === fp && c1?.name === 'Prise raccordement 1', c1);
  r = await call(A, 'GET', `/devices/${id1}`);
  check('fiche : code jamais relu', !('linkCode' in (r.body || {})) && !r.text.includes(c1?.token || '§'));
  r = await call(A, 'POST', '/devices', { internet: true, name: 'Prise raccordement 2', type: 'outlet' });
  const id2 = r.body?.id; if (id2) created.push(id2);
  const code2 = r.body?.linkCode || '';

  // ---------- Page de l'outil : clé, cookie, nom d'hôte, origine ----------
  module(8291);
  module(8292, PW2, { MOCK_LIEN: `wss://127.0.0.1:9/m/${'A'.repeat(32)}` });
  module(8293, '', { MOCK_MQTT_CA: '1' });
  const outil = start([join(RACINE, 'tools', 'raccordement.js'), '--sans-navigateur', '--essai'], { YAX_RACCORDEMENT_FICHIER: FICHIER });
  check('outil : adresse de la page affichée', await until(() => /Page : http:\/\/127\.0\.0\.1:\d+\/ouvrir\?cle=/.test(outil.log), 8000), outil.log);
  const page = outil.log.match(/Page : (http:\/\/127\.0\.0\.1:(\d+)\/ouvrir\?cle=([A-Za-z0-9_-]+))/);
  PORT = Number(page?.[2]); TOOL = `http://127.0.0.1:${PORT}`;
  const KEY = page?.[3] || '';
  r = await tool('GET', '/api/etat', undefined, { cookie: '' });
  check('outil : sans la clé, refusé (401)', r.status === 401, r.status);
  r = await tool('GET', `/ouvrir?cle=${'x'.repeat(KEY.length)}`, undefined, { cookie: '' });
  check('outil : clé fausse refusée (403)', r.status === 403, r.status);
  r = await tool('GET', `/ouvrir?cle=${KEY}`, undefined, { cookie: '' });
  const sc = String(r.headers['set-cookie'] || '');
  CK = sc.split(';')[0];
  check('outil : clé acceptée, cookie HttpOnly SameSite=Strict', r.status === 302 && /HttpOnly/.test(sc) && /SameSite=Strict/.test(sc) && CK.length > 20, sc);
  r = await tool('GET', '/api/etat', undefined, { host: `evil.example:${PORT}` });
  check('outil : autre nom d\'hôte refusé (rebond DNS)', r.status === 403, r.status);
  r = await tool('POST', '/api/recherche', {}, { origin: 'http://evil.example' });
  check('outil : autre origine refusée', r.status === 403, r.status);
  r = await tool('POST', '/api/recherche', {}, { origin: null });
  check('outil : écriture sans origine refusée', r.status === 403, r.status);
  r = await tool('GET', '/..%2F..%2Fconfig.json');
  check('outil : seuls ses propres fichiers sont servis', r.status === 404, r.status);
  r = await tool('GET', '/__proto__');
  check('outil : nom d\'objet interne refusé proprement (404)', r.status === 404, r.status);
  r = await tool('GET', '/');
  check('outil : page servie avec une politique de contenu stricte', r.status === 200 && /Raccordement des modules/.test(r.text) && /frame-ancestors 'none'/.test(r.headers['content-security-policy'] || ''), r.status);

  // ---------- Recherche (simulateurs de ce PC) et adresse saisie ----------
  r = await tool('POST', '/api/recherche', {});
  check('recherche : simulateurs trouvés', r.status === 200 && ['127.0.0.1:8291', '127.0.0.1:8292'].every((a) => r.body.modules.some((m) => m.address === a)), r.body?.modules?.map((m) => m.address));
  r = await tool('POST', '/api/modules', { address: '127.0.0.1:8291' });
  const m1 = r.body?.modules?.find((m) => m.address === '127.0.0.1:8291');
  check('adresse saisie : module listé, sans mot de passe', m1 && m1.supported && m1.authEnabled === false && m1.label === '1PM Gen3', m1);
  r = await tool('POST', '/api/modules', { address: '127.0.0.1:1' });
  check('adresse saisie injoignable : message clair', r.status === 502 && /Aucun module ne répond/.test(r.body?.error || ''), r.body);

  // ---------- Refus sans écriture dans le module ----------
  let j = await job('raccorder', { address: '127.0.0.1:8291', code: 'YAXM1-abc', newPassword: PW, newPassword2: PW });
  check('code invalide : refus', j.done && !j.ok && /Code de raccordement invalide/.test(j.error), j);
  const forged = `YAXM1-${Buffer.from(JSON.stringify({ u: c1.url, f: crypto.createHash('sha256').update('autre').digest('base64url') })).toString('base64url')}`;
  j = await job('raccorder', { address: '127.0.0.1:8291', code: forged, newPassword: PW, newPassword2: PW });
  check('empreinte fausse : refus à l\'étape plateforme', !j.ok && failedAt(j) === 'plateforme' && /ne correspond pas/.test(j.error), j);
  j = await job('raccorder', { address: '127.0.0.1:8291', code: code1 });
  check('module sans mot de passe : nouveau mot de passe exigé', !j.ok && j.needPassword === true, j);
  check('refus : module inchangé (liaison désactivée, sans mot de passe)', (await wsConfig(8291, '')).enable === false);
  j = await job('raccorder', { address: '127.0.0.1:8293', code: code2, newPassword: PW, newPassword2: PW });
  check('MQTT avec autorité déposée : refus, rien modifié', !j.ok && /MQTT/.test(j.error) && (await (await fetch('http://127.0.0.1:8293/shelly')).json()).auth_en === false, j.error);

  // ---------- Raccordement complet ----------
  const run1 = await tool('POST', '/api/raccorder', { address: '127.0.0.1:8291', code: code1, newPassword: PW, newPassword2: PW });
  check('raccordement lancé', run1.status === 202, run1.body);
  r = await tool('POST', '/api/retablir', { address: '127.0.0.1:8292', password: PW2 });
  check('une opération à la fois (409)', r.status === 409, r.status);
  r = await tool('GET', '/api/etat');
  check('état pendant l\'opération : ni mot de passe, ni code', !r.text.includes(PW) && !r.text.includes(code1.slice(6, 40)) && !r.text.includes(c1.token) && sansSecret(r), r.text.slice(0, 200));
  j = run1.body.job;
  for (const t = Date.now(); !j.done && Date.now() - t < 45000;) { await attendre(300); j = (await tool('GET', '/api/travail')).body.job; }
  check('raccordé : toutes les étapes faites', j.ok && j.steps.every((s) => s.state === 'fait'), j);
  check('passerelle : équipement en ligne par Internet', await until(async () => (await device(id1))?.online, 15000));
  let e = await wsConfig(8291, '').catch((x) => x);
  check('module : mot de passe désormais exigé', e instanceof Error && /mot de passe/i.test(e.message), e);
  const ws1 = await wsConfig(8291, PW);
  check('module : adresse et vérification par l\'autorité déposée', ws1.enable === true && ws1.server === c1.url && ws1.ssl_ca === 'user_ca.pem', ws1);
  r = await tool('GET', '/api/etat');
  const row = r.body.modules.find((m) => m.address === '127.0.0.1:8291');
  check('liste : module marqué raccordé, mot de passe activé', row?.kept?.linkedAt > 0 && row.authEnabled === true && row.kept.name === 'Prise raccordement 1', row);
  const st = statSync(FICHIER), txt = readFileSync(FICHIER, 'utf8');
  check('réglages gardés : fichier 0600, dossier 0700', (st.mode & 0o777) === 0o600 && (statSync(dirname(FICHIER)).mode & 0o777) === 0o700, (st.mode & 0o777).toString(8));
  check('réglages gardés : ancien réglage, ni jeton, ni mot de passe, ni code', /"enable": false/.test(txt) && !txt.includes(c1.token) && !txt.includes(PW) && !txt.includes('YAXM1'), txt.slice(0, 300));

  // ---------- Nouvelle adresse : le module suit, l'ancienne cesse de marcher ----------
  r = await call(A, 'POST', `/devices/${id1}/link`, {});
  const c1b = readCode(r.body?.linkCode || '', { loopback: true });
  check('nouvelle adresse : nouveau code', r.status === 200 && c1b.token !== c1.token && c1b.fp === fp, r.body);
  j = await job('raccorder', { address: '127.0.0.1:8291', code: r.body.linkCode, password: `${PW}x` });
  check('mot de passe refusé : refus clair, rien écrit', !j.ok && /refusé/.test(j.error) && (await wsConfig(8291, PW)).server === c1.url, j.error);
  j = await job('raccorder', { address: '127.0.0.1:8291', code: r.body.linkCode, password: PW });
  check('nouvelle adresse écrite, mot de passe gardé (étape sautée)', j.ok && j.steps.find((s) => s.key === 'motdepasse').state === 'saute' && (await wsConfig(8291, PW)).server === c1b.url, j);
  check('passerelle : de nouveau en ligne', await until(async () => (await device(id1))?.online, 15000));
  check('réglages gardés : toujours celui d\'origine', /"enable": false/.test(readFileSync(FICHIER, 'utf8')));

  // ---------- Module déjà réglé vers un autre serveur ----------
  j = await job('raccorder', { address: '127.0.0.1:8292', code: code2, password: PW2 });
  check('autre serveur : confirmation demandée, rien écrit', !j.ok && j.needReplace === '127.0.0.1:9' && (await wsConfig(8292, PW2)).server.includes('127.0.0.1:9'), j);
  j = await job('raccorder', { address: '127.0.0.1:8292', code: code2, password: PW2, replace: true });
  check('autre serveur remplacé après confirmation', j.ok && await until(async () => (await device(id2))?.online, 15000), j);

  // ---------- Rétablissement ----------
  j = await job('retablir', { address: '127.0.0.1:8292', password: PW2 });
  const ws2 = await wsConfig(8292, PW2);
  check('rétabli : ancien serveur remis', j.ok && ws2.enable === true && ws2.server === `wss://127.0.0.1:9/m/${'A'.repeat(32)}` && ws2.ssl_ca === 'ca.pem', ws2);
  check('rétabli : la passerelle ne joint plus le module', await until(async () => (await device(id2))?.online === false, 15000));
  check('rétabli : mot de passe d\'origine du module laissé', (await (await fetch('http://127.0.0.1:8292/shelly')).json()).auth_en === true);
  j = await job('retablir', { address: '127.0.0.1:8291', password: PW });
  check('rétabli : liaison désactivée comme à l\'origine', j.ok && (await wsConfig(8291, PW)).enable === false, j);
  check('rétabli : mot de passe défini par l\'outil retiré', (await (await fetch('http://127.0.0.1:8291/shelly')).json()).auth_en === false);
  r = await tool('GET', '/api/etat');
  check('rétabli : plus de réglage gardé', !r.body.modules.some((m) => m.kept) && Object.keys(JSON.parse(readFileSync(FICHIER, 'utf8')).modules).length === 0, r.body.modules.map((m) => m.kept));
  check('terminal de l\'outil : ni mot de passe, ni code, ni jeton', ![PW, PW2, c1.token, c1b.token, code1.slice(6, 40), code2.slice(6, 40)].some((x) => outil.log.includes(x)), outil.log);
} finally {
  for (const p of procs) await stop(p);
  for (const x of created) await call(A, 'DELETE', `/devices/${x}`);
  rmSync(dir, { recursive: true, force: true });
}
check('fin : fichier temporaire retiré', !existsSync(dir));
fin();
