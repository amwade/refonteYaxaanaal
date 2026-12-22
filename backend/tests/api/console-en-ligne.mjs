// Console centrale sur un serveur en ligne (lot 5 de la vente en SaaS) : console `hosted` lancée ici sur les ports du banc + 6,
// site = passerelle ordinaire sur les ports + 7. Vérifie : adresse publique proposée dans les clés, clé portant l'autorité de la
// console, rattachement du site par cette clé, état reçu, site « hors de l'hébergeur » simulé par l'en-tête X-Forwarded-For
// (inscription, état, commande refusée sans jeton, 5 clés fausses → 423), état sans adresse IP, reprise du site après un
// redémarrage de la console. Tout est arrêté et effacé à la fin.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, attendre, check, fin } from './outils.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PORT = Number(new URL(B).port) || 80;
const HTTPS_PORT = Number(process.env.BANC_HTTPS) || 3444;
const PC = PORT + 6, HC = HTTPS_PORT + 6, PS = PORT + 7, HS = HTTPS_PORT + 7;
const PUBLIQUE = '203.0.113.7'; // plage réservée à la documentation
const DIR = mkdtempSync(join(os.tmpdir(), 'yax-console-'));
const procs = [];

function req(url, method = 'GET', body, headers = {}, ca) {
  const u = new URL(url), lib = u.protocol === 'https:' ? https : http;
  const data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
  return new Promise((ok, ko) => {
    const r = lib.request(u, { method, ca, headers: { Origin: u.origin, ...(data && { 'Content-Type': 'application/json', 'Content-Length': data.length }), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let parsed = null; try { parsed = JSON.parse(text); } catch {}
        ok({ status: res.statusCode, body: parsed, text, cookie: (res.headers['set-cookie'] || [])[0]?.split(';')[0] || null });
      });
    });
    r.on('error', ko);
    r.setTimeout(20000, () => r.destroy(new Error('délai dépassé')));
    if (data) r.write(data);
    r.end();
  });
}
const stop = (p) => new Promise((r) => { if (!p || p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill('SIGTERM'); });
async function until(fn, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await attendre(250); } return Boolean(await fn()); }
function lancer(dir, port, httpsPort) {
  const p = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, YAX_CONFIG: join(dir, 'config.json'), PORT: String(port), HTTPS_PORT: String(httpsPort) }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = ''; p.stdout.on('data', (c) => { p.log += c; }); p.stderr.on('data', (c) => { p.log += c; });
  procs.push(p);
  return p;
}
function preparer(nom, port, httpsPort, extra, video) {
  const dir = join(DIR, nom), cfg = JSON.parse(readFileSync(join(ROOT, 'config.exemple.json'), 'utf8'));
  Object.assign(cfg, { port, dataDir: 'data', pollIntervalSeconds: 2, https: { enabled: true, port: httpsPort, ...extra.https }, video, ...extra.rest });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'config.json'), JSON.stringify(cfg, null, 2));
  return dir;
}

let con = null, site = null;
try {
  const dirC = preparer('console', PC, HC, { https: { addresses: [PUBLIQUE] }, rest: { siteName: 'Console en ligne', hosted: true } }, { apiPort: 1994, webrtcPort: 8565 });
  const dirS = preparer('site', PS, HS, { https: {}, rest: { siteName: 'Site essai' } }, { apiPort: 1995, webrtcPort: 8566 });
  const C = `http://127.0.0.1:${PC}`, CS = `https://127.0.0.1:${HC}`, S = `http://127.0.0.1:${PS}`;
  con = lancer(dirC, PC, HC);
  site = lancer(dirS, PS, HS);
  const up = async (u) => until(async () => { try { return (await req(`${u}/api/auth/me`)).status === 200; } catch { return false; } }, 20000);
  check('console en ligne et site démarrés', (await up(C)) && (await up(S)), `${con.log.slice(-300)} ${site.log.slice(-300)}`);
  const CA = readFileSync(join(dirC, 'data', 'tls', 'ca.crt'));

  const compte = async (base) => {
    let r = await req(`${base}/api/auth/setup`, 'POST', { name: 'Administrateur essai', username: 'admin.essai', password: 'motdepasse-essai-5' });
    if (!r.cookie) r = await req(`${base}/api/auth/login`, 'POST', { username: 'admin.essai', password: 'motdepasse-essai-5' });
    return r.cookie;
  };
  const A = await compte(C), AS = await compte(S);
  check('sessions administrateur ouvertes', Boolean(A && AS));
  const api = (cookie, base, method, path, body, headers) => req(`${base}/api${path}`, method, body, { Cookie: cookie, ...headers });

  // ---------- Adresse proposée : celle du certificat public, pas une adresse du réseau de l'hébergeur ----------
  let r = await api(A, C, 'GET', '/sites');
  check('console en ligne : adresse proposée = adresse publique du certificat', r.status === 200 && r.body?.defaultUrl === `https://${PUBLIQUE}:${HC}`, r.body?.defaultUrl);
  check('console en ligne : HTTPS prêt', r.body?.https === true);

  // ---------- Clé et rattachement d'un site (autorité de la console épinglée) ----------
  r = await api(A, C, 'POST', '/sites/invite', { name: 'Site essai', url: CS });
  const cle = r.body?.key, decode = (k) => JSON.parse(Buffer.from(k.slice(5), 'base64url').toString('utf8'));
  check('clé créée avec l\'empreinte de l\'autorité', r.status === 201 && /^YAX1-/.test(cle || '') && /^[A-Za-z0-9_-]{43}$/.test(decode(cle).f || ''), r.body);
  r = await api(AS, S, 'POST', '/sites/link', { key: cle });
  check('site rattaché à la console en ligne', r.status === 200, r.body);
  const vu = await until(async () => { const x = await api(A, C, 'GET', '/sites'); const s = x.body?.sites?.find((y) => y.name === 'Site essai'); return s?.state === 'ok' ? s : null; }, 30000);
  check('console : le site est « ok » et a envoyé son état', Boolean(vu), (await api(A, C, 'GET', '/sites')).body?.sites);
  const id = (await api(A, C, 'GET', '/sites')).body?.sites?.find((y) => y.name === 'Site essai')?.id;
  r = await api(A, C, 'GET', `/sites/${id}`);
  check('état du site sans adresse IP, sans jeton', r.status === 200 && !/\b\d{1,3}(?:\.\d{1,3}){3}\b/.test(JSON.stringify(r.body?.report || {})) && !/tokenHash|"token"/.test(r.text), r.text.slice(0, 200));
  r = await api(AS, S, 'GET', '/sites');
  check('site : mode « site », console nommée', r.body?.mode === 'site' && /Console en ligne/.test(JSON.stringify(r.body?.link || {})), r.body?.link);

  // ---------- Un site hors de l'hébergeur (Internet) : poste derrière un relais, HTTPS seulement ----------
  const NET = { 'X-Forwarded-For': '198.51.100.77' };
  r = await api(A, C, 'POST', '/sites/invite', { name: 'Site distant', url: CS });
  const code = decode(r.body.key).c;
  r = await req(`http://127.0.0.1:${PC}/api/lien/rattacher`, 'POST', { code }, NET);
  check('inscription en HTTP refusée (403)', r.status === 403, r.status);
  r = await req(`${CS}/api/lien/rattacher`, 'POST', { code }, NET, CA);
  const jeton = r.body?.token;
  check('inscription depuis Internet en HTTPS : jeton rendu', r.status === 200 && jeton?.length >= 40, r.body);
  r = await req(`${CS}/api/lien/rattacher`, 'POST', { code }, NET, CA);
  check('clé à usage unique (401)', r.status === 401, r.status);
  r = await req(`${CS}/api/lien/etat`, 'POST', { v: 1, name: 'Site distant', devices: [] }, { ...NET, Authorization: 'Bearer faux' }, CA);
  check('état avec un faux jeton : 401', r.status === 401, r.status);
  r = await req(`${CS}/api/lien/etat`, 'POST', { v: 1, name: 'Site distant', devices: [{ id: 'a', name: 'Climatiseur 10.0.0.5', online: true, on: true, relay: true, powerW: 900 }], alerts: [{ level: 'warning', title: 'Essai depuis 10.0.0.5', text: 'x' }] }, { ...NET, Authorization: `Bearer ${jeton}` }, CA);
  check('état reçu depuis Internet avec le jeton', r.status === 200, r.body);
  r = await api(A, C, 'GET', '/sites');
  const distant = r.body?.sites?.find((y) => y.name === 'Site distant');
  check('console : site distant « ok »', distant?.state === 'ok', distant);
  r = await api(A, C, 'GET', `/sites/${distant.id}`);
  check('adresses retirées des textes reçus', !/10\.0\.0\.5/.test(r.text), r.text.slice(0, 300));
  r = await req(`${C}/api/sites`, 'GET', undefined, { ...NET });
  check('console en ligne : liste des sites fermée sans session depuis Internet', r.status === 401 || r.status === 302, r.status);
  const FAUX = { 'X-Forwarded-For': '198.51.100.99' };
  let dernier = 0;
  for (let i = 0; i < 6; i++) dernier = (await req(`${CS}/api/lien/rattacher`, 'POST', { code: `${'x'.repeat(21)}${i}` }, FAUX, CA)).status;
  check('5 clés fausses depuis le même poste : verrouillé (423)', dernier === 423, dernier);

  // ---------- Redémarrage de la console : le site reprend seul ----------
  const avant = (await api(A, C, 'GET', `/sites/${id}`)).body?.lastSeen || 0;
  await stop(con);
  con = lancer(dirC, PC, HC);
  check('console relancée', await up(C), con.log.slice(-300));
  const A2 = await req(`${C}/api/auth/login`, 'POST', { username: 'admin.essai', password: 'motdepasse-essai-5' });
  const reprise = await until(async () => { const x = await api(A2.cookie, C, 'GET', `/sites/${id}`); return (x.body?.lastSeen || 0) > avant + 1000 ? x.body : null; }, 120000);
  check('le site renvoie son état après le redémarrage de la console', Boolean(reprise), { avant, apres: (await api(A2.cookie, C, 'GET', `/sites/${id}`)).body?.lastSeen });
  r = await api(A2.cookie, C, 'GET', '/sites');
  check('site « ok » après la reprise', r.body?.sites?.find((y) => y.id === id)?.state === 'ok', r.body?.sites);
} finally {
  for (const p of procs) await stop(p);
  rmSync(DIR, { recursive: true, force: true });
}
fin();
