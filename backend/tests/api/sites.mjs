// Plusieurs sites (README § 19 ; reconstruit d'après l'essai du 9 déc. 2026). Console = banc principal (BANC_URL, HTTPS
// BANC_HTTPS) ; site = seconde passerelle lancée ici par banc.mjs (ports du banc + 1, soit 3002 et 3445 par défaut,
// BANC_SIMS=aucun : mêmes simulateurs) dans <banc>/site-<port>, arrêtée à la fin.
// Clé de rattachement (refus : HTTP, adresse http, opérateur, gestionnaire, autre autorité, port HTTP, clé illisible, usage
// unique, 5 clés fausses), jeton du site (empreinte seule côté console, jamais renvoyé, n'ouvre pas le back-office), état sans
// adresse IP, commande relayée par l'attente longue et permise par le site seulement, sites permis par compte, redémarrage du
// site, détachement, nouvelle clé, retrait par la console. HTTPS vérifié par l'autorité du banc (NODE_EXTRA_CA_CERTS,
// comme roles-https.mjs). Gardien d'une correction passée : site retiré → retiré des sites permis des comptes (dropSite).
// Remet le banc en l'état (finally) : site retiré, sites permis des comptes, lampe, seconde passerelle arrêtée. Reste
// seulement l'adresse de la console proposée dans les clés (config.console.url), comme après toute invitation.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login, sansSecret } from './outils.mjs';

const BANC = fileURLToPath(new URL('../../../.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs', import.meta.url));
const COMPTES = new Function(`return ${readFileSync(BANC, 'utf8').match(/export const COMPTES = (\[[\s\S]*?\n\]);/)[1]}`)();
const compte = (role) => COMPTES.find((c) => c.role === role);
const PORT = Number(new URL(B).port) || 80;
const HTTPS_PORT = Number(process.env.BANC_HTTPS) || 3444;
const CONSOLE = `https://127.0.0.1:${HTTPS_PORT}`;
const SITE_PORT = PORT + 1, SITE_HTTPS = HTTPS_PORT + 1;
const S = `http://127.0.0.1:${SITE_PORT}`;
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}\b/; // 127.0.0.1 compris : aucune adresse dans l'état d'un site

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
const SITE_DIR = join(DOSSIER, `site-${SITE_PORT}`);

// Seconde passerelle (le site) : ses propres ports, les simulateurs du banc principal, sans l'autorité de la console
const siteEnv = { ...process.env, BANC_PORT: String(SITE_PORT), BANC_HTTPS: String(SITE_HTTPS), BANC_SIMS: 'aucun' };
delete siteEnv.NODE_EXTRA_CA_CERTS;
delete siteEnv.BANC_URL;
const bancSite = (cmd) => {
  const r = spawnSync(process.execPath, [BANC, cmd, SITE_DIR], { encoding: 'utf8', timeout: 90000, env: siteEnv });
  if (r.status !== 0) console.log(`banc du site (${cmd}) :\n${r.stdout}${r.stderr}`);
  return r.status === 0;
};

async function appel(base, cookie, method, path, body, headers = {}, essai = 0) {
  try {
    const r = await fetch(base + path, { method, redirect: 'manual', headers: { Origin: base, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    return { status: r.status, body: data, text, location: r.headers.get('location'), setCookie: r.headers.get('set-cookie') || '' };
  } catch (e) {
    const error = e.cause?.code || e.message;
    // connexion gardée ouverte vers la passerelle du site d'avant son redémarrage : un seul nouvel essai
    if (!essai && /UND_ERR_SOCKET|ECONNRESET|EPIPE/.test(error)) return appel(base, cookie, method, path, body, headers, 1);
    return { status: 0, body: null, text: '', setCookie: '', error };
  }
}
const site = (cookie, method, path, body) => appel(S, cookie, method, `/api${path}`, body);
const lien = (path, body, headers = {}) => appel(CONSOLE, null, body === undefined ? 'GET' : 'POST', `/api/lien${path}`, body, headers);
async function connexionSite(role) {
  const a = compte(role);
  const r = await appel(S, null, 'POST', '/api/auth/login', { username: a.username, password: a.password });
  if (r.status !== 200) throw new Error(`connexion ${a.username} au site refusée (${r.status || r.error})`);
  return r.setCookie.split(';')[0];
}
async function jusqua(lire, ok, ms = 20000) {
  const t = Date.now();
  let r = await lire();
  while (!ok(r) && Date.now() - t < ms) { await attendre(500); r = await lire(); }
  return r;
}
const cleModifiee = (contenu, champs) => `YAX1-${Buffer.from(JSON.stringify({ ...contenu, ...champs })).toString('base64url')}`;
const configSite = () => JSON.parse(readFileSync(join(SITE_DIR, 'config.json'), 'utf8'));

// État de départ, remis à la fin
const A = await login('admin');
const [ua, ug, uo] = ['admin', 'manager', 'operator'].map((x) => compte(x).username);
const consoleNom = (await call(null, 'GET', '/config')).body.siteName;
const sitesAvant = Object.fromEntries((await call(A, 'GET', '/auth/accounts')).body.accounts.map((a) => [a.username, a.sites]));
const lampeAvant = (await call(A, 'GET', '/devices/lampe-hall')).body.status.output === true;
let siteId = null;

try {
  if (existsSync(SITE_DIR)) { // reste d'un essai interrompu : processus vérifiés arrêtés, dossier refait à neuf
    if (!bancSite('arreter')) throw new Error(`banc du site encore en marche : ${SITE_DIR}`);
    rmSync(SITE_DIR, { recursive: true, force: true });
  }
  if (!bancSite('demarrer')) throw new Error('seconde passerelle (site) non démarrée');
  let cS = await connexionSite('admin');
  const siteNom = (await site(null, 'GET', '/config')).body.siteName;
  const G = await login('manager');
  const O = await login('operator');

  // ---------- 1. Avant le rattachement : refus ----------
  let r = await call(A, 'GET', '/sites');
  check('console : aucun site au départ, ligne « ce site »', r.status === 200 && r.body.mode === 'none' && r.body.sites.length === 0 && r.body.local?.report?.devices?.length === 2, r.body?.mode);
  check('console : ligne « ce site » sans adresse IP ni secret', !IP.test(JSON.stringify(r.body.local)) && sansSecret(r), JSON.stringify(r.body.local).match(IP)?.[0]);
  r = await appel(B, null, 'POST', '/api/lien/rattacher', {});
  check('liaison entre passerelles refusée en HTTP (403)', r.status === 403, r.status);
  r = await call(A, 'POST', '/sites/invite', { name: 'Lycée de test', url: `http://127.0.0.1:${PORT}` });
  check('invitation : adresse http refusée (400)', r.status === 400 && /https/.test(r.body?.error), r.body);
  r = await call(O, 'POST', '/sites/invite', { name: 'X', url: CONSOLE });
  check('invitation : opérateur refusé (403)', r.status === 403, r.status);
  r = await call(G, 'POST', '/sites/invite', { name: 'X', url: CONSOLE });
  check('invitation : gestionnaire refusé (403)', r.status === 403, r.status);
  r = await call(A, 'POST', '/sites/invite', { name: 'Lycée de test', url: CONSOLE });
  check('invitation créée (201) : clé YAX1-, site invité', r.status === 201 && /^YAX1-/.test(r.body?.key) && r.body.site?.state === 'invited', r.body?.site || r.body);
  const cle = r.body?.key || '';
  siteId = r.body?.site?.id;
  check('invitation : ni empreinte du code ni jeton dans la vue du site', sansSecret({ text: JSON.stringify(r.body?.site) }) && !/tokenHash|"hash"/.test(r.text));
  const contenu = JSON.parse(Buffer.from(cle.slice(5), 'base64url').toString() || '{}');
  const der = Buffer.from(await (await fetch(`${B}/certificat/yaxaanaal-autorite.crt`)).arrayBuffer());
  check("clé : adresse, code de 22 caractères, nom de la console", contenu.u === CONSOLE && contenu.c?.length === 22 && contenu.n === consoleNom, { u: contenu.u, n: contenu.n });
  check("clé : empreinte SHA-256 de l'autorité de la console", contenu.f === crypto.createHash('sha256').update(der).digest('base64url'), contenu.f);
  r = await call(A, 'POST', '/sites/invite', { name: 'lycée DE test', url: CONSOLE });
  check('invitation : nom déjà pris (409)', r.status === 409, r.status);
  r = await site(cS, 'POST', '/sites/link', { key: cleModifiee(contenu, { f: 'A'.repeat(43) }) });
  check("rattachement : autre autorité refusée (502), rien d'envoyé", r.status === 502 && /ne correspond pas/.test(r.body?.error), r.body);
  r = await call(A, 'GET', `/sites/${siteId}`);
  check('… et la clé reste valable (site toujours invité)', r.body?.state === 'invited', r.body?.state);
  r = await site(cS, 'POST', '/sites/link', { key: cleModifiee(contenu, { u: `https://127.0.0.1:${PORT}` }) });
  check('rattachement : port HTTP signalé (502)', r.status === 502 && /HTTPS/.test(r.body?.error), r.body);
  r = await site(cS, 'POST', '/sites/link', { key: 'YAX1-nimportequoi' });
  check('rattachement : clé illisible (400)', r.status === 400, r.status);
  r = await site(await connexionSite('manager'), 'POST', '/sites/link', { key: cle });
  check('rattachement : gestionnaire du site refusé (403)', r.status === 403, r.status);

  // ---------- 2. Rattachement ----------
  r = await site(cS, 'POST', '/sites/link', { key: cle });
  check('site rattaché : console nommée, autorité épinglée, commandes refusées', r.status === 200 && r.body.linked && r.body.console?.name === consoleNom && r.body.console.pinned === true && r.body.siteLabel === 'Lycée de test' && r.body.commands === false, r.body);
  check('site : ni jeton ni autorité dans la réponse', sansSecret(r) && !/BEGIN CERT/.test(r.text));
  const cfg1 = configSite();
  const jeton = cfg1.central?.token || '';
  check('site : jeton et autorité épinglée gardés dans config.json', jeton.length === 43 && /BEGIN CERTIFICATE/.test(cfg1.central.ca) && cfg1.central.commands === false);
  const fichierSites = readFileSync(join(DOSSIER, 'data', 'sites.json'), 'utf8');
  const enregistre = JSON.parse(fichierSites).sites?.find((s) => s.id === siteId);
  check("console : seule l'empreinte du jeton est gardée (data/sites.json)", jeton && enregistre?.tokenHash?.length === 64 && !fichierSites.includes(jeton) && !enregistre.invite);
  r = await site(cS, 'POST', '/sites/link', { key: cle });
  check('second rattachement refusé (409)', r.status === 409, r.status);
  r = await jusqua(() => call(A, 'GET', '/sites'), (x) => x.body?.sites?.[0]?.state === 'ok' && x.body.sites[0].report);
  const s0 = r.body?.sites?.find((s) => s.id === siteId);
  check('console : site joignable avec son état', r.body?.mode === 'console' && s0?.state === 'ok' && s0.report?.devices?.length === 2 && s0.report.name === siteNom, s0 && { state: s0.state, name: s0.report?.name });
  check('console : ni jeton, ni empreinte, ni code dans la page Sites', sansSecret(r) && !r.text.includes(jeton), r.text.slice(0, 200));
  check('console : un seul site interne, aucun détail par site', Array.isArray(s0.report.parts) && s0.report.parts.length === 0, s0.report.parts);
  // Détail par site interne : le site rattaché en suit un second, la fiche en montre deux
  r = await site(cS, 'POST', '/local-sites', { name: 'Annexe 10.1.2.3', hours: 'same' });
  const annexe = r.body?.added;
  check('site : second site interne créé', r.status < 300 && annexe, r.body);
  r = await jusqua(async () => { await call(A, 'GET', `/sites/${siteId}`); return call(A, 'GET', `/sites/${siteId}`); }, (x) => x.body?.site?.report?.parts?.length === 2 || x.body?.report?.parts?.length === 2);
  const parts = (r.body?.site?.report || r.body?.report)?.parts || [];
  check('console : détail des deux sites internes (équipements, énergie, alertes)', parts.length === 2 && parts.every((x) => typeof x.devices === 'number' && typeof x.todayWh === 'number' && typeof x.alerts === 'number') &&
    parts.reduce((a, x) => a + x.devices, 0) === 2, parts);
  check('console : nom du site interne sans adresse IP', !JSON.stringify(parts).match(/\d+\.\d+\.\d+\.\d+/), parts.map((x) => x.name));
  if (annexe) await site(cS, 'DELETE', `/local-sites/${annexe}`);
  r = await lien('/rattacher', { code: contenu.c });
  check('clé à usage unique (401 au second usage)', r.status === 401, r.status);
  r = await lien('/etat', { v: 1 }, { Authorization: `Bearer ${'B'.repeat(43)}` });
  check('jeton inconnu refusé (401)', r.status === 401, r.status);
  r = await appel(CONSOLE, null, 'GET', '/api/devices', undefined, { Authorization: `Bearer ${jeton}`, 'X-Forwarded-For': '8.8.8.8' });
  check("jeton du site : back-office fermé depuis l'extérieur (401)", r.status === 401, r.status);
  r = await appel(CONSOLE, null, 'GET', '/api/sites', undefined, { Authorization: `Bearer ${jeton}` });
  check('jeton du site : page Sites fermée (401)', r.status === 401, r.status);

  // ---------- 3. Commandes de la console ----------
  r = await call(A, 'POST', `/sites/${siteId}/switch`, { deviceId: 'lampe-hall', on: true });
  check('commande refusée tant que le site ne la permet pas (409)', r.status === 409 && /n'accepte pas/.test(r.body?.error), r.body);
  r = await site(cS, 'POST', '/sites/link/options', { commands: true, siteUrl: `https://127.0.0.1:${SITE_HTTPS}/admin/` });
  check('site : commandes permises, adresse du back-office donnée', r.status === 200 && r.body.commands === true && r.body.siteUrl === `https://127.0.0.1:${SITE_HTTPS}`, r.body);
  r = await jusqua(() => call(A, 'GET', `/sites/${siteId}`), (x) => x.body?.commands === true);
  check('console : permission et adresse reçues', r.body?.commands === true && r.body.siteUrl === `https://127.0.0.1:${SITE_HTTPS}`, r.body && { commands: r.body.commands, siteUrl: r.body.siteUrl });
  const t0 = Date.now();
  r = await call(A, 'POST', `/sites/${siteId}/switch`, { deviceId: 'lampe-hall', on: false });
  const r1 = await call(A, 'POST', `/sites/${siteId}/switch`, { deviceId: 'lampe-hall', on: true });
  const ms = Date.now() - t0;
  check(`commandes exécutées par le site (${ms} ms pour deux)`, r.status === 200 && r.body.device?.on === false && r1.status === 200 && r1.body.device?.on === true, [r.body, r1.body]);
  check('commandes quasi immédiates (attente longue)', ms < 8000, ms);
  r = await site(cS, 'GET', '/devices/lampe-hall');
  check('site : relais dans l\'état demandé', r.body?.status?.output === true, r.body?.status);
  r = await site(cS, 'GET', '/events?limit=30');
  const e1 = r.body?.find?.((e) => e.deviceId === 'lampe-hall' && e.kind === 'on');
  check('journal du site : « console centrale », auteur et nom de la console', e1 && /console centrale/.test(e1.detail) && e1.by?.includes(compte('admin').name) && e1.by.includes(consoleNom), e1);
  r = await call(A, 'POST', `/sites/${siteId}/switch`, { deviceId: 'inconnu', on: true });
  check('commande : équipement inconnu (404)', r.status === 404, r.status);
  r = await call(A, 'POST', `/sites/${siteId}/switch`, { deviceId: 'lampe-hall' });
  check('commande : état voulu manquant (400)', r.status === 400, r.status);

  // ---------- 4. Sites permis par compte ----------
  r = await call(A, 'POST', `/auth/accounts/${uo}/sites`, { sites: [siteId] });
  check("opérateur limité au site distant", r.status === 200 && JSON.stringify(r.body.sites) === JSON.stringify([siteId]), r.body);
  r = await call(A, 'POST', `/auth/accounts/${ug}/sites`, { sites: ['local'] });
  check('gestionnaire limité à la console elle-même', r.status === 200, r.body);
  r = await call(A, 'POST', `/auth/accounts/${ua}/sites`, { sites: ['local'] });
  check('administrateur : toujours tous les sites (409)', r.status === 409, r.status);
  r = await call(A, 'POST', `/auth/accounts/${ug}/sites`, { sites: ['s00000000'] });
  check('site inconnu refusé (400)', r.status === 400, r.status);
  r = await call(A, 'POST', `/auth/accounts/${ug}/sites`, { sites: [] });
  check('liste vide refusée (400)', r.status === 400, r.status);
  const O2 = await login('operator');
  r = await call(O2, 'GET', '/devices');
  check('opérateur du site distant : la console lui est fermée (403)', r.status === 403, r.status);
  r = await call(O2, 'GET', '/sites');
  check('opérateur du site distant : son site seulement, sans ligne locale', r.status === 200 && r.body.local === null && r.body.sites.length === 1 && r.body.restricted === true, r.body?.sites?.length);
  r = await call(O2, 'POST', `/sites/${siteId}/switch`, { deviceId: 'lampe-hall', on: false });
  check('opérateur du site distant : commande permise', r.status === 200 && r.body.device?.on === false, r.body);
  r = await call(O2, 'POST', `/sites/${siteId}`, { name: 'Autre' });
  check('opérateur : renommer un site refusé (403)', r.status === 403, r.status);
  r = await appel(B, O2, 'GET', '/');
  check('opérateur du site distant : supervision de la console → page Sites', r.status === 302 && r.location === '/admin/#sites', r.location);
  const G2 = await login('manager');
  r = await call(G2, 'GET', '/sites');
  check('gestionnaire de la console seule : aucun site distant', r.body?.sites?.length === 0 && r.body.local, r.body?.sites?.length);
  r = await call(G2, 'GET', `/sites/${siteId}`);
  check('gestionnaire de la console seule : site distant refusé (403)', r.status === 403, r.status);
  r = await call(G2, 'POST', `/sites/${siteId}/switch`, { deviceId: 'lampe-hall', on: true });
  check('gestionnaire de la console seule : commande distante refusée (403)', r.status === 403, r.status);
  r = await call(A, 'GET', '/auth/accounts');
  check('comptes : liste des sites pour le formulaire', r.body?.sites?.length === 1 && r.body.accounts.find((a) => a.username === uo)?.sites?.[0] === siteId, r.body?.sites);
  r = await site(cS, 'POST', '/sites/invite', { name: 'Y', url: `https://127.0.0.1:${SITE_HTTPS}` });
  check('site rattaché : ne peut pas recevoir de sites (409)', r.status === 409, r.status);
  r = await call(A, 'POST', '/sites/link', { key: cle });
  check("console : ne se rattache pas à une autre (409)", r.status === 409, r.status);

  // ---------- 5. Redémarrage du site ----------
  const ok1 = bancSite('arreter') && bancSite('demarrer');
  const tRelance = Date.now();
  check('site redémarré', ok1);
  cS = await connexionSite('admin');
  r = await jusqua(() => call(A, 'GET', `/sites/${siteId}`), (x) => x.body?.state === 'ok' && x.body.lastSeen >= tRelance, 30000);
  check('après redémarrage : le site renvoie son état', r.body?.state === 'ok' && r.body.lastSeen >= tRelance, r.body && { state: r.body.state, lastSeen: r.body.lastSeen });
  const etat = JSON.stringify({ ...r.body?.report, siteUrl: null });
  check("état reçu sans adresse IP (hors adresse du back-office donnée par le site)", !IP.test(etat), etat.match(IP)?.[0]);
  r = await call(A, 'POST', `/sites/${siteId}/switch`, { deviceId: 'lampe-hall', on: true });
  check("après redémarrage : commande par l'attente longue", r.status === 200 && r.body.device?.on === true, r.body);
  r = await site(cS, 'GET', '/sites');
  check('après redémarrage : rattachement et permission gardés', r.body?.link?.linked === true && r.body.link.commands === true, r.body?.link);

  // ---------- 6. Détachement par le site, nouvelle clé ----------
  r = await site(cS, 'DELETE', '/sites/link');
  check('site détaché', r.status === 200 && r.body.linked === false, r.body);
  r = await call(A, 'GET', `/sites/${siteId}`);
  check('console : site « détaché »', r.body?.state === 'detached', r.body?.state);
  r = await site(cS, 'GET', '/sites');
  check('site : plus de rattachement ni de jeton', r.body?.mode === 'none' && !configSite().central, r.body?.mode);
  r = await call(A, 'POST', `/sites/${siteId}/key`, { url: CONSOLE });
  check('nouvelle clé pour le même site', r.status === 200 && /^YAX1-/.test(r.body?.key) && r.body.site?.id === siteId, r.body?.site);
  r = await site(cS, 'POST', '/sites/link', { key: r.body?.key });
  check('rattaché de nouveau, commandes refusées par défaut', r.status === 200 && r.body.linked && r.body.commands === false, r.body);
  const jeton2 = configSite().central?.token || '';
  r = await jusqua(() => call(A, 'GET', `/sites/${siteId}`), (x) => x.body?.state === 'ok');
  check('console : même site, de nouveau joignable', r.body?.state === 'ok' && r.body.id === siteId, r.body?.state);
  r = await lien('/etat', { v: 1 }, { Authorization: `Bearer ${jeton}` });
  check('ancien jeton du site refusé (401)', r.status === 401, r.status);

  // ---------- 7. Retrait par la console ----------
  r = await call(A, 'DELETE', `/sites/${siteId}`);
  check('console : site retiré', r.status === 200, r.body);
  if (r.status === 200) siteId = null;
  r = await jusqua(() => site(cS, 'GET', '/sites'), (x) => x.body?.link?.revoked === true, 15000);
  check('site : « retiré par la console », plus aucun envoi', r.body?.link?.revoked === true, r.body?.link);
  r = await site(cS, 'GET', '/alerts');
  check('site : alerte « Rattachement retiré »', Array.isArray(r.body) && r.body.some((a) => /Rattachement retiré/.test(a.title)), r.body);
  r = await lien('/etat', { v: 1 }, { Authorization: `Bearer ${jeton2}` });
  check('site retiré : son jeton ne vaut plus rien (401)', r.status === 401, r.status);
  r = await site(cS, 'DELETE', '/sites/link');
  check('site : détachement possible malgré le retrait', r.status === 200 && r.body.linked === false, r.body);
  r = await call(A, 'GET', '/sites');
  check('console : plus aucun site, mode « none »', r.body?.mode === 'none' && r.body.sites.length === 0, r.body?.mode);
  r = await call(A, 'GET', '/auth/accounts');
  const op = r.body?.accounts?.find((a) => a.username === uo);
  check('site retiré : enlevé aussi des sites permis des comptes', Array.isArray(op?.sites) && op.sites.length === 0, op?.sites);
  r = await call(await login('operator'), 'GET', '/devices');
  check('opérateur sans aucun site : rien de la console (403)', r.status === 403, r.status);

  // ---------- 8. Clés fausses : 5 essais puis blocage du poste (5 min) ----------
  // postes relayés tirés au hasard (plage 198.18/15 réservée aux essais) : un second passage sur le même banc n'en hérite pas
  const poste = () => `198.${18 + crypto.randomInt(2)}.${crypto.randomInt(256)}.${1 + crypto.randomInt(254)}`;
  const [p1, p2] = [poste(), poste()];
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await lien('/rattacher', { code: 'x'.repeat(22) }, { 'X-Forwarded-For': p1 })).status);
  check('5 clés fausses depuis un poste, puis blocage (423)', codes.slice(0, 5).every((c) => c === 401) && codes[5] === 423, codes.join(','));
  r = await lien('/rattacher', { code: 'x'.repeat(22) }, { 'X-Forwarded-For': p2 });
  check("… les autres postes ne sont pas bloqués", r.status === 401, r.status);
} catch (e) {
  check('essai mené jusqu\'au bout', false, e.stack || e.message);
} finally {
  // ---------- Banc remis en l'état ----------
  try {
    if (siteId) await call(A, 'DELETE', `/sites/${siteId}`);
    for (const u of [ug, uo]) await call(A, 'POST', `/auth/accounts/${u}/sites`, { sites: sitesAvant[u] ?? null });
    await call(A, 'POST', '/devices/lampe-hall/switch', { on: lampeAvant });
    if (existsSync(SITE_DIR)) check('seconde passerelle (site) arrêtée', bancSite('arreter'));
    const s = await call(A, 'GET', '/sites'), c = await call(A, 'GET', '/auth/accounts');
    const sitesApres = Object.fromEntries((c.body.accounts || []).map((a) => [a.username, a.sites]));
    check("banc remis en l'état (aucun site, sites permis des comptes)", s.body.mode === 'none' && s.body.sites.length === 0 &&
      Object.keys(sitesAvant).every((u) => JSON.stringify(sitesAvant[u]) === JSON.stringify(sitesApres[u])), { mode: s.body.mode, sitesApres });
    await call(A, 'POST', '/auth/logout', {});
  } catch (e) { check("banc remis en l'état", false, e.message); }
}

fin();
if (process.exitCode === 0) rmSync(SITE_DIR, { recursive: true, force: true }); // gardé en cas d'échec (journaux du site)
