// Accès depuis Internet : un administrateur coupe, par site, module et rôle, le contenu de la vidéo, de l'alarme et du
// contrôle d'accès ; le compte ne voit alors que l'état. Exception par compte dans les deux sens. Réseau local et
// administrateurs jamais limités. Lance ses simulateurs (caméra, centrale, terminal) sur les ports du banc + 7000.
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, COMPTES, call, check, fin, login, sansSecret, sansIp, attendre } from './outils.mjs';

// Poste extérieur : HTTPS du banc (autorité du banc lue par NODE_EXTRA_CA_CERTS, d'où la relance) avec un en-tête de relais
if (!process.env.NODE_EXTRA_CA_CERTS) {
  const a = await login('admin');
  const dir = process.env.BANC_DOSSIER || dirname((await call(a, 'GET', '/backup')).body.auto.defaultDir);
  await call(a, 'POST', '/auth/logout', {});
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...process.env, BANC_DOSSIER: dir, NODE_EXTRA_CA_CERTS: join(dir, 'data', 'tls', 'ca.crt') } });
  process.exit(r.status ?? 1);
}
const HTTPS = `https://127.0.0.1:${Number(process.env.BANC_HTTPS) || 3444}`;
const XFF = '198.18.' + (1 + Math.floor(Math.random() * 200)) + '.' + (1 + Math.floor(Math.random() * 200));
async function ext(cookie, method, path, body) {
  const headers = { Origin: HTTPS, 'X-Forwarded-For': XFF, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': 'application/json' }) };
  const r = await fetch(`${HTTPS}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch {}
  return { status: r.status, body: data, text };
}
async function loginExt(role) {
  const a = COMPTES.find((c) => c.role === role);
  const r = await fetch(`${HTTPS}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: HTTPS, 'X-Forwarded-For': XFF }, body: JSON.stringify({ username: a.username, password: a.password }) });
  if (!r.ok) throw new Error(`connexion extérieure ${role} refusée (${r.status})`);
  return r.headers.get('set-cookie').split(';')[0];
}

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const base = Number(new URL(B).port) + 7000;
const lancer = (args) => spawn(process.execPath, args, { cwd: RACINE, stdio: 'ignore', env: { ...process.env, MOCK_HOST: '127.0.0.1' } });
const sims = [
  lancer(['tools/mock-camera.js', String(base), String(base + 1), 'admin', 'demo1234', 'onvif']),
  lancer(['tools/mock-alarm.js', String(base + 2), 'admin', 'demo1234', '2']),
  lancer(['tools/mock-access.js', 'hikvision', String(base + 3), 'admin', 'demo1234']),
];
process.on('exit', () => sims.forEach((s) => s.kill()));
await attendre(900);

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
const xAdmin = await loginExt('admin'), xGest = await loginExt('manager'), xOper = await loginExt('operator');
const xs = { [gest]: xGest, [oper]: xOper, [admin]: xAdmin };
const ids = {};
try {
  // restes d'un essai interrompu
  for (const c of (await call(admin, 'GET', '/cameras')).body || []) if (/internet/.test(c.name)) await call(admin, 'DELETE', `/cameras/${c.id}`);
  for (const c of (await call(admin, 'GET', '/alarms')).body || []) if (/internet/.test(c.name)) await call(admin, 'DELETE', `/alarms/${c.id}`, { code: '1234' });
  for (const t of (await call(admin, 'GET', '/access')).body?.terminals || []) if (/internet/.test(t.name)) await call(admin, 'DELETE', `/access/terminals/${t.id}`);
  let r = await call(admin, 'POST', '/cameras', { host: `127.0.0.1:${base}`, rtspPort: base + 1, username: 'admin', password: 'demo1234', name: 'Cam internet' });
  ids.cam = r.body?.id; check('caméra simulée ajoutée', r.status === 201, r.text);
  r = await call(admin, 'POST', '/alarms', { host: `127.0.0.1:${base + 2}`, username: 'admin', password: 'demo1234', name: 'Centrale internet', code: '1234' });
  ids.al = r.body?.id; check('centrale simulée ajoutée', r.status === 201, r.text);
  r = await call(admin, 'POST', '/access/terminals', { brand: 'auto', host: `127.0.0.1:${base + 3}`, username: 'admin', password: 'demo1234', name: 'Porte internet' });
  ids.term = r.body?.id; check('terminal simulé ajouté', r.status === 201, r.text);

  // Réglage : droits
  r = await call(null, 'GET', '/internet-access'); check('sans session : 401', r.status === 401, r.status);
  r = await call(gest, 'GET', '/internet-access'); check('gestionnaire : 403', r.status === 403, r.status);
  r = await call(admin, 'GET', '/internet-access');
  check('réglage lu : tout autorisé par défaut', r.status === 200 && JSON.stringify(r.body.rules).indexOf('false') === -1, r.text);
  const site = r.body.sites[0].id;
  r = await call(admin, 'POST', '/internet-access', { site, module: 'video', role: 'manager', allowed: false }, { origine: 'http://ailleurs.test' });
  check('autre origine : 403', r.status === 403, r.status);
  r = await call(admin, 'POST', '/internet-access', { site, module: 'cuisine', role: 'manager', allowed: false });
  check('module inconnu : 400', r.status === 400, r.status);
  r = await call(admin, 'POST', '/internet-access', { site, module: 'video', role: 'admin', allowed: false });
  check('administrateur non limitable : 400', r.status === 400, r.status);
  r = await call(admin, 'POST', '/internet-access', { site: 'nulle-part', module: 'video', role: 'manager', allowed: false });
  check('site inconnu : 400', r.status === 400, r.status);

  // Par défaut : contenu complet depuis Internet
  r = await ext(xs[gest], 'GET', '/cameras');
  check('par défaut : caméra complète depuis Internet', r.status === 200 && !r.body[0].restricted, r.text);

  for (const m of ['video', 'alarme', 'acces']) {
    r = await call(admin, 'POST', '/internet-access', { site, module: m, role: 'manager', allowed: false });
    check(`${m} coupé pour les gestionnaires`, r.status === 200, r.text);
  }

  // Gestionnaire depuis Internet : état seulement
  r = await ext(xs[gest], 'GET', '/cameras');
  check('caméra : état seulement', r.status === 200 && r.body.every((c) => c.restricted && c.name), r.text);
  check('caméra : ni adresse, ni flux, ni secret', sansSecret(r) && sansIp(r) && !/rtsp:/i.test(r.text), r.text);
  r = await ext(xs[gest], 'GET', `/cameras/${ids.cam}/snapshot`);
  check('image refusée (403)', r.status === 403 && r.body?.restricted === true, r.status);
  r = await ext(xs[gest], 'POST', `/cameras/${ids.cam}/settings`, { name: 'X' });
  check('réglage de caméra refusé (403)', r.status === 403, r.status);
  r = await ext(xs[gest], 'GET', '/alarms');
  check('alarme : état seulement', r.status === 200 && r.body.every((a) => a.restricted), r.text);
  check('alarme : sans secret ni adresse', sansSecret(r) && sansIp(r), r.text);
  r = await ext(xs[gest], 'POST', `/alarms/${ids.al}/command`, { action: 'arm', subsystem: 1, mode: 'away', code: '1234' });
  check('commande d’alarme refusée (403)', r.status === 403, r.status);
  r = await ext(xs[gest], 'GET', '/access');
  check('accès : terminaux en état seulement', r.status === 200 && r.body.restricted === true && r.body.terminals.every((t) => t.restricted), r.text);
  check('accès : sans secret ni adresse', sansSecret(r) && sansIp(r), r.text);
  r = await ext(xs[gest], 'POST', `/access/terminals/${ids.term}/open`, { door: 1 });
  check('ouverture de porte refusée (403)', r.status === 403, r.status);
  r = await ext(xs[gest], 'GET', '/access/users');
  check('personnes refusées (403)', r.status === 403, r.status);

  // Réseau local, administrateur, opérateur non concerné par la règle
  r = await call(gest, 'GET', '/cameras');
  check('réseau local : contenu complet', r.status === 200 && !r.body[0].restricted, r.text);
  r = await ext(xs[admin], 'GET', '/cameras');
  check('administrateur depuis Internet : contenu complet', r.status === 200 && !r.body[0].restricted, r.text);
  r = await ext(xs[oper], 'GET', '/cameras');
  check('opérateur (règle non coupée) : contenu complet', r.status === 200 && !r.body[0].restricted, r.text);

  // Exception par compte
  const accounts = (await call(admin, 'GET', '/auth/accounts')).body.accounts;
  const gestU = accounts.find((a) => a.role === 'manager').username, operU = accounts.find((a) => a.role === 'operator').username, adminU = accounts.find((a) => a.role === 'admin').username;
  r = await call(admin, 'POST', `/auth/accounts/${gestU}/internet`, { video: 'allow' });
  check('exception : autoriser la vidéo', r.status === 200, r.text);
  r = await ext(xs[gest], 'GET', '/cameras');
  check('exception appliquée : caméra complète', r.status === 200 && !r.body[0].restricted, r.text);
  r = await ext(xs[gest], 'GET', '/alarms');
  check('autres modules toujours limités', r.body.every((a) => a.restricted), r.text);
  r = await call(admin, 'POST', `/auth/accounts/${operU}/internet`, { video: 'state' });
  r = await ext(xs[oper], 'GET', '/cameras');
  check('exception : retirer l’accès à un opérateur', r.status === 200 && r.body.every((c) => c.restricted), r.text);
  r = await call(oper, 'GET', '/cameras');
  check('… mais pas depuis le réseau local', r.status === 200 && !r.body[0].restricted, r.text);
  r = await call(admin, 'POST', `/auth/accounts/${adminU}/internet`, { video: 'state' });
  check('administrateur : exception refusée (409)', r.status === 409, r.status);
  r = await call(admin, 'POST', `/auth/accounts/${gestU}/internet`, { video: 'peut-etre' });
  check('choix invalide : 400', r.status === 400, r.status);
  r = await call(gest, 'POST', `/auth/accounts/${gestU}/internet`, { video: 'allow' });
  check('gestionnaire ne se donne pas l’accès (403)', r.status === 403, r.status);
  r = await call(admin, 'GET', '/auth/accounts');
  check('comptes : exception visible', r.body.accounts.find((a) => a.username === operU).internet?.video === 'state', r.text);
  r = await call(admin, 'POST', `/auth/accounts/${gestU}/internet`, { video: 'role' });
  r = await ext(xs[gest], 'GET', '/cameras');
  check('« suivre le rôle » : la règle du rôle revient', r.body.every((c) => c.restricted), r.text);
  await call(admin, 'POST', `/auth/accounts/${operU}/internet`, { video: 'role' });

  // Alertes et journal
  r = await ext(xs[gest], 'GET', '/events?limit=200');
  check('journal : rien des modules limités', r.status === 200 && !r.body.some((e) => [ids.cam, ids.al, ids.term].includes(e.deviceId) && !/online|offline/.test(e.kind)), r.text.slice(0, 300));
  r = await call(admin, 'GET', '/events?limit=200');
  const trace = r.body.filter((e) => /Accès depuis Internet modifié/.test(e.text));
  check('réglages au journal avec l’auteur', trace.length >= 4 && trace.every((e) => e.by), JSON.stringify(trace[0]));

  // Retour à l'état d'origine
  for (const m of ['video', 'alarme', 'acces']) await call(admin, 'POST', '/internet-access', { site, module: m, role: 'manager', allowed: true });
  r = await ext(xs[gest], 'GET', '/cameras');
  check('réautorisé : contenu complet', r.status === 200 && !r.body[0].restricted, r.text);
} finally {
  if (ids.cam) await call(admin, 'DELETE', `/cameras/${ids.cam}`);
  if (ids.al) await call(admin, 'DELETE', `/alarms/${ids.al}`, { code: '1234' });
  if (ids.term) await call(admin, 'DELETE', `/access/terminals/${ids.term}`);
}
fin();
sims.forEach((s) => s.kill());
