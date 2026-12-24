// Console de l'éditeur qui fait elle-même le HTTPS (installation en conteneur) : le programme lancé comme sur le serveur, ports
// 4101 (HTTP, même machine) et 4102 (HTTPS), certificat d'essai, données temporaires.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { TlsManager } = require('../../modules/systeme/service/tls.js');
const SERVEUR = join(dirname(fileURLToPath(import.meta.url)), '../../saas/serveur.js');

const HTTP = 4101, HTTPS = 4102, dossier = mkdtempSync(join(tmpdir(), 'yax-saas-tls-'));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); } };

new TlsManager({ dataDir: dossier }).ensure();
const tls = (n) => join(dossier, 'tls', n), ca = readFileSync(tls('ca.crt'));

function demander(securise, methode, chemin, corps, { entetes = {}, cookie, hote, origine } = {}) {
  const port = securise ? HTTPS : HTTP, h = { Host: hote || `127.0.0.1:${port}`, ...(cookie && { Cookie: cookie }), ...entetes };
  if (methode !== 'GET') { h.Origin = origine || `${securise ? 'https' : 'http'}://${h.Host}`; h['Content-Type'] = 'application/json'; }
  return new Promise((r, x) => {
    const q = (securise ? https : http).request({ host: '127.0.0.1', port, method: methode, path: chemin, headers: h, ...(securise && { ca, servername: 'localhost', checkServerIdentity: () => undefined }) }, (s) => {
      let t = ''; s.setEncoding('utf8'); s.on('data', (m) => { t += m; });
      s.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* page */ } r({ status: s.statusCode, text: t, body: j, cookie: s.headers['set-cookie']?.[0]?.split(';')[0], brut: s.headers['set-cookie']?.[0] || '', hsts: s.headers['strict-transport-security'] }); });
    });
    q.on('error', x);
    q.end(corps === undefined ? undefined : JSON.stringify(corps));
  });
}

const lancer = (env) => {
  const p = spawn(process.execPath, [SERVEUR], { env: { ...process.env, YAX_SAAS_PORT: String(HTTP), YAX_SAAS_DONNEES: join(dossier, 'donnees'), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let sortie = '';
  p.stdout.on('data', (m) => { sortie += m; });
  p.stderr.on('data', (m) => { sortie += m; });
  return { p, sortie: () => sortie, fin: new Promise((r) => p.on('exit', r)) };
};
const pret = async (s, motif) => { for (let i = 0; i < 100 && !motif.test(s.sortie()); i++) await new Promise((r) => setTimeout(r, 50)); };

const reglage = { YAX_SAAS_HTTPS_PORT: String(HTTPS), YAX_SAAS_HTTPS_ADRESSE: '127.0.0.1', YAX_SAAS_CERT: tls('server.crt'), YAX_SAAS_CLE: tls('server.key') };
const s = lancer(reglage);
const MOT = 'motdepasse-essai-1', awa = { name: 'Awa Ndiaye', username: 'awa', password: MOT };
let r;
try {
  await pret(s, /Données :[\s\S]*/);
  await pret(s, /en HTTPS/);
  check('les deux ports écoutent', /Console SaaS : http:\/\/127\.0\.0\.1:4101/.test(s.sortie()) && /en HTTPS : port 4102/.test(s.sortie()), s.sortie());
  r = await demander(true, 'GET', '/api/auth/me');
  check('HTTPS : la console répond, sans proposer le premier compte', r.status === 200 && r.body.firstRun === false, r.text);
  r = await demander(true, 'POST', '/api/auth/setup', awa);
  check('HTTPS : premier compte refusé (403), même depuis la machine', r.status === 403, r.text);
  r = await demander(true, 'GET', '/api/auth/me', undefined, { entetes: { 'X-Forwarded-For': '127.0.0.1', 'X-Forwarded-Proto': 'http' } });
  check('HTTPS : des en-têtes de relais venus de la même machine sont crus comme ceux d\'un relais', r.status === 403, r.text);
  r = await demander(false, 'POST', '/api/auth/setup', awa);
  check('HTTP sur la machine : premier compte créé', r.status === 200 || r.status === 201, r.text);
  r = await demander(true, 'POST', '/api/auth/login', { username: 'awa', password: MOT }, { hote: 'console.exemple:4102' });
  check('HTTPS : connexion, cookie réservé au HTTPS', r.status === 200 && r.brut.startsWith('__Host-yax_console=') && /; Secure/.test(r.brut), r.brut || r.text);
  const cookie = r.cookie;
  r = await demander(true, 'GET', '/api/clients', undefined, { cookie, hote: 'console.exemple:4102' });
  check('HTTPS : la session ouvre les clients', r.status === 200, r.text);
  r = await demander(true, 'POST', '/api/auth/logout', {}, { cookie, hote: 'console.exemple:4102', origine: 'https://ailleurs.exemple' });
  check('HTTPS : écriture venue d\'un autre site refusée (403)', r.status === 403, r.text);
  r = await demander(true, 'POST', '/api/usage', { v: 1 });
  check('HTTPS : le relevé sans clé est refusé (401)', r.status === 401, r.text);
  check('pas d\'en-tête HSTS : il fermerait le port HTTP de la plateforme sur le même nom', r.hsts === undefined, r.hsts);
} catch (e) {
  check('essai mené jusqu\'au bout', false, e.stack);
} finally {
  s.p.kill('SIGTERM');
  await s.fin;
}

const sans = lancer({ ...reglage, YAX_SAAS_CLE: join(dossier, 'absente.key') });
const code = await Promise.race([sans.fin, new Promise((r2) => setTimeout(() => { sans.p.kill('SIGKILL'); r2('toujours là'); }, 5000))]);
check('certificat illisible : la console ne démarre pas et le dit', code === 1 && /Certificat illisible/.test(sans.sortie()), `${code} ${sans.sortie()}`);
rmSync(dossier, { recursive: true, force: true });

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
