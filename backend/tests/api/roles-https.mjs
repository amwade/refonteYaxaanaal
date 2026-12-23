// Rôles (administrateur, gestionnaire, opérateur), HTTPS, redirections, accès depuis l'extérieur, application installable
// (README § 17 ; reconstruit d'après l'essai du 8 déc. 2026). HTTPS vérifié par l'autorité du banc :
// NODE_EXTRA_CA_CERTS=<banc>/data/tls/ca.crt, lue par Node au démarrage seulement ; si elle manque, l'essai se relance
// lui-même avec (dossier du banc : BANC_DOSSIER, sinon déduit de la passerelle du banc).
// Gardiens de corrections passées : cookie présenté par un autre poste (refusé sans fermer la session de son titulaire),
// supervision ouverte avec une session (vue=supervision : ni auteur ni adresse).
// Remet le banc en l'état (finally) : rôles des comptes, compte d'essai retiré, nom du site, lampe, HTTPS obligatoire et
// connexion exigée décochés, sessions ouvertes ici fermées.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, call, check, fin, login, sansSecret } from './outils.mjs';

const PORT = Number(new URL(B).port) || 80;
const HTTPS_PORT = Number(process.env.BANC_HTTPS) || 3444;
const HTTPS = `https://127.0.0.1:${HTTPS_PORT}`;
const EXT = { 'X-Forwarded-For': '8.8.8.8' };
const BANC = fileURLToPath(new URL('../../../.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs', import.meta.url));
const COMPTES = new Function(`return ${readFileSync(BANC, 'utf8').match(/export const COMPTES = (\[[\s\S]*?\n\]);/)[1]}`)();
const compte = (role) => COMPTES.find((c) => c.role === role);

// Dossier du banc : BANC_DOSSIER, sinon celui du config.json de la passerelle du banc (dossier des sauvegardes par défaut)
async function dossierDuBanc() {
  if (process.env.BANC_DOSSIER) return resolve(process.env.BANC_DOSSIER);
  const a = await login('admin');
  const r = await call(a, 'GET', '/backup');
  await call(a, 'POST', '/auth/logout', {});
  return dirname(r.body.auto.defaultDir);
}
if (!process.env.NODE_EXTRA_CA_CERTS) {
  const dir = await dossierDuBanc();
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...process.env, BANC_DOSSIER: dir, NODE_EXTRA_CA_CERTS: join(dir, 'data', 'tls', 'ca.crt') } });
  process.exit(r.status ?? 1);
}
const DOSSIER = await dossierDuBanc();

// Requête avec les en-têtes utiles (redirection, cookie, type) ; base : HTTP du banc par défaut, ou HTTPS
async function req(path, { base = B, method = 'GET', body, cookie, headers = {} } = {}) {
  try {
    const r = await fetch(base + path, { method, redirect: 'manual', headers: { Origin: base, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    return { status: r.status, body: data, text, location: r.headers.get('location'), setCookie: r.headers.get('set-cookie') || '', type: r.headers.get('content-type') || '' };
  } catch (e) { return { status: 0, body: null, text: '', setCookie: '', error: e.cause?.code || e.message }; }
}
const connexion = async (role, opts = {}) => {
  const a = compte(role);
  const r = await req('/api/auth/login', { ...opts, method: 'POST', body: { username: a.username, password: a.password } });
  return { r, c: r.setCookie.split(';')[0] };
};

// État de départ, remis à la fin
let A = await login('admin');
let G = await login('manager');
let O = await login('operator');
const depart = {
  siteName: (await call(null, 'GET', '/config')).body.siteName,
  lampe: (await call(A, 'GET', '/devices/lampe-hall')).body.status.output === true,
  https: (await call(A, 'GET', '/https')).body
};
const ESSAI = { username: 'essai-roles', name: 'Compte essai rôles', password: `Essai-${crypto.randomBytes(9).toString('base64url')}` };
const ouvertes = []; // sessions HTTPS et extérieures ouvertes ici : fermées à la fin

try {
  // ---------- 1. Comptes et rôles ----------
  let r = await call(A, 'GET', '/auth/me');
  const me = r.body.user;
  check('/me administrateur : rôle, capacités, PC de la passerelle en HTTP', me?.roleLabel === 'Administrateur' && me.can.admin && me.can.manage && r.body.local === true && r.body.lan === true && r.body.secure === false, r.body);
  r = await call(A, 'GET', '/auth/accounts');
  check('liste des comptes et des trois rôles', r.status === 200 && r.body.roles?.map((x) => x.id).join() === 'admin,manager,operator', r.body?.roles);
  check('comptes : ni mot de passe, ni hachage, ni sel', sansSecret(r) && !/"(hash|salt|N)"\s*:/.test(r.text), r.text.slice(0, 200));
  const role = (u) => r.body.accounts?.find((a) => a.username === u);
  check('comptes du banc : gestionnaire et opérateur', role(compte('manager').username)?.roleLabel === 'Gestionnaire de site' && role(compte('operator').username)?.role === 'operator', r.body.accounts);
  r = await call(A, 'POST', '/auth/accounts', { ...ESSAI, role: 'root' });
  check('rôle inconnu refusé (400)', r.status === 400 && /Rôle inconnu/.test(r.body?.error), r.body);
  r = await call(A, 'POST', '/auth/accounts', ESSAI);
  check('compte sans rôle précisé : opérateur', r.status === 201 && r.body.role === 'operator' && r.body.roleLabel === 'Opérateur', r.body);
  r = await call(A, 'DELETE', `/auth/accounts/${ESSAI.username}`);
  check("compte d'essai supprimé", r.status === 200, r.status);
  r = await call(O, 'GET', '/auth/me');
  check('/me opérateur : commandes seulement', r.body.user?.role === 'operator' && r.body.user.can.operate && !r.body.user.can.manage && !r.body.user.can.admin, r.body.user);
  r = await call(A, 'GET', '/devices?vue=supervision');
  check("supervision avec une session : ni adresse ni identifiant de module", r.status === 200 && r.body.every((d) => !('host' in d) && !('mac' in d)), r.body?.[0]);
  r = await call(A, 'GET', '/events?vue=supervision');
  check('supervision avec une session : journal sans auteur ni connexion', r.status === 200 && !r.text.includes('"by"') && !r.body.some((e) => ['login', 'account', 'site', 'user', 'admin'].includes(e.kind)), r.body?.slice?.(0, 2));
  r = await call(A, 'GET', '/devices');
  check('back-office : fiche complète', r.body.every((d) => 'host' in d), r.body?.[0]?.id);

  // ---------- 2. Opérateur : consultation et commandes seulement ----------
  r = await call(O, 'GET', '/devices');
  check('opérateur : équipements visibles', r.status === 200 && r.body.length === 2, r.status);
  r = await call(O, 'POST', '/devices/lampe-hall/switch', { on: false });
  check('opérateur : éteindre la lampe', r.status === 200 && r.body.status?.output === false, r.body);
  r = await call(O, 'POST', '/devices/lampe-hall/switch', { on: true });
  check('opérateur : allumer la lampe', r.status === 200 && r.body.status?.output === true, r.body);
  r = await call(O, 'POST', '/devices/lampe-hall/timer', { minutes: 30 });
  check('opérateur : minuterie de 30 min', r.status === 200, r.body);
  r = await call(O, 'POST', '/devices/lampe-hall/timer', { minutes: 0 });
  check('opérateur : minuterie annulée', r.status === 200, r.body);
  r = await call(O, 'POST', '/devices/lampe-hall/settings', { autoOffAt: '19:00' });
  check('opérateur : arrêt quotidien refusé (403, rôle nommé)', r.status === 403 && /Gestionnaire de site ou Administrateur/.test(r.body?.error), r.body);
  const refusOperateur = {
    planning: ['POST', '/devices/lampe-hall/planning', { planning: null }],
    'paramètres du site': ['POST', '/settings', { siteName: 'X' }],
    'jour férié': ['POST', '/calendar/holidays', { date: '2027-05-01', name: 'x' }],
    'suggestions de jours fériés': ['GET', '/calendar/suggest?year=2027'],
    'aperçu de planning': ['POST', '/plannings/preview', { planning: null }],
    scénarios: ['GET', '/scenarios'],
    'envoi des alertes': ['GET', '/notifications'],
    comptes: ['GET', '/auth/accounts'],
    'export des mesures': ['GET', '/export/info'],
    'export par équipement': ['GET', '/devices/lampe-hall/export.csv'],
    bilan: ['GET', '/savings'],
    'redémarrage échelonné': ['POST', '/power/restart', { ids: ['clim-salle-1'], on: true }],
    'base des personnes': ['GET', '/access/users'],
    'export des passages': ['POST', '/access/export.xlsx', { days: 7 }],
    'ajout de terminal': ['POST', '/access/terminals', { brand: 'hikvision' }],
    'ajout de caméra': ['POST', '/cameras', { host: '127.0.0.1' }],
    'recherche de caméras': ['POST', '/cameras/discover', {}],
    'ajout de module': ['POST', '/devices', { host: '127.0.0.1:9' }],
    "relais d'un module": ['POST', '/devices/lampe-hall/channels', {}],
    "retrait d'équipement": ['DELETE', '/devices/lampe-hall'],
    'ajout de centrale': ['POST', '/alarms', { host: '127.0.0.1' }],
    'accès à distance': ['GET', '/https'],
    sauvegarde: ['GET', '/backup'],
    'sites (invitation)': ['POST', '/sites/invite', { name: 'X', url: HTTPS }]
  };
  for (const [nom, [m, p, b]] of Object.entries(refusOperateur)) {
    r = await call(O, m, p, b);
    check(`opérateur : ${nom} refusé (403)`, r.status === 403, `${r.status} ${r.text.slice(0, 120)}`);
  }
  r = await call(O, 'GET', '/events?limit=500');
  check('opérateur : journal sans connexions ni comptes', r.status === 200 && r.body.length > 0 && !r.body.some((e) => e.kind === 'login' || e.kind === 'account'), r.body?.length);
  r = await call(A, 'GET', '/events?limit=500');
  check('administrateur : connexions et comptes au journal', r.body.some((e) => e.kind === 'login') && r.body.some((e) => e.kind === 'account' && /créé/.test(e.text)));
  r = await call(O, 'GET', '/access');
  check("opérateur : état du contrôle d'accès visible", r.status === 200, r.status);
  r = await call(O, 'GET', '/alerts');
  check('opérateur : À traiter visible', r.status === 200, r.status);

  // ---------- 3. Gestionnaire de site ----------
  r = await call(G, 'POST', '/devices/lampe-hall/settings', { autoOffAt: null, room: 'Hall' });
  check("gestionnaire : fiche d'équipement", r.status === 200, r.body);
  r = await call(G, 'POST', '/devices/lampe-hall/planning', { planning: null });
  check('gestionnaire : planning', r.status === 200, r.body);
  r = await call(G, 'POST', '/settings', { siteName: 'École de test' });
  check('gestionnaire : paramètres du site', r.status === 200 && r.body.siteName === 'École de test', r.body);
  await call(G, 'POST', '/settings', { siteName: depart.siteName });
  for (const [nom, p] of [['scénarios', '/scenarios'], ['export', '/export/info'], ['bilan', '/savings'], ['personnes', '/access/users'], ['suggestions de jours fériés', '/calendar/suggest?year=2027']]) {
    r = await call(G, 'GET', p);
    check(`gestionnaire : ${nom}`, r.status === 200, r.status);
  }
  const refusGestionnaire = {
    comptes: ['GET', '/auth/accounts'], 'envoi des alertes': ['GET', '/notifications'], 'ajout de module': ['POST', '/devices', { host: '127.0.0.1:9' }],
    "retrait d'équipement": ['DELETE', '/devices/lampe-hall'], 'recherche de caméras': ['POST', '/cameras/discover', {}], 'accès à distance': ['GET', '/https'],
    sauvegarde: ['GET', '/backup'], 'changement de rôle': ['POST', `/auth/accounts/${compte('operator').username}/role`, { role: 'admin' }]
  };
  for (const [nom, [m, p, b]] of Object.entries(refusGestionnaire)) {
    r = await call(G, m, p, b);
    check(`gestionnaire : ${nom} refusé (403)`, r.status === 403, `${r.status} ${r.text.slice(0, 120)}`);
  }
  r = await call(null, 'POST', '/devices/lampe-hall/settings', { name: 'x' });
  check('sans session : 401 (et non 403)', r.status === 401, r.status);

  // ---------- 4. Changement de rôle ----------
  const [ua, ug, uo] = ['admin', 'manager', 'operator'].map((x) => compte(x).username);
  r = await call(A, 'POST', `/auth/accounts/${uo}/role`, { role: 'manager' });
  check('opérateur devenu gestionnaire', r.status === 200 && r.body.role === 'manager', r.body);
  r = await call(O, 'GET', '/auth/me');
  check('ses sessions ouvertes sont fermées', r.body.user === null, r.body.user);
  O = await login('operator');
  r = await call(O, 'GET', '/scenarios');
  check('nouveaux droits après reconnexion', r.status === 200, r.status);
  r = await call(A, 'POST', `/auth/accounts/${ua}/role`, { role: 'operator' });
  check('son propre rôle : refusé (409)', r.status === 409 && /propre rôle/.test(r.body?.error), r.body);
  r = await call(A, 'POST', `/auth/accounts/${ug}/role`, { role: 'admin' });
  check('gestionnaire devenu administrateur', r.status === 200 && r.body.role === 'admin', r.body);
  G = await login('manager');
  r = await call(G, 'POST', `/auth/accounts/${ua}/role`, { role: 'manager' });
  check('un autre administrateur retire le rôle (il en reste un)', r.status === 200 && r.body.role === 'manager', r.body);
  r = await call(G, 'DELETE', `/auth/accounts/${ug}`);
  check('administrateur : ne peut pas supprimer son propre compte (409)', r.status === 409, r.body);
  A = await login('admin');
  r = await call(A, 'POST', `/auth/accounts/${ug}/role`, { role: 'manager' });
  check('ancien administrateur : ne change plus les rôles (403)', r.status === 403, r.status);
  r = await call(G, 'POST', `/auth/accounts/${ua}/role`, { role: 'admin' });
  check('rôle rendu', r.status === 200 && r.body.role === 'admin', r.body);
  A = await login('admin');
  r = await call(A, 'POST', `/auth/accounts/${ug}/role`, { role: 'manager' });
  const r2 = await call(A, 'POST', `/auth/accounts/${uo}/role`, { role: 'operator' });
  check('rôles du banc remis', r.status === 200 && r.body.role === 'manager' && r2.status === 200 && r2.body.role === 'operator', [r.body, r2.body]);
  G = await login('manager');
  O = await login('operator');

  // ---------- 5. HTTPS ----------
  r = await req('/api/config', { base: HTTPS });
  check("HTTPS : certificat vérifié par l'autorité du banc (127.0.0.1)", r.status === 200 && r.body?.siteName, r.error || r.status);
  r = await req('/api/config', { base: `https://localhost:${HTTPS_PORT}` });
  check('HTTPS : nom localhost', r.status === 200, r.error || r.status);
  const sec = await connexion('admin', { base: HTTPS });
  const SEC = sec.c;
  ouvertes.push({ base: HTTPS, cookie: SEC });
  check('cookie __Host- Secure HttpOnly en HTTPS', /^__Host-yax_session=/.test(sec.r.setCookie) && /Secure/.test(sec.r.setCookie) && /HttpOnly/.test(sec.r.setCookie), sec.r.setCookie.replace(/=[^;]+/, '=…'));
  r = await req('/api/auth/me', { base: HTTPS, cookie: SEC });
  check('session HTTPS reconnue', r.body?.user?.username === ua && r.body.secure === true, r.body);
  r = await req('/api/auth/me', { cookie: SEC });
  check('cookie HTTPS ignoré en HTTP', r.body?.user === null, r.body?.user);
  r = await req('/api/auth/me', { base: HTTPS, cookie: A });
  check('cookie HTTP ignoré en HTTPS', r.body?.user === null, r.body?.user);
  {
    const res = await fetch(`${B}/certificat/yaxaanaal-autorite.crt`);
    const x = new crypto.X509Certificate(Buffer.from(await res.arrayBuffer()));
    const fichier = join(DOSSIER, 'data', 'tls', 'ca.crt');
    const banc = existsSync(fichier) ? new crypto.X509Certificate(readFileSync(fichier)) : null;
    check("autorité téléchargeable (DER, autorité de certification)", res.status === 200 && res.headers.get('content-type') === 'application/x-x509-ca-cert' && x.ca && /Yaxaanaal/.test(x.subject), x.subject.replace(/\n/g, ', '));
    check("autorité téléchargée = celle du banc (data/tls/ca.crt)", banc && banc.fingerprint256 === x.fingerprint256, fichier);
    r = await req('/certificat/info.json');
    check('infos du certificat : port HTTPS et empreinte SHA-256', r.body?.enabled === true && r.body.port === HTTPS_PORT && r.body.ca?.fingerprint === x.fingerprint256, r.body);
  }
  r = await req('/certificat');
  check('page /certificat', r.status === 200 && /certificat/i.test(r.text) && /text\/html/.test(r.type), r.status);
  r = await req('/api/https', { base: HTTPS, cookie: SEC });
  check('état HTTPS (administrateur)', r.status === 200 && r.body.listening && r.body.mode === 'local' && r.body.addresses?.length >= 1 && !r.body.force, r.body);

  // ---------- 6. Poste extérieur (relais simulé par X-Forwarded-For) ----------
  r = await req('/', { headers: EXT });
  check("HTTP depuis l'extérieur → HTTPS (302)", r.status === 302 && r.location === `${HTTPS}/`, `${r.status} ${r.location}`);
  r = await req('/api/auth/login', { method: 'POST', body: { username: 'x', password: 'y' }, headers: EXT });
  check("envoi en HTTP depuis l'extérieur → 307 (aucun mot de passe en clair)", r.status === 307 && r.location === `${HTTPS}/api/auth/login`, `${r.status} ${r.location}`);
  r = await req('/certificat', { headers: EXT });
  check('page du certificat jamais redirigée', r.status === 200, r.status);
  r = await req('/iclock/cdata?SN=ZZ', { headers: EXT });
  check('terminaux ZKTeco jamais redirigés', r.status !== 302 && r.status !== 307 && r.status !== 0, r.status);
  r = await req('/', { base: HTTPS, headers: EXT });
  check("supervision fermée depuis l'extérieur → connexion", r.status === 302 && r.location === '/connexion?retour=supervision', r.location);
  for (const p of ['/api/devices', '/api/config', '/api/cameras', '/api/calendar', '/api/devices/lampe-hall/history', '/api/savings/summary', '/api/access/events', '/api/power', '/api/energy/today']) {
    r = await req(p, { base: HTTPS, headers: EXT });
    check(`extérieur sans session : ${p} → 401`, r.status === 401, r.status);
  }
  r = await req('/mural', { base: HTTPS, headers: EXT });
  check("affichage mural fermé depuis l'extérieur", r.status === 302 && r.location === '/connexion?retour=supervision', r.location);
  r = await req('/mur-cameras', { base: HTTPS, headers: EXT });
  check("mur de caméras fermé depuis l'extérieur", r.status === 302 && r.location === '/connexion?retour=supervision', r.location);
  r = await req('/api/auth/me', { base: HTTPS, headers: EXT });
  check("/me depuis l'extérieur : ni PC de la passerelle ni réseau local", r.status === 200 && r.body.local === false && r.body.lan === false && r.body.frontLogin === true, r.body);
  r = await req('/img/favicon-32.png', { base: HTTPS, headers: EXT });
  check("fichiers de l'interface libres", r.status === 200, r.status);
  const ext = await connexion('operator', { base: HTTPS, headers: EXT });
  ouvertes.push({ base: HTTPS, cookie: ext.c, headers: EXT });
  check("connexion depuis l'extérieur en HTTPS", ext.r.status === 200, ext.r.status);
  r = await req('/api/devices', { base: HTTPS, cookie: ext.c, headers: EXT });
  check('avec session : données', r.status === 200 && r.body.length === 2, r.status);
  r = await req('/', { base: HTTPS, cookie: ext.c, headers: EXT });
  check('avec session : supervision', r.status === 200 && /text\/html/.test(r.type), r.status);
  r = await req('/connexion?retour=supervision', { base: HTTPS, cookie: ext.c, headers: EXT });
  check('connexion déjà ouverte : retour à la supervision', r.status === 302 && r.location === '/', r.location);
  r = await req('/api/devices', { base: HTTPS, cookie: ext.c, headers: { 'X-Forwarded-For': '9.9.9.9' } });
  check('même cookie depuis un autre poste : refusé (401)', r.status === 401, r.status);
  r = await req('/api/devices', { base: HTTPS, cookie: ext.c, headers: EXT });
  check('… sans fermer la session de son titulaire', r.status === 200, r.status);
  r = await req('/api/auth/me', { headers: { 'CF-Connecting-IP': '1.2.3.4' } });
  check('relais Cloudflare (autre en-tête) : extérieur aussi → HTTPS', r.status === 302, r.status);
  r = await req('/api/auth/me', { headers: { 'X-Forwarded-For': '192.168.1.20' } });
  check('relais qui annonce une adresse du réseau local : extérieur quand même', r.status === 302, r.status);

  // WebSocket vidéo : session exigée depuis l'extérieur (sinon 404 : caméra inconnue)
  const upgrade = (extra) => new Promise((ok) => {
    const s = net.connect(PORT, '127.0.0.1', () => s.write(`GET /api/cameras/inconnue/live HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${extra}\r\n`));
    let b = '';
    s.on('data', (d) => { b += d; });
    s.on('close', () => ok(b.split('\r\n')[0]));
    s.on('error', () => ok('erreur'));
    setTimeout(() => s.destroy(), 1500);
  });
  let ligne = await upgrade('X-Forwarded-For: 8.8.8.8\r\n');
  check("vidéo depuis l'extérieur sans session : 401", /401/.test(ligne), ligne);
  ligne = await upgrade('');
  check('vidéo sur le PC de la passerelle : libre (404, caméra inconnue)', /404/.test(ligne), ligne);

  // ---------- 7. Réseau local, HTTPS obligatoire, connexion exigée ----------
  const lanIp = Object.values(os.networkInterfaces()).flat().find((a) => a && !a.internal && (a.family === 'IPv4' || a.family === 4) && !a.address.startsWith('169.254'))?.address;
  const LAN = lanIp && `http://${lanIp}:${PORT}`;
  if (LAN) {
    r = await req('/', { base: LAN });
    check(`poste du réseau local (${lanIp}) : supervision libre en HTTP`, r.status === 200, r.error || r.status);
  } else console.log('--  pas d\'adresse de réseau local sur ce PC : essais du poste du réseau local non faits');
  r = await call(A, 'POST', '/https', { force: true });
  check('HTTPS obligatoire : refusé depuis une page HTTP (409)', r.status === 409 && /HTTPS/.test(r.body?.error), r.body);
  r = await req('/api/https', { base: HTTPS, method: 'POST', cookie: SEC, body: { force: true } });
  check('HTTPS obligatoire activé depuis HTTPS', r.status === 200 && r.body.force === true, r.body);
  if (LAN) {
    r = await req('/admin/', { base: LAN });
    check('HTTPS obligatoire : poste du réseau local → HTTPS', r.status === 302 && r.location === `https://${lanIp}:${HTTPS_PORT}/admin/`, r.location);
  }
  r = await call(null, 'GET', '/config');
  check('HTTPS obligatoire : PC de la passerelle gardé en HTTP', r.status === 200, r.status);
  r = await req('/api/https', { base: HTTPS, method: 'POST', cookie: SEC, body: { force: false, frontLogin: true } });
  check('HTTP permis, connexion exigée pour la supervision', r.status === 200 && !r.body.force && r.body.frontLogin === true, r.body);
  r = await req('/');
  check('supervision fermée même sur le PC de la passerelle', r.status === 302 && r.location === '/connexion?retour=supervision', r.location);
  r = await call(null, 'GET', '/devices');
  check('données fermées sans session', r.status === 401, r.status);
  r = await call(O, 'GET', '/devices');
  check('avec session : données ouvertes', r.status === 200, r.status);
  r = await req('/api/https', { base: HTTPS, method: 'POST', cookie: SEC, body: { frontLogin: false } });
  check('supervision de nouveau libre sur le réseau local', r.status === 200 && r.body.frontLogin === false, r.body);
  r = await req('/');
  check('supervision libre sur le PC de la passerelle', r.status === 200, r.status);
  r = await call(A, 'GET', '/events?limit=30');
  check('réglages inscrits au journal avec leur auteur', r.body.some((e) => e.text === 'Accès à distance modifié' && e.by), r.body?.slice?.(0, 2));

  // ---------- 8. Application installable ----------
  r = await req('/manifest.webmanifest');
  check('manifeste', r.status === 200 && /manifest\+json/.test(r.type) && r.body?.icons?.length >= 2 && r.body.start_url === '/', r.type);
  for (const i of r.body?.icons || []) {
    const res = await fetch(new URL(i.src, B));
    check(`icône ${i.src}`, res.status === 200 && res.headers.get('content-type') === 'image/png', res.status);
  }
  r = await req('/sw.js');
  check("service de l'application (sw.js)", r.status === 200 && /javascript/.test(r.type), r.type);
  r = await req('/hors-ligne.html');
  check('page hors ligne', r.status === 200, r.status);
} finally {
  // ---------- Banc remis en l'état ----------
  try {
    let adm = await login('admin');
    if (!(await call(adm, 'GET', '/auth/me')).body.user?.can?.admin) {
      const g = await login('manager');
      await call(g, 'POST', `/auth/accounts/${compte('admin').username}/role`, { role: 'admin' });
      adm = await login('admin');
    }
    await call(adm, 'POST', `/auth/accounts/${compte('manager').username}/role`, { role: 'manager' });
    await call(adm, 'POST', `/auth/accounts/${compte('operator').username}/role`, { role: 'operator' });
    await call(adm, 'DELETE', `/auth/accounts/${ESSAI.username}`);
    await call(adm, 'POST', '/settings', { siteName: depart.siteName });
    await call(adm, 'POST', '/https', { force: Boolean(depart.https.force), frontLogin: Boolean(depart.https.frontLogin) });
    await call(adm, 'POST', '/devices/lampe-hall/switch', { on: depart.lampe });
    for (const s of ouvertes) await req('/api/auth/logout', { base: s.base, method: 'POST', cookie: s.cookie, headers: s.headers, body: {} });
    const fin1 = await call(adm, 'GET', '/https'), fin2 = await call(null, 'GET', '/config'), fin3 = await call(adm, 'GET', '/auth/accounts');
    const roles = Object.fromEntries((fin3.body.accounts || []).map((a) => [a.username, a.role]));
    check('banc remis en l\'état (rôles, nom du site, accès à distance)', fin1.body.force === Boolean(depart.https.force) && fin1.body.frontLogin === Boolean(depart.https.frontLogin) &&
      fin2.body.siteName === depart.siteName && COMPTES.every((c) => roles[c.username] === c.role) && !roles[ESSAI.username], { https: fin1.body.force, front: fin1.body.frontLogin, site: fin2.body.siteName, roles });
    for (const c of [adm, A, G, O]) await call(c, 'POST', '/auth/logout', {});
  } catch (e) { check("banc remis en l'état", false, e.message); }
}

fin();
