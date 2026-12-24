// Vente en SaaS, lots 1 et 2 (11 déc. 2026) : code de mise en service (boîtier sans écran), écritures sûres, adresse e-mail
// des comptes, mot de passe oublié (code par e-mail), double authentification (TOTP, codes de secours, réglage « exigée des
// administrateurs »), accès support.
// - Mise en service : seconde passerelle neuve lancée ici (ports du banc + 2), sans compte ; le poste du réseau local est
//   simulé en appelant la passerelle par l'adresse IP du PC sur le réseau (pas 127.0.0.1). Sans réseau : partie ignorée.
// - Mot de passe oublié : faux serveur d'envoi (SMTP sans chiffrement, sans mot de passe) lancé ici sur 127.0.0.1.
// - Postes extérieurs : en HTTPS (autorité du banc, NODE_EXTRA_CA_CERTS ; l'essai se relance lui-même avec), adresses de
//   relais tirées au hasard dans 198.18/15 (plage réservée aux essais) pour qu'un second passage n'hérite d'aucun blocage.
// Remet le banc en l'état (finally) : messagerie retirée, adresses e-mail retirées, mots de passe du banc, double
// authentification et réglage retirés, compte d'essai et accès support retirés, seconde passerelle arrêtée.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login, sansIp, sansSecret } from './outils.mjs';

const require = createRequire(import.meta.url);
const totp = require('../../modules/comptes/service/totp.js');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PORT = Number(new URL(B).port) || 80;
const HTTPS_PORT = Number(process.env.BANC_HTTPS) || 3444;
const HTTPS = `https://127.0.0.1:${HTTPS_PORT}`;
const BANC = fileURLToPath(new URL('../../../.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs', import.meta.url));
const COMPTES = new Function(`return ${readFileSync(BANC, 'utf8').match(/export const COMPTES = (\[[\s\S]*?\n\]);/)[1]}`)();
const compte = (role) => COMPTES.find((c) => c.role === role);
const isWin = process.platform === 'win32';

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

// ---------- Outils ----------
// Requête brute (http ou https, autorité donnée, en-têtes libres) → { status, body, text, cookie, location }
function req(url, method = 'GET', body, headers = {}, ca) {
  const u = new URL(url), lib = u.protocol === 'https:' ? https : http;
  const data = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  return new Promise((ok, ko) => {
    const r = lib.request(u, { method, ca, headers: { Origin: u.origin, ...(data && !Buffer.isBuffer(body) && { 'Content-Type': 'application/json' }), ...(data && { 'Content-Length': data.length }), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let parsed = null; try { parsed = JSON.parse(text); } catch {}
        ok({ status: res.statusCode, body: parsed, text, cookie: (res.headers['set-cookie'] || [])[0]?.split(';')[0] || null, location: res.headers.location || null });
      });
    });
    r.on('error', ko);
    r.setTimeout(20000, () => r.destroy(new Error('délai dépassé')));
    if (data) r.write(data);
    r.end();
  });
}
// Poste extérieur (relais) en HTTPS sur le banc
const relais = () => `198.${18 + Math.floor(Math.random() * 2)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;
const ext = (ip, cookie) => ({ 'X-Forwarded-For': ip, ...(cookie && { Cookie: cookie }) });
const hx = (ip, method, path, body, cookie) => req(`${HTTPS}/api${path}`, method, body, ext(ip, cookie));
// Adresse du PC sur le réseau local (poste du réseau local simulé)
const LAN = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))?.address || null;
const codeNow = (secret, d = 0) => totp.hotp(totp.unbase32(secret), totp.stepAt() + d);

// Faux serveur d'envoi : garde les messages reçus
const mails = [];
const smtp = net.createServer((s) => {
  let buf = '', inData = false, cur = { to: [], data: '' };
  s.write('220 banc.test ESMTP\r\n');
  s.on('data', (c) => {
    buf += c.toString('utf8');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (inData) {
        if (line === '.') { inData = false; mails.push(cur); cur = { to: [], data: '' }; s.write('250 reçu\r\n'); } else cur.data += `${line}\n`;
        continue;
      }
      const v = line.slice(0, 4).toUpperCase();
      if (v === 'EHLO' || v === 'HELO') s.write('250-banc.test\r\n250 8BITMIME\r\n');
      else if (v === 'MAIL') s.write('250 ok\r\n');
      else if (v === 'RCPT') { cur.to.push(line.replace(/^RCPT TO:\s*/i, '').replace(/[<>]/g, '')); s.write('250 ok\r\n'); }
      else if (v === 'DATA') { inData = true; s.write('354 suite\r\n'); }
      else if (v === 'QUIT') { s.write('221 au revoir\r\n'); s.end(); }
      else s.write('250 ok\r\n');
    }
  });
  s.on('error', () => {});
});
await new Promise((ok) => smtp.listen(0, '127.0.0.1', ok));
const SMTP_PORT = smtp.address().port;
// Texte du message (corps en quoted-printable ou base64 selon sendMail) : on cherche le code dans les deux
function mailText(m) {
  const raw = m.data;
  const qp = raw.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  let b64 = '';
  for (const part of raw.split(/\n\n/)) { if (/^[A-Za-z0-9+/=\n]{40,}$/.test(part.trim())) { try { b64 += Buffer.from(part.replace(/\s/g, ''), 'base64').toString('utf8'); } catch {} } }
  return `${raw}\n${Buffer.from(qp, 'latin1').toString('utf8')}\n${b64}`;
}
const codeOf = (m) => (/\b([A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5})\b/.exec(mailText(m)) || [])[1];

// ---------- Seconde passerelle neuve (mise en service) ----------
const P2 = PORT + 2, H2 = HTTPS_PORT + 2;
const NEUF = mkdtempSync(join(os.tmpdir(), 'yax-neuf-'));
let neuf = null, neufLog = '';
async function demarrerNeuve() {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config.exemple.json'), 'utf8'));
  Object.assign(cfg, { siteName: 'Boîtier neuf', port: P2, dataDir: 'data', video: { apiPort: 1991, webrtcPort: 8562 } });
  writeFileSync(join(NEUF, 'config.json'), JSON.stringify(cfg, null, 2));
  neuf = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, YAX_CONFIG: join(NEUF, 'config.json'), HTTPS_PORT: String(H2), PORT: String(P2) }, stdio: ['ignore', 'pipe', 'pipe'] });
  neuf.stdout.on('data', (c) => { neufLog += c; });
  neuf.stderr.on('data', (c) => { neufLog += c; });
  for (let i = 0; i < 60; i++) {
    try { const r = await req(`http://127.0.0.1:${P2}/api/auth/me`); if (r.status === 200) return true; } catch { /* pas encore */ }
    await attendre(250);
  }
  return false;
}

const A = compte('admin'), G = compte('manager'), O = compte('operator');
const cookies = [];
let admin = null, tmpUser = null, adm2Made = false, supportOpen = false, gestTotp = null, adminTotp = null, smtpSet = false;

try {
  // ===================== Lot 1 : code de mise en service =====================
  check('seconde passerelle neuve démarrée', await demarrerNeuve(), neufLog.slice(-500));
  const codeFile = join(NEUF, 'data', 'mise-en-service.json');
  const code = JSON.parse(readFileSync(codeFile, 'utf8')).code;
  check('code de mise en service créé au premier démarrage, fichier 0600', /^[A-HJKMNP-Z2-9]{12}$/.test(code) && (isWin || (statSync(codeFile).mode & 0o777) === 0o600));
  const formatted = code.match(/.{4}/g).join('-');
  check('code affiché au démarrage (journal de la passerelle)', neufLog.includes(formatted), neufLog.slice(0, 600));
  const cli = spawnSync(process.execPath, ['tools/mise-en-service.js'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, YAX_CONFIG: join(NEUF, 'config.json') } });
  check('node tools/mise-en-service.js affiche le même code', cli.status === 0 && cli.stdout.includes(formatted), cli.stdout + cli.stderr);
  let r = await req(`http://127.0.0.1:${P2}/api/auth/me`);
  check('PC de la passerelle : premier compte sans code (firstRun local)', r.body?.firstRun === 'local' && r.body.configured === false, r.body);
  r = await req(`https://127.0.0.1:${H2}/api/auth/setup`, 'POST', { name: 'Intrus', username: 'intrus', password: 'motdepasse-9', code }, { 'X-Forwarded-For': '8.8.8.8' }, readFileSync(join(NEUF, 'data', 'tls', 'ca.crt')));
  check('poste extérieur : premier compte refusé même avec le code (403)', r.status === 403, r);
  if (!LAN) {
    console.log('IGNORÉ  poste du réseau local : ce PC n\'a pas d\'adresse sur un réseau privé');
  } else {
    const L = `http://${LAN}:${P2}`;
    r = await req(`${L}/api/auth/me`);
    check('poste du réseau local : code de mise en service demandé (firstRun code)', r.body?.firstRun === 'code', r.body);
    const body = { name: 'Awa Ndiaye', username: 'awa.ndiaye', password: 'motdepasse-1', email: 'awa@banc.test' };
    r = await req(`${L}/api/auth/setup`, 'POST', body);
    check('réseau local : premier compte sans code refusé (400)', r.status === 400 && /mise en service/.test(r.body?.error), r);
    r = await req(`${L}/api/auth/setup`, 'POST', { ...body, code: 'ABCD-EFGH-JKMN' });
    check('réseau local : code faux refusé (403, essais restants)', r.status === 403 && /encore 4 essais/.test(r.body?.error), r);
    r = await req(`${L}/api/backup/inspect`, 'POST', Buffer.from('pas une sauvegarde'), { 'Content-Type': 'application/octet-stream', 'X-Yax-Phrase': 'phrase' });
    check('réseau local : restauration sans code refusée (400)', r.status === 400 && /mise en service/.test(r.body?.error), r);
    r = await req(`${L}/api/backup/inspect`, 'POST', Buffer.from('pas une sauvegarde'), { 'Content-Type': 'application/octet-stream', 'X-Yax-Phrase': 'phrase', 'X-Yax-Code': 'XXXX' });
    check('réseau local : restauration avec un code faux refusée (403)', r.status === 403 && /mise en service/.test(r.body?.error), r);
    r = await req(`${L}/api/backup/inspect`, 'POST', Buffer.from('pas une sauvegarde'), { 'Content-Type': 'application/octet-stream', 'X-Yax-Phrase': 'phrase', 'X-Yax-Code': encodeURIComponent(formatted) });
    check('réseau local : bon code, le fichier est ensuite examiné (pas un refus du code)', r.status >= 400 && r.status !== 401 && r.status !== 423 && !/mise en service/.test(r.body?.error || ''), r);
    r = await req(`${L}/api/backup/restore`, 'POST', { token: 'inconnu', code: 'faux' });
    check('réseau local : dépôt de la restauration avec un code faux refusé (403)', r.status === 403 && /mise en service/.test(r.body?.error), r);
    r = await req(`${L}/api/auth/setup`, 'POST', { ...body, name: '', code: formatted });
    check('réseau local : bon code mais compte invalide (400), code gardé', r.status === 400 && existsSync(codeFile), r);
    r = await req(`${L}/api/auth/setup`, 'POST', { ...body, code: formatted.toLowerCase() });
    check('réseau local : premier compte créé avec le code (administrateur, session ouverte)', r.status === 200 && r.body?.user?.role === 'admin' && Boolean(r.cookie), r);
    check('code de mise en service effacé une fois le compte créé', !existsSync(codeFile));
    const n1 = r.cookie;
    r = await req(`${L}/api/auth/accounts`, 'GET', undefined, { Cookie: n1 });
    check('premier compte : adresse e-mail enregistrée', r.body?.accounts?.[0]?.email === 'awa@banc.test', r.body);
    r = await req(`${L}/api/events?limit=20`, 'GET', undefined, { Cookie: n1 });
    check('journal : premier compte créé « avec le code de mise en service », sans le code', /code de mise en service/.test(r.text) && !r.text.includes(code), r.text.slice(0, 400));
    r = await req(`${L}/api/auth/me`);
    check('après la mise en service : plus de premier compte (firstRun null)', r.body?.configured === true && r.body.firstRun === null, r.body);
    r = await req(`${L}/api/auth/setup`, 'POST', { ...body, username: 'autre', code: formatted });
    check('second premier compte refusé (409)', r.status === 409, r);
    const cli2 = spawnSync(process.execPath, ['tools/mise-en-service.js'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, YAX_CONFIG: join(NEUF, 'config.json') } });
    check('tools/mise-en-service.js : « le code ne sert plus » une fois un compte créé', /ne sert plus/.test(cli2.stdout) && !existsSync(codeFile), cli2.stdout);
  }
  neuf.kill('SIGTERM'); neuf = null;

  // ===================== Lot 1 : écritures sûres =====================
  admin = await login('admin'); cookies.push(admin);
  const site = (await call(admin, 'GET', '/config')).body.siteName;
  r = await call(admin, 'POST', '/settings', { siteName: `${site} ` + 'x' }); // modification, puis retour au nom d'origine
  await call(admin, 'POST', '/settings', { siteName: site });
  const cfgPath = join(DOSSIER, 'config.json');
  check('config.json écrit en 0600 (mots de passe des appareils), sans fichier temporaire laissé', (isWin || (statSync(cfgPath).mode & 0o777) === 0o600) && !existsSync(`${cfgPath}.tmp`), (statSync(cfgPath).mode & 0o777).toString(8));
  check('comptes.json en 0600', isWin || (statSync(join(DOSSIER, 'data', 'comptes.json')).mode & 0o777) === 0o600);

  // ===================== Lot 2 : adresse e-mail =====================
  r = await call(admin, 'POST', `/auth/accounts/${O.username}/email`, { email: 'pas-une-adresse' });
  check('adresse e-mail invalide refusée (400)', r.status === 400, r.body);
  r = await call(admin, 'POST', `/auth/accounts/${O.username}/email`, { email: 'Oper@Banc.Test ' });
  check('administrateur : adresse e-mail d\'un compte enregistrée (en minuscules)', r.status === 200 && r.body.email === 'oper@banc.test', r.body);
  r = await call(admin, 'POST', `/auth/accounts/${G.username}/email`, { email: 'oper@banc.test' });
  check('adresse déjà prise par un autre compte refusée (409)', r.status === 409, r.body);
  let g = await login('manager'); cookies.push(g);
  r = await call(g, 'POST', `/auth/accounts/${O.username}/email`, { email: 'x@banc.test' });
  check('gestionnaire : adresse d\'un autre compte refusée (403)', r.status === 403, r.body);
  const o = await login('operator'); cookies.push(o);
  r = await call(o, 'POST', '/auth/email', { email: 'oper2@banc.test', current: 'mauvais' });
  check('sa propre adresse : mot de passe actuel exigé (403)', r.status === 403, r.body);
  r = await call(o, 'POST', '/auth/email', { email: 'oper2@banc.test', current: O.password });
  check('sa propre adresse : enregistrée avec le mot de passe actuel', r.status === 200 && r.body.email === 'oper2@banc.test', r.body);
  r = await call(o, 'POST', '/auth/name', { name: 'Autre Nom', current: 'mauvais' });
  check('son propre nom : mot de passe actuel exigé (403)', r.status === 403, r.body);
  r = await call(o, 'POST', '/auth/name', { name: ' ', current: O.password });
  check('son propre nom : vide refusé (400)', r.status === 400, r.body);
  r = await call(o, 'POST', '/auth/name', { name: 'support  Fournisseur', current: O.password });
  check('son propre nom : « Support fournisseur » réservé (400)', r.status === 400, r.body);
  const nomAvant = (await call(o, 'GET', '/auth/me')).body.user.name;
  r = await call(o, 'POST', '/auth/name', { name: '  Awa   Essai ', current: O.password });
  check('son propre nom : enregistré, espaces réduits', r.status === 200 && r.body.name === 'Awa Essai' && r.body.username === O.username && sansSecret(r), r.body);
  r = await call(o, 'GET', '/auth/me');
  check('son propre nom : relu par la session', r.body.user?.name === 'Awa Essai', r.body.user);
  r = await call(admin, 'GET', '/events');
  check('son propre nom : journal avec l\'ancien et le nouveau', r.text.includes(`Nom modifié : ${nomAvant} → Awa Essai`), r.text.slice(0, 300));
  r = await call(o, 'POST', '/auth/name', { name: nomAvant, current: O.password });
  check('son propre nom : rétabli', r.status === 200 && r.body.name === nomAvant, r.body);
  r = await call(null, 'POST', '/auth/name', { name: 'X', current: 'y' });
  check('son propre nom sans session refusé (401)', r.status === 401, r.status);
  r = await call(o, 'POST', '/auth/name', { name: 'X', current: O.password }, { origine: 'http://autre.test' });
  check('son propre nom depuis une autre origine refusé (403)', r.status === 403, r.status);
  r = await call(o, 'GET', '/auth/me');
  check('me : adresse et état de la double authentification, sans secret', r.body.user?.email === 'oper2@banc.test' && r.body.user.totp === false && sansSecret(r), r.body.user);
  r = await call(null, 'GET', '/devices?vue=supervision');
  check('supervision : aucune adresse e-mail', !/banc\.test/.test(r.text));

  // ===================== Lot 2 : mot de passe oublié =====================
  const notif = (await call(admin, 'GET', '/notifications')).body;
  if (notif?.email?.host) {
    console.log('IGNORÉ  messagerie déjà réglée sur le banc : réponse 409 sans messagerie non essayée');
  } else {
    r = await hx(relais(), 'POST', '/auth/forgot', { login: O.username });
    check('mot de passe oublié sans messagerie réglée : 409 avec la marche à suivre', r.status === 409 && /administrateur/.test(r.body?.error), r.body);
  }
  r = await call(admin, 'POST', '/notifications/email', { host: '127.0.0.1', port: SMTP_PORT, secure: 'none', username: '', fromAddress: 'passerelle@banc.test', fromName: 'Banc' });
  smtpSet = r.status === 200;
  check('faux serveur d\'envoi réglé', smtpSet, r.body);
  // Compte d'essai au nom tiré au hasard : les limites d'envoi (3 codes par compte et par heure) restent en mémoire du banc
  const T = { username: `oubli.${Math.random().toString(36).slice(2, 8)}`, name: 'Compte oubli', password: 'motdepasse-oubli' };
  T.email = `${T.username}@banc.test`;
  r = await call(admin, 'POST', '/auth/accounts', { ...T, role: 'operator' });
  tmpUser = r.status === 201 ? T.username : null;
  check('compte d\'essai créé avec une adresse e-mail', Boolean(tmpUser) && r.body.email === T.email, r.body);
  const t = (await req(`${B}/api/auth/login`, 'POST', { username: T.username, password: T.password })).cookie;
  cookies.push(t);
  r = await call(null, 'GET', '/auth/me');
  check('page de connexion : « Mot de passe oublié » proposé (reset)', r.body.reset === true && r.body.user === null, r.body);
  const ipA = relais();
  r = await hx(ipA, 'POST', '/auth/forgot', { login: 'personne' });
  const r2 = await hx(ipA, 'POST', '/auth/forgot', { login: G.username });
  await attendre(800);
  check('compte inconnu ou sans adresse : même réponse, aucun message', r.status === 200 && r2.status === 200 && JSON.stringify(r.body) === JSON.stringify(r2.body) && mails.length === 0, [r.body, r2.body, mails.length]);
  r = await hx(ipA, 'POST', '/auth/forgot', { login: T.email.toUpperCase() });
  for (let i = 0; i < 40 && mails.length < 1; i++) await attendre(100);
  const m1 = mails[0];
  check('compte avec adresse (saisie par l\'adresse) : même réponse, code envoyé à son adresse', r.status === 200 && m1?.to.includes(T.email) && Boolean(codeOf(m1)), [r.body, m1?.to]);
  const t1 = m1 ? mailText(m1) : '';
  check('message : identifiant et validité, ni adresse IP ni nom de personne', t1.includes(`« ${T.username} »`) && /30 minutes/.test(t1) && !/198\.1[89]\.|127\.0\.0\.1/.test(t1) && !t1.includes(T.name), t1.slice(0, 600));
  const ipB = relais();
  // Un envoi à la fois : l'envoi n'est pas attendu par la route, deux messages partis ensemble peuvent arriver dans le désordre
  for (const n of [2, 3]) {
    await hx(ipB, 'POST', '/auth/forgot', { login: T.username });
    for (let i = 0; i < 40 && mails.length < n; i++) await attendre(100);
  }
  r = await hx(relais(), 'POST', '/auth/forgot', { login: T.username });
  await attendre(800);
  check('3 codes par heure et par compte : le 4e n\'est pas envoyé (réponse identique)', mails.length === 3 && r.status === 200, mails.length);
  const ipD = relais();
  for (let i = 0; i < 5; i++) await hx(ipD, 'POST', '/auth/forgot', { login: `inconnu${i}` });
  r = await hx(ipD, 'POST', '/auth/forgot', { login: 'inconnu' });
  check('5 demandes par heure et par poste : la 6e refusée (429)', r.status === 429, r.body);
  const lastCode = codeOf(mails[2]);
  const ipE = relais();
  r = await hx(ipE, 'POST', '/auth/reset', { login: T.username, code: codeOf(mails[0]), password: 'nouveau-mdp-1' });
  check('ancien code remplacé par le dernier envoyé : refusé (403)', r.status === 403 && /Code incorrect/.test(r.body?.error), r.body);
  r = await hx(ipE, 'POST', '/auth/reset', { login: T.username, code: lastCode, password: 'court' });
  check('bon code, mot de passe trop court : 400, code gardé', r.status === 400, r.body);
  r = await call(t, 'GET', '/auth/me');
  check('avant la réinitialisation : session de du compte ouverte', Boolean(r.body.user), r.body);
  r = await hx(ipE, 'POST', '/auth/reset', { login: T.username, code: lastCode.toLowerCase(), password: 'nouveau-mdp-1' });
  check('mot de passe réinitialisé avec le code', r.status === 200 && r.body.ok === true, r.body);
  r = await call(t, 'GET', '/auth/me');
  check('sessions ouvertes fermées après la réinitialisation', r.body.user === null, r.body);
  r = await hx(relais(), 'POST', '/auth/reset', { login: T.username, code: lastCode, password: 'nouveau-mdp-2' });
  check('code à usage unique (403 au second usage)', r.status === 403, r.body);
  r = await req(`${B}/api/auth/login`, 'POST', { username: T.username, password: 'nouveau-mdp-1' });
  check('connexion avec le nouveau mot de passe', r.status === 200 && Boolean(r.cookie), r.body);
  if (r.cookie) cookies.push(r.cookie);
  r = await call(admin, 'GET', '/events?limit=60');
  check('journal : demandes et réinitialisation inscrites, sans code ni adresse e-mail', /Mot de passe oublié : code envoyé/.test(r.text) && /réinitialisé par code envoyé par e-mail/.test(r.text) && !r.text.includes(lastCode) && !r.text.includes(T.email), r.text.slice(0, 300));

  // ===================== Lot 2 : double authentification (gestionnaire) =====================
  r = await call(g, 'POST', '/auth/2fa/start', { current: 'mauvais' });
  check('activation : mot de passe actuel exigé (403)', r.status === 403, r.body);
  r = await call(g, 'POST', '/auth/2fa/start', { current: G.password });
  const gSecret = r.body?.secret?.replace(/\s/g, '');
  check('activation : clé, adresse otpauth et QR code (SVG)', r.status === 200 && /^[A-Z2-7]{32}$/.test(gSecret || '') && r.body.uri.startsWith('otpauth://totp/Yaxaanaal:') && r.body.qr.startsWith('<svg'), r.body && { ...r.body, qr: r.body.qr?.slice(0, 40) });
  r = await call(g, 'POST', '/auth/2fa/enable', { code: '000000' });
  check('activation : code faux refusé (403)', r.status === 403, r.body);
  r = await call(g, 'POST', '/auth/2fa/enable', { code: codeNow(gSecret) });
  const gCodes = r.body?.codes || [];
  check('activation : 10 codes de secours donnés une fois', r.status === 200 && gCodes.length === 10 && gCodes.every((c) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(c)), r.body);
  gestTotp = gSecret;
  r = await call(admin, 'GET', '/auth/accounts');
  const ga = r.body.accounts.find((a) => a.username === G.username);
  check('comptes : double authentification activée, 10 codes restants, sans la clé ni les codes', ga?.totp === true && ga.backupLeft === 10 && !r.text.includes(gSecret) && !gCodes.some((c) => r.text.includes(c)) && sansSecret(r), ga);
  r = await req(`${B}/api/auth/login`, 'POST', { username: G.username, password: G.password });
  check('connexion : mot de passe seul → ticket, aucune session', r.status === 200 && r.body.need2fa === true && Boolean(r.body.ticket) && !r.cookie, r);
  let ticket = r.body.ticket;
  r = await hx(relais(), 'POST', '/auth/login2', { ticket, code: codeNow(gSecret, 1) });
  check('ticket présenté depuis un autre poste refusé (401)', r.status === 401, r.body);
  ticket = (await req(`${B}/api/auth/login`, 'POST', { username: G.username, password: G.password })).body.ticket;
  r = await req(`${B}/api/auth/login2`, 'POST', { ticket, code: '123456' });
  check('code faux refusé (403, essais restants)', r.status === 403 && /Code incorrect/.test(r.body?.error), r.body);
  r = await req(`${B}/api/auth/login2`, 'POST', { ticket, code: gCodes[0].toLowerCase() });
  check('code de secours accepté (session ouverte)', r.status === 200 && Boolean(r.cookie), r.body);
  if (r.cookie) cookies.push(r.cookie);
  ticket = (await req(`${B}/api/auth/login`, 'POST', { username: G.username, password: G.password })).body.ticket;
  r = await req(`${B}/api/auth/login2`, 'POST', { ticket, code: gCodes[0] });
  check('code de secours à usage unique (403 au second usage)', r.status === 403, r.body);
  const next = codeNow(gSecret, 1);
  r = await req(`${B}/api/auth/login2`, 'POST', { ticket, code: next });
  check('code de l\'application accepté (période suivante, horloge décalée)', r.status === 200 && Boolean(r.cookie), r.body);
  let g2 = r.cookie; if (g2) cookies.push(g2);
  ticket = (await req(`${B}/api/auth/login`, 'POST', { username: G.username, password: G.password })).body.ticket;
  r = await req(`${B}/api/auth/login2`, 'POST', { ticket, code: next });
  check('code de l\'application déjà utilisé refusé (rejeu, 403)', r.status === 403, r.body);
  const ipF = relais();
  ticket = (await hx(ipF, 'POST', '/auth/login', { username: G.username, password: G.password })).body?.ticket;
  for (let i = 0; i < 4; i++) r = await hx(ipF, 'POST', '/auth/login2', { ticket, code: '000000' });
  check('4e code faux : encore 1 essai', r.status === 403 && /encore 1 essai/.test(r.body?.error), r.body);
  r = await hx(ipF, 'POST', '/auth/login2', { ticket, code: '000000' });
  check('5e code faux : poste bloqué (423)', r.status === 423, r.body);
  r = await hx(relais(), 'POST', '/auth/login2', { ticket, code: codeNow(gSecret, 1) });
  check('ticket abandonné après 5 codes faux (401)', r.status === 401, r.body);
  r = await call(g2, 'POST', '/auth/2fa/disable', { current: G.password, code: '000000' });
  check('désactivation : code faux refusé (403)', r.status === 403, r.body);
  r = await call(g2, 'POST', '/auth/2fa/disable', { current: G.password, code: gCodes[1] });
  check('désactivation avec le mot de passe et un code de secours', r.status === 200, r.body);
  gestTotp = null;
  r = await req(`${B}/api/auth/login`, 'POST', { username: G.username, password: G.password });
  check('après la désactivation : mot de passe seul suffit', r.status === 200 && Boolean(r.cookie), r.body);
  g2 = r.cookie; cookies.push(g2);
  // Téléphone perdu : un administrateur retire la double authentification
  const st = await call(g2, 'POST', '/auth/2fa/start', { current: G.password });
  const s2 = st.body.secret.replace(/\s/g, '');
  await call(g2, 'POST', '/auth/2fa/enable', { code: codeNow(s2) });
  gestTotp = s2;
  r = await call(admin, 'DELETE', `/auth/accounts/${G.username}/2fa`);
  check('administrateur : double authentification d\'un autre compte retirée', r.status === 200 && r.body.totp === false, r.body);
  gestTotp = null;
  r = await call(g2, 'GET', '/auth/me');
  check('ses sessions sont fermées', r.body.user === null, r.body);
  r = await call(admin, 'DELETE', `/auth/accounts/${A.username}/2fa`);
  check('pas pour son propre compte (409)', r.status === 409, r.body);
  g = await login('manager'); cookies.push(g); // sessions du gestionnaire fermées par le retrait ci-dessus

  // ===================== Lot 2 : double authentification exigée des administrateurs =====================
  r = await call(admin, 'POST', '/auth/policy', { require2faAdmins: true });
  check('réglage refusé tant que l\'administrateur ne l\'a pas lui-même (409)', r.status === 409, r.body);
  const sa = (await call(admin, 'POST', '/auth/2fa/start', { current: A.password })).body.secret.replace(/\s/g, '');
  r = await call(admin, 'POST', '/auth/2fa/enable', { code: codeNow(sa) });
  const aCodes = r.body?.codes || [];
  adminTotp = sa;
  check('administrateur : double authentification activée', r.status === 200 && aCodes.length === 10, r.body);
  r = await call(g, 'POST', '/auth/policy', { require2faAdmins: true });
  check('gestionnaire : réglage refusé (403)', r.status === 403, r.body);
  r = await call(admin, 'POST', '/auth/policy', { require2faAdmins: true });
  check('double authentification exigée des administrateurs', r.status === 200 && r.body.require2faAdmins === true && r.body.adminsWithout === 0, r.body);
  r = await call(admin, 'POST', '/auth/accounts', { name: 'Second administrateur', username: 'adm2.essai', password: 'motdepasse-adm2', role: 'admin' });
  adm2Made = r.status === 201;
  check('second administrateur créé', adm2Made, r.body);
  r = await req(`${B}/api/auth/login`, 'POST', { username: 'adm2.essai', password: 'motdepasse-adm2' });
  const p2 = r.cookie;
  check('sans double authentification : session d\'activation (mustEnroll)', r.status === 200 && r.body.user?.mustEnroll === true && Boolean(p2), r.body);
  if (p2) cookies.push(p2);
  r = await call(p2, 'GET', '/alerts');
  check('session d\'activation : À traiter refusé (401)', r.status === 401, r.status);
  r = await call(p2, 'GET', '/devices');
  check('session d\'activation : vue réduite comme sans session (aucune adresse IP)', r.status === 200 && sansIp(r), r.text.slice(0, 200));
  r = await call(p2, 'GET', '/auth/accounts');
  check('session d\'activation : comptes refusés (403, enroll2fa)', r.status === 403 && r.body?.enroll2fa === true, r.body);
  r = await req(`${B}/admin/`, 'GET', undefined, { Cookie: p2 });
  check('session d\'activation : back-office renvoyé vers la connexion', r.status === 302 && /\/connexion/.test(r.location || ''), r.status);
  r = await call(p2, 'GET', '/auth/me');
  check('session d\'activation : me la signale', r.body.user?.mustEnroll === true && r.body.user.can.operate === false, r.body.user);
  r = await call(p2, 'POST', '/auth/2fa/start', {});
  const s3 = r.body?.secret?.replace(/\s/g, '');
  check('session d\'activation : activation sans redemander le mot de passe', r.status === 200 && Boolean(s3), r.body);
  r = await call(p2, 'POST', '/auth/2fa/enable', { code: codeNow(s3) });
  check('activation faite : 10 codes de secours', r.status === 200 && r.body.codes?.length === 10, r.body);
  r = await call(p2, 'GET', '/alerts');
  check('après l\'activation : la même session ouvre le back-office', r.status === 200, r.status);
  r = await call(admin, 'POST', '/auth/2fa/disable', { current: A.password, code: aCodes[0] });
  check('réglage coché : un administrateur ne peut pas désactiver la sienne (409)', r.status === 409, r.body);
  r = await call(admin, 'POST', '/auth/2fa/codes', { current: A.password });
  check('nouveaux codes de secours (les anciens ne valent plus)', r.status === 200 && r.body.codes?.length === 10 && !r.body.codes.includes(aCodes[0]), r.body);
  const aCodes2 = r.body.codes;
  r = await call(admin, 'POST', '/auth/policy', { require2faAdmins: false });
  check('réglage décoché', r.status === 200 && r.body.require2faAdmins === false, r.body);
  r = await call(admin, 'DELETE', '/auth/accounts/adm2.essai');
  adm2Made = r.status !== 200;
  check('second administrateur retiré', !adm2Made, r.body);
  r = await call(admin, 'POST', '/auth/2fa/disable', { current: A.password, code: aCodes[1] });
  check('ancien code de secours refusé après renouvellement (403)', r.status === 403, r.body);
  r = await call(admin, 'POST', '/auth/2fa/disable', { current: A.password, code: aCodes2[0] });
  check('administrateur : double authentification désactivée', r.status === 200, r.body);
  adminTotp = null;

  // ===================== Lot 2 : accès support =====================
  r = await call(g, 'POST', '/auth/support', { days: 2 });
  check('gestionnaire : accès support refusé (403)', r.status === 403, r.body);
  r = await call(admin, 'POST', '/auth/support', { days: 9 });
  check('durée hors de 1 à 7 jours refusée (400)', r.status === 400, r.body);
  r = await call(admin, 'POST', '/auth/support', { days: 2, role: 'admin' });
  supportOpen = r.status === 201;
  const sp = r.body?.password || '';
  check('accès support ouvert : mot de passe de 16 signes, échéance dans 2 jours', supportOpen && /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/.test(sp) && Math.abs(r.body.account.expiresAt - Date.now() - 2 * 86400000) < 60000, r.body);
  r = await call(admin, 'POST', '/auth/support', { days: 1 });
  check('un seul accès support à la fois (409)', r.status === 409, r.body);
  r = await call(admin, 'GET', '/auth/accounts');
  check('comptes : accès support listé, sans son mot de passe', r.body.accounts.some((a) => a.support && a.username === 'support') && !r.text.includes(sp) && sansSecret(r), r.body.accounts.map((a) => a.username));
  r = await req(`${B}/api/auth/login`, 'POST', { username: 'support', password: sp.replace(/-/g, '').toLowerCase() });
  const sc = r.cookie;
  check('connexion de l\'accès support (mot de passe saisi sans tirets)', r.status === 200 && Boolean(sc), r.body);
  if (sc) cookies.push(sc);
  r = await call(sc, 'GET', '/auth/accounts');
  check('accès support : liste des comptes lisible', r.status === 200, r.status);
  r = await call(sc, 'POST', '/auth/accounts', { name: 'Porte dérobée', username: 'porte', password: 'motdepasse-p', role: 'admin' });
  check('accès support : création de compte refusée (403)', r.status === 403 && /support/.test(r.body?.error), r.body);
  r = await call(sc, 'DELETE', `/auth/accounts/${O.username}`);
  check('accès support : suppression de compte refusée (403)', r.status === 403, r.body);
  r = await call(sc, 'POST', '/auth/policy', { require2faAdmins: false });
  check('accès support : réglage de sécurité refusé (403)', r.status === 403, r.body);
  r = await call(sc, 'POST', '/auth/password', { current: sp, password: 'autre-mdp-12' });
  check('accès support : changement de mot de passe refusé (409)', r.status === 409, r.body);
  r = await call(admin, 'GET', '/events?limit=40');
  check('journal : ouverture et connexion de l\'accès support', /Accès support ouvert/.test(r.text) && /Connexion à l’espace client : Support fournisseur/.test(r.text), r.text.slice(0, 300));
  r = await call(admin, 'DELETE', '/auth/support');
  supportOpen = r.status !== 200;
  check('accès support fermé par l\'administrateur', !supportOpen, r.body);
  r = await call(sc, 'GET', '/auth/me');
  check('sa session est fermée', r.body.user === null, r.body);
  r = await call(admin, 'DELETE', '/auth/support');
  check('aucun accès support à fermer (404)', r.status === 404, r.body);

  // ===================== Refus communs =====================
  r = await call(null, 'POST', '/auth/forgot', { login: G.username }, { origine: 'http://autre.test' });
  check('mot de passe oublié depuis une autre origine refusé (403)', r.status === 403, r.status);
  r = await call(admin, 'POST', '/auth/policy', { require2faAdmins: false }, { origine: 'http://autre.test' });
  check('réglage de sécurité depuis une autre origine refusé (403)', r.status === 403, r.status);
  r = await call(null, 'POST', '/auth/2fa/start', {});
  check('activation de la double authentification sans session refusée (401)', r.status === 401, r.status);
  r = await call(null, 'POST', '/auth/email', { email: 'x@banc.test' });
  check('adresse e-mail sans session refusée (401)', r.status === 401, r.status);
  r = await call(o, 'POST', '/auth/support', { days: 1 });
  check('opérateur : accès support refusé (403)', r.status === 403, r.status);
  r = await call(o, 'DELETE', `/auth/accounts/${G.username}/2fa`);
  check('opérateur : retrait de la double authentification d\'un autre refusé (403)', r.status === 403, r.status);
  r = await hx(relais(), 'GET', '/auth/accounts');
  check('poste extérieur sans session : comptes refusés (401)', r.status === 401, r.status);
} catch (e) {
  check('essai mené jusqu\'au bout', false, e.stack);
} finally {
  if (neuf) neuf.kill('SIGTERM');
  try {
    const a = admin || await login('admin');
    if (adminTotp) {
      // reconnexion impossible sans code : la session de l'essai sert à tout remettre
      await call(a, 'POST', '/auth/policy', { require2faAdmins: false });
    }
    if (adm2Made) await call(a, 'DELETE', '/auth/accounts/adm2.essai');
    if (tmpUser) await call(a, 'DELETE', `/auth/accounts/${tmpUser}`);
    if (supportOpen) await call(a, 'DELETE', '/auth/support');
    if (gestTotp) await call(a, 'DELETE', `/auth/accounts/${G.username}/2fa`);
    if (adminTotp) console.log('ATTENTION : double authentification laissée sur le compte administrateur du banc (relancer le banc)');
    await call(a, 'POST', `/auth/accounts/${O.username}/email`, { email: '' });
    await call(a, 'POST', `/auth/accounts/${O.username}/password`, { password: O.password });
    if (smtpSet) await call(a, 'POST', '/notifications/email', { host: '' });
    const accs = (await call(a, 'GET', '/auth/accounts')).body?.accounts || [];
    check('banc remis en l\'état : ni adresse, ni double authentification, ni compte d\'essai', accs.length === COMPTES.length && accs.every((x) => !x.email && !x.totp), accs.map((x) => [x.username, x.email, x.totp]));
  } catch (e) { check('remise en l\'état du banc', false, e.message); }
  for (const c of cookies) await call(c, 'POST', '/auth/logout', {}).catch(() => {});
  smtp.close();
  rmSync(NEUF, { recursive: true, force: true });
  fin();
}
