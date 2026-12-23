// Console de l'éditeur, entrée HTTP (port 4100, données temporaires) : session exigée partout, premier compte seulement sur le
// serveur, HTTPS par relais, origine, cookies, blocages, double authentification, comptes, pages, corps des demandes.
import { createRequire } from 'node:module';
import http from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { creerConsole } = require('../../saas/console.js');
const totp = require('../../modules/comptes/service/totp.js');

const PORT = 4100, ICI = `127.0.0.1:${PORT}`, dossier = mkdtempSync(join(tmpdir(), 'yax-saas-http-')), ecrans = join(dossier, 'ecrans');
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); } };
const ecouter = (app, port) => new Promise((r) => { const s = http.createServer(app.gerer); s.listen(port, '127.0.0.1', () => r(s)); });

// Poste local par défaut ; « loin » : poste d'Internet derrière le relais HTTPS du serveur
const LOIN = 'console.exemple';
function demander(methode, chemin, corps, { cookie, origine, hote = ICI, entetes = {}, loin = false, ip = '203.0.113.9', brut, type = 'application/json', port = PORT } = {}) {
  const h = { Host: loin ? LOIN : hote, ...(loin && { 'X-Forwarded-For': ip, 'X-Forwarded-Proto': 'https' }), ...(cookie && { Cookie: cookie }), ...entetes };
  const o = origine === undefined ? (loin ? `https://${LOIN}` : `http://${hote}`) : origine;
  if (methode !== 'GET' && o) h.Origin = o;
  const envoi = brut ?? (corps === undefined ? undefined : JSON.stringify(corps));
  if (envoi !== undefined && type) h['Content-Type'] = type;
  return new Promise((r, x) => {
    const q = http.request({ host: '127.0.0.1', port, method: methode, path: chemin, headers: h }, (s) => {
      let t = ''; s.setEncoding('utf8'); s.on('data', (m) => { t += m; });
      s.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* page */ } r({ status: s.statusCode, headers: s.headers, text: t, body: j, cookie: s.headers['set-cookie']?.[0]?.split(';')[0], brut: s.headers['set-cookie']?.[0] || '' }); });
    });
    q.on('error', x);
    q.end(envoi);
  });
}

const app = creerConsole({ dossier, ecrans }), serveur = await ecouter(app, PORT);
const MOT = 'motdepasse-essai-1', awa = { name: 'Awa Ndiaye', username: 'awa', password: MOT };
let r;
try {
  // ---------- Sans compte ----------
  for (const [methode, chemin, , o = {}] of app.routes) {
    if (o.libre || o.cle) continue;
    r = await demander(methode, chemin.replace(/:\w+/g, 'x1'), methode === 'POST' ? {} : undefined);
    check(`sans session : ${methode} ${chemin} fermé (401)`, r.status === 401, r.text.slice(0, 120));
  }
  check('routes libres : seulement la connexion et le relevé', app.routes.filter(([, , , o]) => o?.libre || o?.cle).map(([m, c]) => `${m} ${c}`).join(' ') === 'GET /api/auth/me POST /api/auth/setup POST /api/auth/login POST /api/auth/login2 POST /api/auth/logout POST /api/usage');
  r = await demander('GET', '/api/auth/me');
  check('sur le serveur : premier compte proposé', r.status === 200 && r.body.configured === false && r.body.firstRun === true && r.body.user === null, r.text);
  r = await demander('GET', '/api/auth/me', undefined, { loin: true });
  check('depuis Internet : premier compte non proposé', r.body.firstRun === false, r.text);
  r = await demander('POST', '/api/auth/setup', awa, { loin: true });
  check('depuis Internet : premier compte refusé (403)', r.status === 403 && !app.comptes.configured && /sur le serveur de la console/.test(r.body.error), r.text);
  r = await demander('POST', '/api/auth/setup', awa, { hote: 'piege.exemple:4100' });
  check('nom étranger pointé vers 127.0.0.1 : refusé (403)', r.status === 403 && !app.comptes.configured, r.text);
  r = await demander('POST', '/api/auth/setup', awa, { origine: 'https://ailleurs.exemple' });
  check('page d\'un autre site : premier compte refusé (403)', r.status === 403 && !app.comptes.configured, r.text);
  r = await demander('POST', '/api/auth/setup', { ...awa, password: 'court' });
  check('mot de passe trop court : 400', r.status === 400 && /8 caractères/.test(r.body.error), r.text);
  r = await demander('POST', '/api/auth/setup', { ...awa, username: 'Support' });
  check('identifiant « support » réservé : 400', r.status === 400 && !app.comptes.configured, r.text);
  r = await demander('POST', '/api/auth/setup', { ...awa, role: 'admin' });
  check('champ inconnu au premier compte : 400', r.status === 400 && /Champ inconnu/.test(r.body.error), r.text);
  r = await demander('POST', '/api/auth/setup', awa);
  let session = r.cookie;
  check('premier compte créé sur le serveur', r.status === 200 && /^yax_console=[\w-]{43}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=43200$/.test(r.brut), r.brut);
  r = await demander('POST', '/api/auth/setup', { ...awa, username: 'autre', name: 'Autre' });
  check('second « premier compte » : 409', r.status === 409, r.text);
  r = await demander('GET', '/api/auth/me', undefined, { cookie: session });
  check('compte de la session, sans secret', r.body.user?.username === 'awa' && !/hash|salt|"totp":\{|token/.test(r.text), r.text);

  // ---------- Réseau ----------
  r = await demander('GET', '/api/auth/me', undefined, { entetes: { 'X-Forwarded-For': '203.0.113.9' } });
  check('depuis Internet sans HTTPS : API refusée (403)', r.status === 403 && /HTTPS/.test(r.body?.error), r.text);
  r = await demander('GET', '/connexion', undefined, { entetes: { 'X-Forwarded-For': '203.0.113.9', 'X-Forwarded-Proto': 'http' } });
  check('depuis Internet sans HTTPS : page refusée (403)', r.status === 403);
  r = await demander('POST', '/api/usage', { v: 1 }, { entetes: { 'X-Forwarded-For': '203.0.113.9', Authorization: 'Bearer x' } });
  check('depuis Internet sans HTTPS : relevé refusé (403)', r.status === 403);
  r = await demander('GET', '/api/etat', undefined, { cookie: session });
  check('état lu avec la session', r.status === 200 && r.body.plans.length === 3 && r.headers['cache-control'] === 'no-store', r.text.slice(0, 200));
  r = await demander('GET', '/api/etat', undefined, { cookie: session, loin: true });
  check('cookie du poste local non accepté en HTTPS', r.status === 401);
  check('aucun en-tête CORS, politique de contenu stricte', !Object.keys((await demander('GET', '/api/etat', undefined, { cookie: session, entetes: { Origin: 'https://ailleurs.exemple' } })).headers).some((h) => h.startsWith('access-control')) && /default-src 'none'; script-src 'self'; style-src 'self'/.test(r.headers['content-security-policy']) && r.headers['x-content-type-options'] === 'nosniff' && r.headers['x-frame-options'] === 'DENY');
  const etranger = creerConsole({ dossier: mkdtempSync(join(dossier, 'b-')), ecrans, relais: ['192.0.2.1'] }), s2 = await ecouter(etranger, PORT + 1);
  r = await demander('GET', '/api/auth/me', undefined, { loin: true, port: PORT + 1 });
  check('en-têtes d\'un relais inconnu : non crus (403)', r.status === 403, r.text);
  s2.close(); s2.closeAllConnections(); etranger.fermer();

  // ---------- Origine et corps ----------
  const plan = { price: 5000, sites: 1, devices: 20 };
  r = await demander('POST', '/api/formules/home', plan, { cookie: session, origine: 'https://ailleurs.exemple' });
  check('écriture venue d\'un autre site : 403', r.status === 403, r.text);
  r = await demander('POST', '/api/formules/home', plan, { cookie: session, origine: null });
  check('écriture sans origine : 403', r.status === 403, r.text);
  r = await demander('POST', '/api/formules/home', plan, { cookie: session, origine: `https://${ICI}` });
  check('origine au mauvais protocole : 403', r.status === 403, r.text);
  r = await demander('POST', '/api/formules/home', undefined, { cookie: session, brut: 'price=1', type: 'application/x-www-form-urlencoded' });
  check('formulaire simple : 415', r.status === 415, r.text);
  r = await demander('POST', '/api/formules/home', undefined, { cookie: session, brut: '{"price":' });
  check('JSON coupé : 400', r.status === 400 && /JSON illisible/.test(r.body.error), r.text);
  for (const [nom, brut] of [['liste', '[]'], ['null', 'null'], ['texte', '"a"'], ['clé __proto__', '{"__proto__":{"price":1}}']]) {
    r = await demander('POST', '/api/formules/home', undefined, { cookie: session, brut });
    check(`corps invalide (${nom}) : 400`, r.status === 400, r.text);
  }
  r = await demander('POST', '/api/formules/home', undefined, { cookie: session, brut: JSON.stringify({ x: 'a'.repeat(30000) }) });
  check('demande trop grande : 413', r.status === 413, r.text);
  r = await demander('GET', '/api/inconnue', undefined, { cookie: session });
  check('route inconnue : 404', r.status === 404 && r.body.error === 'Route inconnue.', r.text);
  r = await demander('DELETE', '/api/audit', undefined, { cookie: session });
  check('journal d\'audit : aucune suppression (405)', r.status === 405 && r.headers.allow === 'GET', r.text);
  r = await demander('DELETE', '/api/clients/c1', undefined, { cookie: session });
  check('client : aucune suppression (405)', r.status === 405, r.text);
  r = await demander('POST', '/api/formules/home', plan, { cookie: session });
  check('formule configurée par l\'API', r.status === 200 && r.body.plan.ready === true, r.text);
  r = await demander('POST', '/api/clients', { name: 'Client A', plan: 'home', status: 'Actif', renew: '2030-01-01' }, { cookie: session });
  check('client créé par l\'API : 201', r.status === 201 && r.body.client.id === 'c1', r.text);
  r = await demander('POST', '/api/factures', { client: 'c1', due: '2000-01-01' }, { cookie: session });
  check('refus d\'une règle : code et message rendus', r.status === 400 && /antérieure/.test(r.body.error), r.text);

  // ---------- Connexion depuis Internet, blocage ----------
  r = await demander('POST', '/api/auth/login', { username: 'awa', password: MOT }, { loin: true });
  const loin = r.cookie;
  check('connexion en HTTPS : cookie __Host-, Secure, HttpOnly, SameSite=Strict', r.status === 200 && /^__Host-yax_console=[\w-]{43}; Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=43200$/.test(r.brut), r.brut);
  r = await demander('GET', '/api/etat', undefined, { cookie: loin, loin: true, ip: '198.51.100.7' });
  check('session HTTPS gardée quand l\'adresse du poste change', r.status === 200, r.text.slice(0, 80));
  r = await demander('GET', '/api/etat', undefined, { cookie: loin.replace('__Host-yax_console', 'yax_console') });
  check('session HTTPS refusée en HTTP', r.status === 401);
  r = await demander('GET', '/api/etat', undefined, { cookie: loin.replace('__Host-yax_console', '__Host-yax_session'), loin: true });
  check('cookie d\'une passerelle : sans effet', r.status === 401);
  const faux = [];
  for (let i = 0; i < 5; i++) faux.push((await demander('POST', '/api/auth/login', { username: `inconnu${i}`, password: 'x' }, { loin: true, ip: '192.0.2.77' })).status);
  check('cinq mots de passe faux : poste bloqué (423)', faux.join() === '403,403,403,403,423', faux.join());
  r = await demander('POST', '/api/auth/login', { username: 'awa', password: MOT }, { loin: true, ip: '192.0.2.77' });
  check('poste bloqué : bon mot de passe refusé aussi', r.status === 423, r.text);
  r = await demander('POST', '/api/auth/login', { username: 'awa', password: MOT }, { loin: true, ip: '192.0.2.77', entetes: { 'X-Forwarded-For': '10.0.0.1, 192.0.2.77' } });
  check('adresse inventée devant celle du relais : toujours bloqué', r.status === 423, r.text);

  // ---------- Comptes ----------
  r = await demander('POST', '/api/comptes', { name: 'Ibra Fall', username: 'ibra', password: MOT }, { cookie: session });
  check('second compte créé : 201, sans secret', r.status === 201 && r.body.account.username === 'ibra' && r.body.account.createdBy === 'Awa Ndiaye' && !/hash|salt/.test(r.text), r.text);
  r = await demander('POST', '/api/comptes', { name: ' ibra  fall ', username: 'ibra2', password: MOT }, { cookie: session });
  check('même nom qu\'un autre compte : 409', r.status === 409 && /une seule personne/.test(r.body.error), r.text);
  r = await demander('POST', '/api/comptes', { name: 'Ibra Fall 2', username: 'ibra', password: MOT }, { cookie: session });
  check('même identifiant : 409', r.status === 409, r.text);
  r = await demander('DELETE', '/api/comptes/awa', undefined, { cookie: session });
  check('son propre compte ne se supprime pas : 409', r.status === 409, r.text);
  const ibra = (await demander('POST', '/api/auth/login', { username: 'ibra', password: MOT }, { loin: true })).cookie;
  check('second compte : mêmes droits', (await demander('GET', '/api/comptes', undefined, { cookie: ibra, loin: true })).body.accounts.length === 2);
  r = await demander('POST', '/api/comptes/ibra/mot-de-passe', { password: `${MOT}-bis` }, { cookie: session });
  check('mot de passe réinitialisé : ses sessions sont fermées', r.status === 200 && (await demander('GET', '/api/etat', undefined, { cookie: ibra, loin: true })).status === 401, r.text);

  // ---------- Double authentification ----------
  r = await demander('POST', '/api/auth/2fa/start', { current: 'faux' }, { cookie: session });
  check('activation : mot de passe actuel exigé (403)', r.status === 403, r.text);
  r = await demander('POST', '/api/auth/2fa/start', { current: MOT }, { cookie: session });
  const secret = r.body.secret.replace(/\s/g, '');
  check('activation : clé et QR code, au nom de la console', r.status === 200 && /^<svg /.test(r.body.qr) && /Console%20SaaS/.test(r.body.uri), r.body.uri);
  const code = (d = 0) => totp.hotp(totp.unbase32(secret), Math.floor(Date.now() / 30000) + d);
  r = await demander('POST', '/api/auth/2fa/enable', { code: '000000' }, { cookie: session });
  check('activation : code faux refusé', r.status === 403, r.text);
  r = await demander('POST', '/api/auth/2fa/enable', { code: code(-1) }, { cookie: session });
  const secours = r.body.codes;
  check('activation : 10 codes de secours', r.status === 200 && secours.length === 10, r.text.slice(0, 80));
  r = await demander('POST', '/api/auth/login', { username: 'awa', password: MOT }, { loin: true });
  check('connexion : code demandé, aucune session encore', r.status === 200 && r.body.need2fa === true && !r.brut, r.text);
  r = await demander('POST', '/api/auth/login2', { ticket: r.body.ticket, code: code() }, { loin: true });
  check('code accepté : session ouverte', r.status === 200 && /^__Host-yax_console=/.test(r.brut), r.text);
  r = await demander('POST', '/api/auth/login', { username: 'awa', password: MOT }, { loin: true });
  const ticket = r.body.ticket;
  r = await demander('POST', '/api/auth/login2', { ticket, code: secours[0] }, { loin: true });
  check('code de secours accepté', r.status === 200, r.text);
  r = await demander('POST', '/api/auth/login', { username: 'awa', password: MOT }, { loin: true });
  r = await demander('POST', '/api/auth/login2', { ticket: r.body.ticket, code: secours[0] }, { loin: true });
  check('code de secours déjà utilisé : refusé', r.status === 403, r.text);
  r = await demander('DELETE', '/api/comptes/awa/2fa', undefined, { cookie: session });
  check('sa propre double authentification ne se retire pas par la liste : 409', r.status === 409, r.text);
  const ibra2 = (await demander('POST', '/api/auth/login', { username: 'ibra', password: `${MOT}-bis` }, { loin: true })).cookie;
  r = await demander('DELETE', '/api/comptes/awa/2fa', undefined, { cookie: ibra2, loin: true });
  check('téléphone perdu : un autre compte la retire, sessions fermées', r.status === 200 && (await demander('GET', '/api/etat', undefined, { cookie: session })).status === 401, r.text);
  session = (await demander('POST', '/api/auth/login', { username: 'awa', password: MOT })).cookie;
  r = await demander('POST', '/api/auth/password', { current: MOT, password: `${MOT}-neuf` }, { cookie: session });
  check('mot de passe changé, session gardée', r.status === 200 && (await demander('GET', '/api/etat', undefined, { cookie: session })).status === 200, r.text);
  r = await demander('DELETE', '/api/comptes/ibra', undefined, { cookie: session });
  check('compte supprimé : ses sessions sont fermées', r.status === 200 && (await demander('GET', '/api/etat', undefined, { cookie: ibra2, loin: true })).status === 401, r.text);

  // ---------- Journal ----------
  r = await demander('GET', '/api/audit', undefined, { cookie: session });
  const textes = r.body.entries.map((x) => x.text);
  check('journal : connexions, comptes et blocage, dits pour la console', ['Premier compte de la console créé : Awa Ndiaye', 'Connexion à la console : Ibra Fall', 'Compte de la console créé : Ibra Fall (ibra) · Super admin', 'Compte de la console supprimé : Ibra Fall', 'Double authentification activée : Awa Ndiaye', 'Connexions bloquées 5 min', 'Client créé · Client A'].every((x) => textes.some((y) => y.startsWith(x))) && !textes.some((x) => /back-office|administrateur/i.test(x)), textes);
  check('journal : auteur sur chaque action de gestion, aucun mot de passe ni code', r.body.entries.filter((x) => /^(Client|Offre|Compte)/.test(x.text)).every((x) => x.by) && !r.text.includes(MOT) && !r.text.includes(secret) && !secours.some((s) => r.text.includes(s)));
  r = await demander('GET', '/api/audit?avant=3&limite=1', undefined, { cookie: session });
  check('journal : page suivante', r.body.entries.length === 1 && r.body.entries[0].id === 2 && r.body.more === true, r.text);
  check('fichier des comptes : aucun mot de passe en clair', !readFileSync(join(dossier, 'comptes.json'), 'utf8').includes(MOT));

  // ---------- Pages ----------
  r = await demander('GET', '/');
  check('sans session : renvoi vers la connexion', r.status === 302 && r.headers.location === '/connexion');
  r = await demander('GET', '/connexion');
  check('écrans non construits : message clair (503)', r.status === 503 && /build:console/.test(r.text), r.text);
  mkdirSync(join(ecrans, 'assets'), { recursive: true });
  writeFileSync(join(ecrans, 'index.html'), '<!doctype html><title>Console</title>'); writeFileSync(join(ecrans, 'connexion.html'), '<!doctype html><title>Connexion</title>');
  writeFileSync(join(ecrans, 'assets', 'index-abc.js'), 'export {}'); writeFileSync(join(ecrans, 'assets', 'notes.txt'), 'x');
  r = await demander('GET', '/connexion?expire=1');
  check('page de connexion', r.status === 200 && /Connexion/.test(r.text) && r.headers['cache-control'] === 'no-store' && /text\/html/.test(r.headers['content-type']));
  r = await demander('GET', '/', undefined, { cookie: session });
  check('avec session : la console', r.status === 200 && /Console/.test(r.text));
  r = await demander('GET', '/connexion', undefined, { cookie: session });
  check('déjà connecté : renvoi vers la console', r.status === 302 && r.headers.location === '/');
  r = await demander('GET', '/assets/index-abc.js');
  check('script servi, gardé par le navigateur', r.status === 200 && /javascript/.test(r.headers['content-type']) && /immutable/.test(r.headers['cache-control']));
  for (const chemin of ['/assets/../registre.json', '/assets/..%2f..%2fcomptes.json', '/registre.json', '/comptes.json', '/assets/', '/assets/notes.txt', '/.env', '//etc/hosts', '/index.html']) {
    r = await demander('GET', chemin, undefined, { cookie: session });
    check(`hors des écrans : ${chemin} (404)`, r.status === 404, `${r.status} ${r.text.slice(0, 80)}`);
  }
  r = await demander('POST', '/connexion', {});
  check('écriture sur une page : 405', r.status === 405);

  // ---------- Déconnexion ----------
  r = await demander('POST', '/api/auth/logout', {}, { cookie: session });
  check('déconnexion : cookie effacé et session fermée', /Max-Age=0/.test(r.brut) && (await demander('GET', '/api/etat', undefined, { cookie: session })).status === 401, r.brut);
} finally {
  serveur.close(); serveur.closeAllConnections(); app.fermer();
  rmSync(dossier, { recursive: true, force: true });
}
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
