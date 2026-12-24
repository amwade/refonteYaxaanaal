// Relevé d'usage de bout en bout : la passerelle du banc (/api/subscription) et la console de l'éditeur lancée dans son propre
// programme (node backend/saas/serveur.js, port 4105, données temporaires). Rôles, clé jamais rendue, nombres reçus,
// relance de la console, clé retirée, retrait du réglage. Le banc est remis en l'état.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, COMPTES, login, call, check, attendre, sansSecret, sansIp, fin } from './outils.mjs';

const PORT = 4105, C = `http://127.0.0.1:${PORT}`, dossier = mkdtempSync(join(tmpdir(), 'yax-saas-api-'));
const SERVEUR = fileURLToPath(new URL('../../saas/serveur.js', import.meta.url)), MOT = 'motdepasse-essai-1';
let programme = null, sortie = '', cookie = '';

async function lancer() {
  programme = spawn(process.execPath, [SERVEUR], { env: { ...process.env, YAX_SAAS_PORT: String(PORT), YAX_SAAS_DONNEES: dossier }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const flux of [programme.stdout, programme.stderr]) flux.on('data', (d) => { sortie += d; });
  for (let i = 0; i < 50; i++) { try { await fetch(`${C}/api/auth/me`); return; } catch { await attendre(100); } }
  throw new Error(`console muette : ${sortie}`);
}
const arreter = () => new Promise((r) => { if (!programme) return r(0); const p = programme; programme = null; p.once('exit', (code) => r(code)); p.kill('SIGTERM'); });
async function saas(methode, chemin, corps, origine = C) {
  const r = await fetch(`${C}/api${chemin}`, { method: methode, headers: { Origin: origine, ...(cookie && { Cookie: cookie }), ...(corps !== undefined && { 'Content-Type': 'application/json' }) }, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const text = await r.text();
  if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
  return { status: r.status, text, body: JSON.parse(text) };
}

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
let r;
try {
  // ---------- La passerelle ne connaît pas la console ----------
  r = await fetch(`${B}/api/clients`, { headers: { Cookie: admin } });
  check('la passerelle ne sert pas les routes de la console', r.status === 404, r.status);

  // ---------- Console dans son programme ----------
  await lancer();
  check('écoute annoncée sur 127.0.0.1 seulement', sortie.includes(`http://127.0.0.1:${PORT}`), sortie);
  r = await saas('POST', '/auth/setup', { name: 'Éditeur', username: 'editeur', password: MOT });
  check('premier compte créé sur le serveur', r.status === 200 && cookie.startsWith('yax_console='), r.text);
  const client1 = COMPTES.find((x) => x.role === 'admin');
  r = await saas('POST', '/auth/login', { username: client1.username, password: client1.password });
  check('un administrateur de la passerelle n\'a pas de compte sur la console', r.status === 403, r.text);
  r = await call(cookie.replace('yax_console', 'yax_session'), 'GET', '/subscription');
  check('une session de la console n\'ouvre pas la passerelle', r.status === 401, r.status);
  r = await fetch(`${C}/api/etat`, { headers: { Cookie: admin } });
  check('une session de la passerelle n\'ouvre pas la console', r.status === 401, r.status);
  await saas('POST', '/formules/home', { price: 4000, sites: 5, devices: 100 });
  const client = (await saas('POST', '/clients', { name: 'Client du banc', email: '', plan: 'home', status: 'Actif', renew: '2027-01-31' })).body.client.id;
  const { key, gateway } = (await saas('POST', `/clients/${client}/passerelles`, { name: 'Banc' })).body;
  const vue = async () => (await saas('GET', `/clients/${client}`)).body.client;

  // ---------- Droits sur la passerelle ----------
  for (const [nom, s, code] of [['sans session', null, 401], ['opérateur', oper, 403], ['gestionnaire', gest, 403]]) {
    for (const [m, corps] of [['GET'], ['POST', { url: C, key }], ['DELETE']]) { r = await call(s, m, '/subscription', corps); check(`${nom} : ${m} refusé (${code})`, r.status === code, r.text); }
  }
  r = await call(admin, 'POST', '/subscription', { url: C, key }, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);

  // ---------- Réglage ----------
  r = await call(admin, 'GET', '/subscription');
  const equipements = (await call(admin, 'GET', '/devices')).body, liste = Array.isArray(equipements) ? equipements : equipements.devices;
  check('désactivé par défaut, avec ce qui partirait', r.status === 200 && Object.keys(r.body).join() === 'enabled,everyMin,sent' && r.body.enabled === false && r.body.everyMin === 5 && r.body.sent.v === 1 && r.body.sent.devices === liste.length && r.body.sent.sites >= 1, r.text);
  r = await call(admin, 'DELETE', '/subscription');
  check('retrait sans réglage : 404', r.status === 404, r.text);
  for (const [nom, corps] of [['adresse en http', { url: 'http://console.exemple', key }], ['clé d\'une autre forme', { url: C, key: 'abc' }], ['clé inconnue', { url: C, key: `YAXS1-${'B'.repeat(43)}` }], ['sans champ', {}]]) {
    r = await call(admin, 'POST', '/subscription', corps);
    check(`${nom} : 400, message en français`, r.status === 400 && /[a-zé]/.test(r.body.error), r.text);
  }
  r = await call(admin, 'POST', '/subscription', { url: 'http://127.0.0.1:4139', key });
  check('console injoignable : 502, rien de gardé', r.status === 502 && r.body.error === 'Console injoignable' && (await call(admin, 'GET', '/subscription')).body.enabled === false, r.text);

  r = await call(admin, 'POST', '/subscription', { url: `${C}/`, key });
  check('activé : état rendu, sans la clé', r.status === 200 && r.body.enabled && r.body.url === C && r.body.lastSentAt > 0 && r.body.lastError === null && r.body.stopped === false && !r.text.includes(key.slice(6)) && sansSecret(r), r.text);
  const envoye = r.body.sent;
  let g = (await vue()).gateways[0];
  check('la console montre les nombres de la passerelle', g.state === 'En ligne' && g.version === envoye.version && g.sites === envoye.sites && g.devices === envoye.devices && g.devicesOnline <= g.devices, g);
  const garde = readFileSync(join(dossier, 'registre.json'), 'utf8') + readFileSync(join(dossier, 'audit.jsonl'), 'utf8');
  check('aucun nom d\'équipement reçu, clé absente du disque', !garde.includes(key.slice(6)) && !liste.some((d) => garde.includes(d.name)));
  for (const chemin of ['/subscription', '/config', '/events', '/alerts', '/health']) { r = await call(admin, 'GET', chemin); check(`clé absente de ${chemin}`, r.status === 200 && !r.text.includes(key.slice(6)), r.status); }
  r = await call(admin, 'GET', '/events');
  const lignes = (Array.isArray(r.body) ? r.body : r.body.events).filter((e) => /console de l'éditeur/.test(e.text));
  check('journal : activation avec l\'auteur', lignes.length >= 1 && lignes[0].kind === 'admin' && Boolean(lignes[0].by), lignes);
  r = await call(oper, 'GET', '/events?vue=supervision');
  check('ligne absente de la supervision', !/console de l'éditeur/.test(r.text) && sansIp(r), r.text.slice(0, 200));

  // ---------- Relance de la console ----------
  check('arrêt propre (code 0)', (await arreter()) === 0, sortie.slice(-300));
  check('fichiers de la console en 0600', readdirSync(dossier).every((f) => (statSync(join(dossier, f)).mode & 0o777) === 0o600), readdirSync(dossier));
  await lancer();
  cookie = '';
  r = await saas('POST', '/auth/login', { username: 'editeur', password: MOT });
  g = (await vue()).gateways[0];
  check('après relance : compte, client et dernier relevé gardés', r.status === 200 && g.id === gateway.id && g.state === 'En ligne', g);
  r = await call(admin, 'POST', '/subscription', { url: C, key });
  check('la même clé sert encore après la relance', r.status === 200, r.text);

  // ---------- Clé retirée, retrait ----------
  r = await saas('DELETE', `/clients/${client}/passerelles/${gateway.id}`);
  check('passerelle retirée sur la console', r.status === 200 && (await vue()).gateways.length === 0, r.text);
  r = await call(admin, 'POST', '/subscription', { url: C, key });
  check('clé retirée : refusée (400), réglage précédent gardé', r.status === 400 && /Clé refusée/.test(r.body.error) && (await call(admin, 'GET', '/subscription')).body.enabled, r.text);
  r = await call(admin, 'DELETE', '/subscription');
  check('réglage retiré', r.status === 200 && r.body.enabled === false && !r.body.url, r.text);
} finally {
  await call(admin, 'DELETE', '/subscription');
  await arreter();
  rmSync(dossier, { recursive: true, force: true });
}
fin();
