// Serveur en ligne (lot 5, config.hosted) : passerelle lancée ici sur les ports du banc + 5, sans compte, comme sur un
// serveur loué. Vérifie : pages marquées, routes du boîtier refusées (vidéo, alarme, accès, recherche, module du réseau
// local) mais lectures permises, premier compte depuis le serveur seul (un voisin du réseau privé de l'hébergeur n'est
// pas « local » : code de mise en service refusé, supervision fermée, redirection HTTPS), adresse publique dans le
// certificat, adresse de raccordement marquée « réseau local » ou non, deux modules simulés raccordés par Internet
// (commande), puis tous coupés : « coupure de courant ou d'Internet sur le site ». Le banc principal sert de témoin
// (mode normal inchangé). Tout est arrêté et effacé à la fin.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import tls from 'node:tls';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login, sansIp, sansSecret } from './outils.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PORT = Number(new URL(B).port) || 80;
const HTTPS_PORT = Number(process.env.BANC_HTTPS) || 3444;
const P5 = PORT + 5, H5 = HTTPS_PORT + 5;
const L = `http://127.0.0.1:${P5}`;
const PUBLIQUE = '203.0.113.7'; // plage réservée à la documentation
const DIR = mkdtempSync(join(os.tmpdir(), 'yax-enligne-'));
const LAN = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))?.address || null;
const procs = [];

// Requête brute → { status, body, text, cookie, location, headers }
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
        ok({ status: res.statusCode, body: parsed, text, cookie: (res.headers['set-cookie'] || [])[0]?.split(';')[0] || null, location: res.headers.location || null });
      });
    });
    r.on('error', ko);
    r.setTimeout(20000, () => r.destroy(new Error('délai dépassé')));
    if (data) r.write(data);
    r.end();
  });
}
const api = (cookie, method, path, body, headers = {}) => req(`${L}/api${path}`, method, body, { ...(cookie && { Cookie: cookie }), ...headers });
const stop = (p) => new Promise((r) => { if (!p || p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill('SIGTERM'); });
async function until(fn, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await attendre(250); } return Boolean(await fn()); }
function lancer(file, args, env) {
  const p = spawn(process.execPath, [file, ...args], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = ''; p.stdout.on('data', (c) => { p.log += c; }); p.stderr.on('data', (c) => { p.log += c; });
  procs.push(p);
  return p;
}

let gw = null;
try {
  // ---------- Démarrage, comme après deploiement/installer-serveur.sh (ports du banc à la place de 80 et 443) ----------
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config.exemple.json'), 'utf8'));
  Object.assign(cfg, { siteName: 'Serveur en ligne', port: P5, dataDir: 'data', pollIntervalSeconds: 2, hosted: true,
    https: { enabled: true, port: H5, addresses: [PUBLIQUE] }, video: { apiPort: 1993, webrtcPort: 8564 } });
  writeFileSync(join(DIR, 'config.json'), JSON.stringify(cfg, null, 2));
  const demarrer = () => lancer('server.js', [], { YAX_CONFIG: join(DIR, 'config.json'), PORT: String(P5), HTTPS_PORT: String(H5), YAX_SERVICE_COMPTEUR_API: `http://127.0.0.1:${P5 + 4}` });
  gw = demarrer();
  const up = await until(async () => { try { return (await req(`${L}/api/auth/me`)).status === 200; } catch { return false; } }, 15000);
  check('passerelle en mode serveur en ligne démarrée', up, gw.log.slice(-400));
  if (!up) throw new Error('passerelle non démarrée');
  const CA = readFileSync(join(DIR, 'data', 'tls', 'ca.crt'));
  const caDer = Buffer.from(CA.toString().replace(/-----[^-]+-----|\s/g, ''), 'base64');
  writeFileSync(join(DIR, 'ca.der'), caDer);

  // ---------- Pages et configuration ----------
  let r = await req(`${L}/connexion`);
  check('page de connexion marquée data-hosted', r.status === 200 && /<html data-hosted="1" /.test(r.text), r.text.slice(0, 200));
  r = await req(`${L}/api/config`);
  check('/api/config : hosted vrai', r.body?.hosted === true, r.body);
  r = await req(`${B}/api/config`);
  check('banc témoin : hosted faux', r.body?.hosted === false, r.body?.hosted);
  r = await req(`${B}/connexion`);
  check('banc témoin : page non marquée', r.status === 200 && !/data-hosted/.test(r.text));

  // ---------- Premier compte : jamais depuis le réseau privé de l'hébergeur ----------
  r = await req(`${L}/api/auth/me`);
  check('serveur lui-même : premier compte permis sans code (tunnel SSH)', r.body?.firstRun === 'local', r.body);
  if (!LAN) console.log('IGNORÉ  voisin du réseau privé : ce PC n\'a pas d\'adresse sur un réseau privé');
  else {
    const V = `http://${LAN}:${P5}`;
    const code = JSON.parse(readFileSync(join(DIR, 'data', 'mise-en-service.json'), 'utf8')).code.match(/.{4}/g).join('-');
    r = await req(`${V}/api/auth/me`);
    check('voisin du réseau privé : redirigé vers HTTPS', r.status === 302 && r.location === `https://${LAN}:${H5}/api/auth/me`, r);
    r = await req(`https://${LAN}:${H5}/api/auth/me`, 'GET', undefined, {}, CA);
    check('voisin du réseau privé : pas de premier compte (firstRun nul)', r.status === 200 && !r.body?.firstRun, r.body);
    r = await req(`https://${LAN}:${H5}/api/auth/setup`, 'POST', { name: 'Voisin', username: 'voisin', password: 'motdepasse-7', code }, {}, CA);
    check('voisin du réseau privé : premier compte refusé même avec le bon code', r.status === 403 && !r.cookie, r);
    r = await req(`https://${LAN}:${H5}/`, 'GET', undefined, {}, CA);
    check('voisin du réseau privé : supervision fermée sans session', r.status === 302 && /^\/connexion/.test(r.location || ''), r);
  }
  r = await api(null, 'POST', '/auth/setup', { name: 'Administrateur essai', username: 'admin.essai', password: 'motdepasse-essai-5' });
  check('serveur lui-même : premier compte créé', r.status === 200 || r.status === 201, r);
  let A = r.cookie;
  if (!A) { r = await api(null, 'POST', '/auth/login', { username: 'admin.essai', password: 'motdepasse-essai-5' }); A = r.cookie; }
  check('session administrateur ouverte', Boolean(A), r);
  r = await req(`${L}/admin/`, 'GET', undefined, { Cookie: A });
  check('back-office marqué data-hosted', r.status === 200 && /<html data-hosted="1" /.test(r.text));

  // ---------- Adresse Internet du poste qui change (4G, relais privé du navigateur) ----------
  const S = `https://127.0.0.1:${H5}/api`, D1 = { 'X-Forwarded-For': '198.51.100.10' }, D2 = { 'X-Forwarded-For': '198.51.100.20' };
  r = await req(`${S}/auth/login`, 'POST', { username: 'admin.essai', password: 'motdepasse-essai-5' }, D1, CA);
  const N = r.cookie;
  check('connexion en HTTPS depuis Internet', r.status === 200 && /^__Host-/.test(N || ''), r);
  r = await req(`${S}/devices`, 'GET', undefined, { ...D2, Cookie: N }, CA);
  check('même session depuis une autre adresse : toujours ouverte (200)', r.status === 200, r.status);
  for (const h of [D1, D2, D1, D2]) await req(`${S}/devices`, 'GET', undefined, { ...h, Cookie: N }, CA);
  r = await req(`${S}/events`, 'GET', undefined, { ...D1, Cookie: N }, CA);
  const suite = (Array.isArray(r.body) ? r.body : r.body?.events || []).filter((e) => /autre adresse/.test(e.text || ''));
  check('changement d\'adresse inscrit une seule fois au journal', suite.length === 1 && /198\.51\.100\.20/.test(suite[0].detail || ''), r.status === 200 ? suite : r);
  r = await req(`${S}/devices`, 'GET', undefined, { ...D2, Cookie: A.replace('yax_session=', '__Host-yax_session=') }, CA);
  check('session ouverte en HTTP par le tunnel, présentée d\'Internet : refusée (401)', r.status === 401, r.status);
  r = await req(`${S}/auth/logout`, 'POST', {}, { ...D2, Cookie: N }, CA);
  r = await req(`${S}/devices`, 'GET', undefined, { ...D1, Cookie: N }, CA);
  check('déconnexion depuis la nouvelle adresse : session fermée partout (401)', r.status === 401, r.status);

  // ---------- Routes du boîtier refusées, lectures permises ----------
  const refus = [
    ['POST', '/devices', { host: '127.0.0.1:8081', name: 'Lampe' }, /par Internet/],
    ['POST', '/devices/discover', {}, /recherche sur le réseau/],
    ['POST', '/cameras/discover', {}, /vidéosurveillance/i],
    ['POST', '/cameras', { host: '127.0.0.1:8090', username: 'admin', password: 'x' }, /vidéosurveillance/i],
    ['POST', '/alarms', { host: '127.0.0.1:8095' }, /alarme/i],
    ['POST', '/alarms/discover', {}, /alarme/i],
    ['POST', '/access/terminals', { host: '127.0.0.1:8096' }, /contrôle d'accès/i],
    ['POST', '/access/terminals/discover', {}, /contrôle d'accès/i],
  ];
  for (const [m, p, b, msg] of refus) {
    r = await api(A, m, p, b);
    check(`${m} ${p} : refusé (409) avec un message clair`, r.status === 409 && msg.test(r.body?.error || ''), r.body);
  }
  // Caméras : permises par un boîtier de site
  r = await api(A, 'POST', '/boxes', { name: 'Site distant' });
  check('boîtier de site : permis sur un serveur en ligne (201)', r.status === 201 && /^YAXB1-/.test(r.body?.code || ''), r.body);
  if (r.body?.box) await api(A, 'DELETE', `/boxes/${r.body.box.id}`);
  r = await api(null, 'POST', '/cameras', {});
  check('sans session : 401 avant le refus du mode', r.status === 401, r.status);
  for (const p of ['/cameras', '/alarms', '/access']) {
    r = await api(A, 'GET', p);
    check(`GET ${p} : lecture permise (200)`, r.status === 200, r.status);
  }

  // ---------- Certificat : adresse publique ----------
  const san = await new Promise((ok) => { const s = tls.connect({ host: '127.0.0.1', port: H5, ca: CA }, () => { ok(s.getPeerCertificate().subjectaltname || ''); s.end(); }); s.on('error', (e) => ok(e.message)); });
  check('certificat servi : adresse publique incluse', san.includes(`IP Address:${PUBLIQUE}`), san);
  r = await api(A, 'GET', '/https');
  check('Paramètres HTTPS : adresse publique proposée', (r.body?.addresses || []).includes(`https://${PUBLIQUE}:${H5}`), r.body?.addresses);

  // ---------- Adresse de raccordement : réseau local ou non ----------
  r = await api(A, 'POST', '/devices', { internet: true, name: 'Essai local', type: 'light' });
  check('back-office ouvert par 127.0.0.1 : adresse marquée « réseau local »', r.status === 201 && r.body.linkLocal === true, r.body);
  const idLocal = r.body?.id;
  if (idLocal) await api(A, 'DELETE', `/devices/${idLocal}`);
  const pub = { Host: `${PUBLIQUE}:${P5}`, Origin: `http://${PUBLIQUE}:${P5}` };
  const mods = [];
  for (const [name, port] of [['Lampe salon', 8296], ['Prise cuisine', 8297]]) {
    r = await api(A, 'POST', '/devices', { internet: true, name, type: 'light' }, pub);
    check(`${name} : adresse publique, non marquée « réseau local »`, r.status === 201 && r.body.linkLocal === false && r.body.linkUrl.startsWith(`wss://${PUBLIQUE}:${H5}/m/`), r.body);
    check(`${name} : réponse sans autre secret que le code rendu une fois`, sansSecret({ text: JSON.stringify({ ...r.body, linkUrl: '', linkCode: '' }) }));
    const token = (r.body?.linkUrl || '').split('/m/')[1];
    mods.push({ id: r.body?.id, name, port, p: lancer(join('tools', 'mock-shelly.js'), [String(port), '', 'lampe'],
      { MOCK_HOST: '127.0.0.1', MOCK_BLU: '0', MOCK_LIEN: `wss://127.0.0.1:${H5}/m/${token}`, MOCK_LIEN_CA: join(DIR, 'ca.der') }) });
  }
  const dev = async (id) => (await api(A, 'GET', `/devices/${id}`)).body;
  const online = await until(async () => (await Promise.all(mods.map((m) => dev(m.id)))).every((d) => d?.online), 20000);
  check('deux modules raccordés par Internet en ligne', online, mods.map((m) => m.p.log.slice(-200)));
  r = await api(A, 'POST', `/devices/${mods[0].id}/switch`, { on: false });
  const off = await until(async () => (await req(`http://127.0.0.1:${mods[0].port}/rpc/Shelly.GetStatus`)).body?.['switch:0']?.output === false, 8000);
  check('commande par la liaison : relais éteint', r.status === 200 && off, r.body);
  await api(A, 'POST', `/devices/${mods[0].id}/switch`, { on: true });

  // ---------- Tous les modules coupés : courant ou Internet du site ----------
  for (const m of mods) await stop(m.p);
  const dark = await until(async () => (await req(`${L}/api/power`)).body?.state === 'dark', 30000);
  r = await req(`${L}/api/power`);
  check('tous coupés : état « tous injoignables »', dark, r.body?.state);
  check('cause : coupure de courant ou d\'Internet sur le site', r.body?.darkWhy === "coupure de courant ou d'Internet sur le site", r.body?.darkWhy);
  r = await api(A, 'GET', '/alerts');
  const al = (Array.isArray(r.body) ? r.body : []).find((a) => a.deviceId === 'courant');
  check('alerte : même cause, sans « Wi-Fi »', al && /courant ou d'Internet sur le site/.test(al.text) && !/Wi-Fi/.test(al.text), al);
  check('alerte sans adresse IP', sansIp({ text: JSON.stringify(al || {}) }));

  // ---------- Compteur principal lu par le service en ligne de son fabricant : ni boîtier ni passerelle sur le site ----------
  const service = lancer('tools/mock-service-compteur.js', [String(P5 + 4)], {}), sim = (q) => req(`http://127.0.0.1:${P5 + 4}/sim/${q}`);
  await until(async () => { try { return (await sim('etat')).status === 200; } catch { return false; } }, 5000);
  r = await api(A, 'POST', '/meters', { name: 'Module', phases: 1, host: '192.168.1.40' });
  check('compteur par une adresse du réseau local : toujours refusé en ligne (409)', r.status === 409, r.body);
  r = await api(A, 'POST', '/meters', { name: 'Compteur maison', phases: 1, protocol: 'service-en-ligne', centre: 'us-ouest', accessId: 'accessidsimule01', password: 'accesssecretsimule0123456789abcd', deviceId: 'bfsimulateur0000000009' });
  check('compteur par le service en ligne : ajouté sans boîtier (201)', r.status === 201 && r.body.online && r.body.powerKw === 1.2 && r.body.via === null, r.body);
  const avant = r.body?.today?.kwh;
  await stop(gw); await sim('kw?v=3'); gw = demarrer(); // une mesure envoyée pendant l'arrêt
  await until(async () => { try { return (await req(`${L}/api/auth/me`)).status === 200; } catch { return false; } }, 15000);
  r = await req(`${L}/api/auth/login`, 'POST', { username: 'admin.essai', password: 'motdepasse-essai-5' });
  const C = r.cookie; let m = null;
  await until(async () => { m = (await api(C, 'GET', '/meters')).body?.[0]; return m?.online; }, 15000);
  check('plateforme relancée : mesure envoyée pendant l\'arrêt retrouvée', m?.powerKw === 3, m);
  check('plateforme relancée : énergie du jour gardée, ni perdue ni comptée deux fois', avant > 0 && Math.abs(m.today.kwh - avant) < 0.7, [avant, m?.today]);
  r = await api(C, 'GET', `/meters/${m.id}/curve?hours=24`);
  check('plateforme relancée : aucun trou dans la courbe', r.body.points.filter((x) => x.avgKw == null).length <= 4, r.body.points.filter((x) => x.avgKw == null).length);
  check('service seulement lu', (await sim('etat')).body.ecritures === 0);
  await stop(service);
} finally {
  for (const p of procs) await stop(p);
  rmSync(DIR, { recursive: true, force: true });
}
fin();
