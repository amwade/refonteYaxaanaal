// Sauvegarde chiffrée et restauration (README § 18 ; reconstruit d'après les essais du 8 déc. 2026, api-backup et https-refus).
// - Banc principal (BANC_URL) : droits seulement (aucune écriture) : sans session, gestionnaire, opérateur, autre origine,
//   passerelle déjà en service vue sans session depuis son PC, poste extérieur en HTTPS.
// - Passerelle « en service » lancée ici par banc.mjs (ports du banc + 3, mêmes simulateurs) : phrase (jamais gardée ni
//   renvoyée), téléchargement, contenu et exclusions, sauvegardes automatiques (dossier, rotation, envoi à un faux Telegram et
//   à un faux serveur d'envoi lancés ici), restauration par l'administrateur et relance par elle-même (processus détaché),
//   5 phrases fausses → 423.
// - « PC neuf » lancé ici sans compte (ports du banc + 4, comme sous systemd : YAX_SUPERVISED, l'essai le relance) :
//   restauration au premier démarrage permise depuis le PC seulement, refusée à un autre poste (X-Forwarded-For) en HTTP et en
//   HTTPS (autorité du banc posée dans ses données ; NODE_EXTRA_CA_CERTS, l'essai se relance lui-même avec, comme
//   roles-https.mjs), port du PC gardé, autorité HTTPS de la sauvegarde reprise.
// Gardien d'une correction passée : deux restaurations dans la même minute gardent chacune leur copie d'avant restauration
// (avant-restauration-<date>-2 ; la seconde écrasait la première).
// Phrases et jeton du bot : valeurs d'essai. Remet le banc en l'état : rien n'y est écrit, sessions fermées ; les deux
// passerelles de l'essai sont arrêtées (PID vérifiés par banc.mjs) et leurs dossiers retirés si tout passe.
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login, sansSecret } from './outils.mjs';

const require = createRequire(import.meta.url);
const S = require('../../modules/systeme/service/sauvegarde.js');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BANC = fileURLToPath(new URL('../../../.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs', import.meta.url));
const COMPTES = new Function(`return ${readFileSync(BANC, 'utf8').match(/export const COMPTES = (\[[\s\S]*?\n\]);/)[1]}`)();
const compte = (role) => COMPTES.find((c) => c.role === role);
const PORT = Number(new URL(B).port) || 80;
const HTTPS_PORT = Number(process.env.BANC_HTTPS) || 3444;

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

const P1 = 'baobab piment girafe soleil kora', P2 = 'tamarin lagune pirogue sable vanille'; // phrases d'essai
const PERSONNE = 'Essai Sauvegarde';
const BK = `https://127.0.0.1:${HTTPS_PORT}`;
const A_PORT = PORT + 3, A_HTTPS = HTTPS_PORT + 3, N_PORT = PORT + 4, N_HTTPS = HTTPS_PORT + 4;
const A = `http://127.0.0.1:${A_PORT}`, N = `http://127.0.0.1:${N_PORT}`, NS = `https://127.0.0.1:${N_HTTPS}`;
const A_DIR = join(DOSSIER, `sauvegarde-${A_PORT}`), N_DIR = join(DOSSIER, `neuf-${N_PORT}`);
const A_DATA = join(A_DIR, 'data'), N_DATA = join(N_DIR, 'data');
const EXT = { 'X-Forwarded-For': '8.8.8.8' }, LAN = { 'X-Forwarded-For': '192.168.1.20' };

// ---------- Outils ----------
async function appel(base, cookie, method, path, { body, raw, headers = {} } = {}) {
  try {
    const r = await fetch(base + path, { method, redirect: 'manual',
      headers: { Origin: base, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(raw && { 'Content-Type': 'application/octet-stream' }), ...headers },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const buf = Buffer.from(await r.arrayBuffer()), text = buf.toString('utf8');
    let data = null;
    try { data = JSON.parse(text); } catch {}
    return { status: r.status, body: data, buf, text, location: r.headers.get('location') || '', cookie: (r.headers.get('set-cookie') || '').split(';')[0], type: r.headers.get('content-type') || '', disp: r.headers.get('content-disposition') || '' };
  } catch (e) { return { status: 0, body: null, buf: Buffer.alloc(0), text: '', cookie: '', type: '', disp: '', error: e.cause?.code || e.message }; }
}
const inspect = (base, cookie, buf, phrase, headers = {}) => appel(base, cookie, 'POST', '/api/backup/inspect', { raw: buf, headers: { 'X-Yax-Phrase': encodeURIComponent(phrase), ...headers } });
async function connexion(base, role) {
  const c = compte(role);
  const r = await appel(base, null, 'POST', '/api/auth/login', { body: { username: c.username, password: c.password } });
  if (r.status !== 200) throw new Error(`connexion ${c.username} à ${base} refusée (${r.status || r.error})`);
  return r.cookie;
}
async function jusqua(lire, ok, ms = 30000) {
  const t = Date.now();
  let r = await lire();
  while (!ok(r) && Date.now() - t < ms) { await attendre(300); r = await lire(); }
  return r;
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const psCmd = (pid, env = false) => { try { return execFileSync('ps', [...(env ? ['eww'] : []), '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).trim(); } catch { return ''; } };
// Passerelles (server.js) lancées avec ce config.json, y compris celle relancée par elle-même après une restauration
function passerellesDe(dir) {
  let pids = [];
  try { pids = execFileSync('pgrep', ['-f', 'server.js'], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number); } catch { /* aucune */ }
  return pids.filter((pid) => psCmd(pid).includes('server.js') && psCmd(pid, true).includes(`YAX_CONFIG=${join(dir, 'config.json')}`));
}
// Environnement des passerelles de l'essai : ni l'autorité ni l'adresse du banc, jamais « supervisée » par erreur (systemd, pm2)
const envBase = { ...process.env };
for (const k of ['NODE_EXTRA_CA_CERTS', 'BANC_URL', 'BANC_DOSSIER', 'INVOCATION_ID', 'pm_id', 'YAX_SUPERVISED', 'YAX_RELAUNCH']) delete envBase[k];
const banc = (cmd, dir, port, https) => {
  const r = spawnSync(process.execPath, [BANC, cmd, dir], { encoding: 'utf8', timeout: 90000, env: { ...envBase, BANC_PORT: String(port), BANC_HTTPS: String(https), BANC_SIMS: 'aucun', YAX_TELEGRAM_API: TG } });
  if (r.status !== 0) console.log(`banc ${dir} (${cmd}) :\n${r.stdout}${r.stderr}`);
  return r.status === 0;
};
// Arrêt par banc.mjs (PID vérifiés) : le processus relancé par la passerelle elle-même est d'abord inscrit dans pids.json
function arreter(dir, port, https) {
  if (!existsSync(dir)) return true;
  const f = join(dir, 'pids.json');
  const connus = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
  const vus = passerellesDe(dir);
  writeFileSync(f, JSON.stringify([...connus.filter((p) => !vus.includes(p.pid)), ...vus.map((pid) => ({ role: 'passerelle', port, https, pid }))], null, 2) + '\n');
  return banc('arreter', dir, port, https) && passerellesDe(dir).length === 0;
}
// Fichiers d'un dossier, sous-dossiers compris
const tous = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tous(join(dir, e.name)) : e.isFile() ? [join(dir, e.name)] : []));
const contient = (dir, mots) => tous(dir).filter((f) => { const b = readFileSync(f); return mots.some((m) => b.includes(Buffer.from(m))); });
const siteDe = (f) => JSON.parse(readFileSync(f, 'utf8')).siteName;
const copiesAvant = (data) => (existsSync(data) ? readdirSync(data).filter((n) => n.startsWith('avant-restauration-')).sort() : []);

// ---------- Faux Telegram et faux serveur d'envoi (127.0.0.1, gardent ce qu'ils reçoivent) ----------
const tg = [];
const fauxTelegram = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const buf = Buffer.concat(chunks), method = req.url.split('/').pop(), rec = { method };
  try {
    if (/multipart\/form-data/.test(req.headers['content-type'] || '')) {
      const fd = await new Response(buf, { headers: { 'content-type': req.headers['content-type'] } }).formData();
      const doc = fd.get('document');
      Object.assign(rec, { chat_id: fd.get('chat_id'), caption: fd.get('caption'), fileName: doc?.name, file: doc ? Buffer.from(await doc.arrayBuffer()) : null });
    } else Object.assign(rec, JSON.parse(buf.toString('utf8') || '{}'));
  } catch { /* gardé tel quel */ }
  tg.push(rec);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, result: method === 'getMe' ? { id: 1, is_bot: true, username: 'banc_essai_bot', first_name: 'Banc' } : method === 'getUpdates' ? [] : { message_id: tg.length } }));
});
await new Promise((ok) => fauxTelegram.listen(0, '127.0.0.1', ok));
const TG = `http://127.0.0.1:${fauxTelegram.address().port}`;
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
        if (line === '.') { inData = false; mails.push(cur); cur = { to: [], data: '' }; s.write('250 reçu\r\n'); } else cur.data += `${line.replace(/^\.\./, '.')}\n`;
        continue;
      }
      const v = line.slice(0, 4).toUpperCase();
      if (v === 'EHLO' || v === 'HELO') s.write('250-banc.test\r\n250 8BITMIME\r\n');
      else if (v === 'RCPT') { cur.to.push(line.replace(/^RCPT TO:\s*/i, '').replace(/[<>]/g, '')); s.write('250 ok\r\n'); }
      else if (v === 'DATA') { inData = true; s.write('354 suite\r\n'); }
      else if (v === 'QUIT') { s.write('221 au revoir\r\n'); s.end(); }
      else s.write('250 ok\r\n');
    }
  });
  s.on('error', () => {});
});
await new Promise((ok) => smtp.listen(0, '127.0.0.1', ok));
// Message reçu : sujet décodé, texte, pièce jointe (base64)
function lireMail(m) {
  const subject = (/^Subject: (.*)$/m.exec(m.data)?.[1] || '').replace(/=\?UTF-8\?B\?([^?]+)\?=/g, (_, b) => Buffer.from(b, 'base64').toString('utf8'));
  const boundary = /boundary="([^"]+)"/.exec(m.data)?.[1];
  const parts = boundary ? m.data.split(`--${boundary}`).slice(1, -1) : [m.data];
  const decode = (p) => Buffer.from(p.slice(p.indexOf('\n\n') + 2).replace(/\s+/g, ''), 'base64');
  const texte = parts.find((p) => /Content-Type: text\/plain/.test(p)), pj = parts.find((p) => /Content-Disposition: attachment/.test(p));
  return { to: m.to, subject, text: texte ? decode(texte).toString('utf8') : '', fileName: pj ? /filename="([^"]+)"/.exec(pj)?.[1] : null, file: pj ? decode(pj) : null };
}

// ---------- Passerelle « PC neuf » : lancée par l'essai, qui joue le rôle de systemd (YAX_SUPERVISED) ----------
// Lancée par un processus intermédiaire qui se termine aussitôt (comme banc.mjs) : la passerelle n'est pas un enfant de l'essai,
// sinon, arrêtée pendant que l'essai attend banc.mjs, elle resterait zombie et banc.mjs la croirait encore en marche.
const LANCEUR = `const { spawn } = require('child_process'); const log = require('fs').openSync(process.argv[1], 'a');
const c = spawn(process.execPath, ['server.js'], { cwd: process.argv[2], detached: true, stdio: ['ignore', log, log] }); c.unref(); console.log(c.pid);`;
function lancerNeuf() {
  const r = spawnSync(process.execPath, ['-e', LANCEUR, join(N_DIR, 'passerelle.log'), ROOT], { encoding: 'utf8', timeout: 10000,
    env: { ...envBase, YAX_CONFIG: join(N_DIR, 'config.json'), PORT: String(N_PORT), HTTPS_PORT: String(N_HTTPS), YAX_SUPERVISED: '1', YAX_TELEGRAM_API: TG } });
  const pid = Number(r.stdout.trim()) || null;
  if (pid) writeFileSync(join(N_DIR, 'pids.json'), JSON.stringify([{ role: 'passerelle', port: N_PORT, https: N_HTTPS, pid }], null, 2) + '\n');
  else console.log(`PC neuf non lancé : ${r.stderr}`);
  return pid;
}
const prete = async (base, pid) => (await jusqua(() => appel(base, null, 'GET', '/api/auth/me'), (r) => r.status === 200 || (pid && !alive(pid)))).status === 200;

// ---------- État de départ du banc principal, vérifié à la fin ----------
const Ab = await login('admin'), Gb = await login('manager'), Ob = await login('operator');
const depart = (await call(Ab, 'GET', '/backup')).body;
let nPid = null, aStarted = false, nStarted = false;

try {
  for (const [dir, port, https] of [[A_DIR, A_PORT, A_HTTPS], [N_DIR, N_PORT, N_HTTPS]]) { // reste d'un essai interrompu
    if (existsSync(dir) && !arreter(dir, port, https)) throw new Error(`passerelle d'un essai précédent encore en marche : ${dir}`);
    rmSync(dir, { recursive: true, force: true });
  }

  // ===================== 1. Droits, sur le banc principal (rien n'y est écrit) =====================
  let r = await call(null, 'GET', '/backup');
  check('sans session : page Sauvegarde refusée (401)', r.status === 401, r.status);
  r = await call(Gb, 'GET', '/backup');
  check('gestionnaire : refusé (403, Administrateur)', r.status === 403 && /Administrateur/.test(r.body?.error), r.body);
  r = await call(Ob, 'GET', '/backup');
  check('opérateur : refusé (403)', r.status === 403, r.status);
  r = await call(Ob, 'POST', '/backup/download', {});
  check('opérateur : téléchargement refusé (403)', r.status === 403, r.status);
  r = await call(Gb, 'POST', '/backup/key', { passphrase: P1 });
  check('gestionnaire : choix de la phrase refusé (403)', r.status === 403, r.status);
  r = await call(Gb, 'POST', '/backup/auto', { enabled: true });
  check('gestionnaire : sauvegardes automatiques refusées (403)', r.status === 403, r.status);
  r = await inspect(B, Gb, Buffer.from('x'), 'phrase quelconque');
  check('gestionnaire : vérification d\'un fichier refusée (403)', r.status === 403, r.status);
  r = await inspect(B, null, Buffer.from('x'), 'phrase quelconque');
  check('passerelle déjà en service, sans session, depuis son PC : vérification refusée (401)', r.status === 401, r.status);
  r = await appel(B, null, 'POST', '/api/backup/restore', { body: { token: 'x' } });
  check('passerelle déjà en service, sans session, depuis son PC : restauration refusée (401)', r.status === 401, r.status);
  r = await appel(BK, null, 'GET', '/api/backup', { headers: EXT });
  check('HTTPS, poste extérieur sans session : refusé (401)', r.status === 401, r.status || r.error);
  r = await inspect(BK, null, Buffer.from('x'), 'phrase quelconque', EXT);
  check('HTTPS, poste extérieur sans session : vérification refusée (401)', r.status === 401, r.status || r.error);
  r = await call(Ab, 'GET', '/backup');
  check('administrateur : état sans clé scellée ni clé publique', r.status === 200 && sansSecret(r) && 'minPhrase' in r.body, r.body);

  // ===================== 2. Passerelle en service (ports + 3) : phrase =====================
  // Créneau du jour déjà noté : la sauvegarde rattrapée une minute après le démarrage ne se mêle pas à celle de l'essai
  mkdirSync(A_DATA, { recursive: true });
  writeFileSync(join(A_DATA, 'sauvegarde.json'), JSON.stringify({ lastSlot: Date.now() + 365 * 86400000 }));
  aStarted = true;
  if (!banc('demarrer', A_DIR, A_PORT, A_HTTPS)) throw new Error('passerelle en service (ports + 3) non démarrée');
  const aPid0 = JSON.parse(readFileSync(join(A_DIR, 'pids.json'), 'utf8')).find((p) => p.role === 'passerelle').pid;
  const aCfg = () => JSON.parse(readFileSync(join(A_DIR, 'config.json'), 'utf8'));
  const nomA = aCfg().siteName;
  let ADM = await connexion(A, 'admin');
  const GES = await connexion(A, 'manager');
  const a = (method, path, body, cookie = ADM, headers) => appel(A, cookie, method, `/api${path}`, { body, headers });

  r = await a('GET', '/backup');
  check('état de départ : sans phrase, automatique arrêté, 12 caractères au moins, relance par elle-même', r.status === 200 && r.body.key === null && r.body.auto.enabled === false && r.body.minPhrase === 12 && r.body.supervised === false, r.body);
  r = await a('POST', '/backup/download', {});
  check('téléchargement sans phrase : 409', r.status === 409 && /phrase/.test(r.body?.error), r.body);
  r = await a('POST', '/backup/auto', { enabled: true });
  check('automatique sans phrase : 409', r.status === 409, r.body);
  r = await a('POST', '/backup/run', {});
  check('sauvegarde immédiate sans phrase : 409', r.status === 409, r.body);
  r = await a('POST', '/backup/key', { passphrase: P1 }, ADM, { Origin: 'http://pirate.example' });
  check('autre origine : phrase refusée (403)', r.status === 403 && /ne vient pas/.test(r.body?.error), r.body);
  r = await a('POST', '/backup/key', { passphrase: 'trop court' });
  check('phrase trop courte : 400', r.status === 400 && /12 caractères/.test(r.body?.error), r.body);
  r = await a('POST', '/backup/key', { passphrase: P2 });
  const premiere = r.body?.key?.keyId;
  check('phrase enregistrée : n° de clé', r.status === 200 && /^[0-9A-F]{4}-[0-9A-F]{4}$/.test(premiere || ''), r.body?.key);
  r = await a('POST', '/backup/key', { passphrase: P1 });
  check('remplacement sans confirmation : 409', r.status === 409, r.body);
  r = await a('POST', '/backup/key', { passphrase: P1, replace: true });
  const keyId = r.body?.key?.keyId;
  check('phrase remplacée : nouvelle clé', r.status === 200 && keyId && keyId !== premiere, r.body?.key);
  check('réponse sans clé scellée, clé publique ni phrase', sansSecret(r) && !r.text.includes(P1) && !r.text.includes('girafe'), r.text.slice(0, 300));
  check('la phrase n\'est pas dans config.json (clé scellée seulement)', !readFileSync(join(A_DIR, 'config.json'), 'utf8').includes(P1) && aCfg().backup?.key?.keyId === keyId);
  r = await a('POST', '/backup/key/check', { passphrase: P2 });
  check('ancienne phrase : 403', r.status === 403 && /incorrecte/.test(r.body?.error), r.body);
  r = await a('POST', '/backup/key/check', { passphrase: P1 });
  check('bonne phrase vérifiée', r.status === 200 && r.body.ok === true, r.body);
  r = await a('POST', '/backup/key/check', { passphrase: P1 }, GES);
  check('gestionnaire : vérification de la phrase refusée (403)', r.status === 403, r.status);

  // ===================== 3. Sauvegarde téléchargée =====================
  r = await a('POST', '/access/users', { id: '4242', name: PERSONNE });
  check('personne de test ajoutée', r.status === 201, r.body);
  r = await a('POST', '/notifications/telegram', { token: `123456:${'A'.repeat(35)}` });
  check('faux Telegram : bot connecté', r.status === 200, r.body);
  r = await a('POST', '/notifications/email', { host: '127.0.0.1', port: smtp.address().port, secure: 'none', fromAddress: 'passerelle@banc.test', fromName: 'Banc' });
  check('faux serveur d\'envoi réglé', r.status === 200, r.body);
  for (const rec of [{ channel: 'telegram', to: '-100777', name: 'Groupe d\'essai', backup: true }, { channel: 'email', to: 'sauvegardes@banc.test', name: 'Boîte d\'essai', backup: true }]) {
    r = await a('POST', '/notifications/recipients', rec);
    check(`destinataire des sauvegardes ajouté : ${rec.channel}`, r.status === 201, r.body);
  }
  r = await a('POST', '/backup/download', {});
  const nom = /filename="([^"]+)"/.exec(r.disp)?.[1] || '';
  check('fichier reçu : nom, type', r.status === 200 && r.type === 'application/octet-stream' && /^yaxaanaal-[a-z0-9-]+-\d{4}-\d{2}-\d{2}-\d{4}\.yaxsave$/.test(nom) && !S.AUTO_RE.test(nom), nom || r.body);
  const fichier = r.buf;
  check('signature YAXSAVE1', fichier.subarray(0, 8).toString() === 'YAXSAVE1');
  check('rien de lisible sans la phrase (personne, site, comptes, équipements)', ![PERSONNE, nomA, 'comptes', compte('admin').username, 'lampe-hall'].some((m) => fichier.includes(Buffer.from(m))));
  writeFileSync(join(A_DIR, nom || 'sauvegarde.yaxsave'), fichier);
  const { archive, header } = await S.open(fichier, P1);
  const chemins = archive.files.map((f) => f.path);
  check('contenu : configuration, comptes, personnes et leur clé, autorité HTTPS, journal', header.keyId === keyId && ['config.json', 'data/comptes.json', 'data/acces/utilisateurs.json', 'data/acces/cle.bin', 'data/tls/ca.key', 'data/events.jsonl'].every((p) => chemins.includes(p)), chemins);
  check('exclus : go2rtc.json, certificat du serveur, état des sauvegardes, code de mise en service', !chemins.some((p) => /go2rtc|tls\/server\.|sauvegarde\.json|mise-en-service/.test(p)), chemins.filter((p) => /go2rtc|server\.|sauvegarde|mise-en-service/.test(p)));
  const resume = S.summarize(archive, header);
  check('résumé : chiffres (1 personne, 3 comptes, 2 équipements, 2 destinataires, HTTPS)', resume.people === 1 && resume.accounts === COMPTES.length && resume.devices === 2 && resume.recipients === 2 && resume.https && resume.site === nomA, resume);
  r = await a('GET', '/backup');
  check('dernier téléchargement noté, 2 destinataires des sauvegardes', r.body?.lastManual?.size === fichier.length && r.body.recipients === 2, r.body?.lastManual);

  // ===================== 4. Sauvegardes automatiques =====================
  const dossier = join(A_DIR, 'dossier-auto');
  writeFileSync(join(A_DIR, 'un-fichier'), 'pas un dossier');
  r = await a('POST', '/backup/auto', { enabled: true, dir: 'relatif/x' });
  check('dossier relatif refusé (400)', r.status === 400 && /chemin complet/.test(r.body?.error), r.body);
  r = await a('POST', '/backup/auto', { enabled: true, dir: join(A_DATA, 'sauv') });
  check('dossier dans les données refusé (400)', r.status === 400 && /en dehors du dossier des données/.test(r.body?.error), r.body);
  r = await a('POST', '/backup/auto', { enabled: true, dir: join(A_DIR, 'un-fichier', 'sous-dossier') });
  check('dossier impossible à créer refusé (400)', r.status === 400 && /inaccessible/.test(r.body?.error), r.body);
  r = await a('POST', '/backup/auto', { enabled: true, frequency: 'monthly' });
  check('fréquence inconnue refusée (400)', r.status === 400, r.body);
  r = await a('POST', '/backup/auto', { enabled: true, frequency: 'weekly', hour: 3, keep: 2, dir: dossier });
  check('réglage enregistré : chaque lundi à 03 h, 2 gardées, prochaine un lundi', r.status === 200 && r.body.auto.enabled && r.body.auto.describe === 'chaque lundi à 03 h' && r.body.auto.keep === 2 && new Date(r.body.auto.next).getDay() === 1, r.body?.auto);
  r = await a('POST', '/backup/auto', { enabled: false }, GES);
  check('gestionnaire : réglage refusé (403)', r.status === 403, r.status);
  // deux anciennes sauvegardes automatiques et un fichier étranger : la rotation n'en garde que 2 et ne touche pas au reste
  const vieilles = ['yaxaanaal-auto-ancien-2026-11-02-0300.yaxsave', 'yaxaanaal-auto-ancien-2026-11-09-0300.yaxsave'];
  for (const [n, d] of [[vieilles[0], '2026-11-02'], [vieilles[1], '2026-11-09'], ['notes.txt', '2026-11-01']]) {
    writeFileSync(join(dossier, n), 'ancien');
    const t = new Date(d).getTime() / 1000; utimesSync(join(dossier, n), t, t);
  }
  const tgAvant = tg.length, mailsAvant = mails.length;
  r = await a('POST', '/backup/run', {});
  const res = r.body?.result || {};
  check('sauvegarde dans le dossier et envoi aux 2 destinataires', r.status === 200 && res.ok && res.sent?.recipients === 2 && res.sent.sent === 2, res || r.body);
  const autos = readdirSync(dossier).filter((n) => n.endsWith('.yaxsave')).sort();
  check('rotation : 2 gardées, la plus ancienne retirée, fichier étranger laissé', autos.length === 2 && autos.every((n) => S.AUTO_RE.test(n)) && autos.includes(res.file) && !autos.includes(vieilles[0]) && existsSync(join(dossier, 'notes.txt')), autos);
  check('liste du dossier : la plus récente en tête', r.body?.files?.length === 2 && r.body.files[0].auto && r.body.files[0].name === res.file, r.body?.files?.map((f) => f.name));
  const auto = res.file ? readFileSync(join(dossier, res.file)) : Buffer.alloc(0);
  const docs = tg.slice(tgAvant).filter((x) => x.method === 'sendDocument');
  check('Telegram : fichier envoyé au groupe, légende = nom du fichier, contenu identique', docs.length === 1 && docs[0].fileName === res.file && docs[0].caption === res.file && String(docs[0].chat_id) === '-100777' && docs[0].file?.equals(auto), docs.map(({ file, ...x }) => x));
  const msg = tg.slice(tgAvant).filter((x) => x.method === 'sendMessage').map((x) => x.text).join('\n');
  const mail = mails.slice(mailsAvant).map(lireMail).find((m) => m.fileName);
  check('e-mail : sauvegarde jointe, sujet « Sauvegarde chiffrée »', mail && mail.to.includes('sauvegardes@banc.test') && /Sauvegarde chiffrée/.test(mail.subject) && mail.fileName === res.file && mail.file.equals(auto), mail && { to: mail.to, subject: mail.subject, fileName: mail.fileName });
  check('messages sans adresse IP ni nom de personne', mail && !/\b\d{1,3}(?:\.\d{1,3}){3}\b/.test(`${mail.subject}\n${mail.text}\n${msg}`) && !`${mail.text}${msg}`.includes(PERSONNE), `${mail?.text}\n${msg}`);
  r = await a('GET', `/backup/files/${encodeURIComponent(res.file)}`);
  check('téléchargement d\'une sauvegarde du dossier', r.status === 200 && r.buf.equals(auto), r.status);
  r = await a('GET', `/backup/files/${encodeURIComponent('../config.json')}`);
  check('nom de fichier hors liste : 404', r.status === 404, r.status);
  r = await a('GET', `/backup/files/${encodeURIComponent(res.file)}`, undefined, GES);
  check('gestionnaire : fichier du dossier refusé (403)', r.status === 403, r.status);
  check('sauvegarde automatique lisible avec la phrase', (await S.open(auto, P1)).archive.reason === 'auto');

  // ===================== 5. Restauration par l'administrateur (relance par elle-même) =====================
  r = await a('POST', '/settings', { siteName: 'Modifié après la sauvegarde' });
  check('site renommé après la sauvegarde', r.status === 200, r.body);
  r = await a('DELETE', '/access/users/4242');
  check('personne retirée après la sauvegarde', r.status === 200, r.body);
  r = await inspect(A, ADM, fichier, P2);
  check('mauvaise phrase : 403', r.status === 403 && /incorrecte/.test(r.body?.error), r.body);
  r = await inspect(A, ADM, Buffer.from('PK\x03\x04 ceci est un classeur, pas une sauvegarde'), P1);
  check('autre fichier : 400', r.status === 400 && /pas une sauvegarde/.test(r.body?.error), r.body);
  const abime = Buffer.from(fichier); abime[abime.length - 100] ^= 1;
  r = await inspect(A, ADM, abime, P1);
  check('fichier modifié : 400', r.status === 400 && /abîmée ou modifiée/.test(r.body?.error), r.body);
  r = await inspect(A, GES, fichier, P1);
  check('gestionnaire : vérification refusée (403)', r.status === 403, r.status);
  r = await inspect(A, ADM, fichier, P1);
  const jeton = r.body?.token;
  check('vérification : résumé (site, 1 personne), rien n\'est encore changé', r.status === 200 && jeton && r.body.summary.site === nomA && r.body.summary.people === 1 && aCfg().siteName === 'Modifié après la sauvegarde', r.body?.summary);
  check('résumé sans nom de personne', !r.text.includes(PERSONNE));
  const ADM2 = await connexion(A, 'admin');
  r = await a('POST', '/backup/restore', { token: jeton }, ADM2);
  check('jeton d\'une autre session : 410', r.status === 410, r.body);
  r = await a('POST', '/backup/restore', { token: 'faux' });
  check('jeton inconnu : 410', r.status === 410, r.body);
  r = await a('POST', '/backup/restore', { token: jeton });
  check('restauration lancée : 202, la passerelle redémarre d\'elle-même', r.status === 202 && r.body.restarting === true && r.body.supervised === false, r.body);
  r = await jusqua(() => appel(A, null, 'GET', '/api/config'), (x) => x.body?.siteName === nomA, 40000);
  check('passerelle revenue avec le site restauré', r.body?.siteName === nomA, r.body?.siteName || r.error);
  const relances = passerellesDe(A_DIR);
  check('relancée par elle-même : nouveau processus, l\'ancien arrêté', relances.length === 1 && relances[0] !== aPid0 && !alive(aPid0) && psCmd(relances[0], true).includes('YAX_RELAUNCH=1'), { relances, aPid0 });

  // ===================== 6. Après le redémarrage =====================
  r = await a('GET', '/auth/me');
  check('ancienne session fermée par le redémarrage', r.status === 200 && r.body.user === null && r.body.configured === true, r.body?.user);
  ADM = await connexion(A, 'admin');
  r = await a('GET', '/access/users');
  check('personne retirée revenue', Array.isArray(r.body) && r.body.some((u) => u.id === '4242'), r.body);
  r = await a('GET', '/events?limit=100');
  const ev = Array.isArray(r.body) ? r.body.find((e) => e.text === 'Sauvegarde restaurée') : null;
  check('journal : « Sauvegarde restaurée » avec la copie d\'avant et l\'auteur', ev && /avant-restauration-/.test(ev.detail) && ev.by?.includes(compte('admin').name), ev || r.body);
  r = await a('GET', '/backup');
  check('état : restauration notée, clé de la sauvegarde', r.body?.restored && !r.body.restored.error && r.body.key?.keyId === keyId, r.body?.restored);
  const copies = copiesAvant(A_DATA);
  check('données d\'avant gardées dans une copie, configuration d\'avant comprise', copies.length === 1 && siteDe(join(A_DATA, copies[0], 'config.json')) === 'Modifié après la sauvegarde', copies);
  check('journal d\'avant (dans la copie) : « Restauration lancée »', copies.length === 1 && readFileSync(join(A_DATA, copies[0], 'events.jsonl'), 'utf8').includes('Restauration lancée'));
  check('port et dossier des données de cette passerelle gardés', aCfg().port === A_PORT && aCfg().dataDir === 'data', { port: aCfg().port, dataDir: aCfg().dataDir });
  check('restauration en attente retirée, certificat du serveur refait', !existsSync(join(A_DATA, S.PENDING)) && existsSync(join(A_DATA, 'tls', 'server.crt')));
  r = await a('POST', '/backup/download', {});
  check('sauvegarde suivante sans la copie d\'avant restauration', r.status === 200 && !(await S.open(r.buf, P1)).archive.files.some((f) => /restauration/.test(f.path)), r.status);
  // 5 phrases fausses en 15 min : essais suspendus 5 min, même avec la bonne phrase
  const st = [];
  for (let i = 0; i < 5; i++) st.push((await a('POST', '/backup/key/check', { passphrase: `phrase fausse numéro ${i}` })).status);
  r = await a('POST', '/backup/key/check', { passphrase: P1 });
  const r2 = await inspect(A, ADM, fichier, P1);
  check('5 phrases fausses : 423, même avec la bonne phrase, vérification d\'un fichier comprise', st.join() === '403,403,403,403,403' && r.status === 423 && r2.status === 423, [st.join(), r.status, r2.status]);
  check('phrases jamais écrites (configuration, données, dossier des sauvegardes, journal de la passerelle)', contient(A_DIR, [P1, P2]).length === 0, contient(A_DIR, [P1, P2]));
  check('passerelle en service arrêtée (PID vérifiés)', arreter(A_DIR, A_PORT, A_HTTPS));

  // ===================== 7. PC neuf : restauration au premier démarrage =====================
  mkdirSync(join(N_DATA, 'tls'), { recursive: true, mode: 0o700 });
  for (const f of ['ca.key', 'ca.crt']) copyFileSync(join(DOSSIER, 'data', 'tls', f), join(N_DATA, 'tls', f)); // autorité du banc : HTTPS vérifié
  const nomNeuf = 'PC neuf (essai)';
  writeFileSync(join(N_DIR, 'config.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(ROOT, 'config.exemple.json'), 'utf8')), siteName: nomNeuf, port: N_PORT, video: { apiPort: 1989, webrtcPort: 8560 } }, null, 2));
  nStarted = true;
  nPid = lancerNeuf();
  check('PC neuf démarré', await prete(N, nPid), readFileSync(join(N_DIR, 'passerelle.log'), 'utf8').slice(-500));
  r = await appel(N, null, 'GET', '/api/auth/me');
  check('PC neuf : aucun compte, PC de la passerelle, premier démarrage', r.body?.configured === false && r.body.local === true && r.body.firstRun === 'local', r.body);
  r = await appel(N, null, 'GET', '/api/backup');
  check('premier démarrage : la page Sauvegarde reste fermée (401)', r.status === 401, r.status);
  // un poste derrière un relais est extérieur : en HTTP, renvoyé vers HTTPS sans que rien ne soit lu ; refus vérifiés en HTTPS
  const versHttps = (x) => x.status === 307 && x.location.startsWith(`https://`);
  r = await inspect(N, null, fichier, P1, EXT);
  check('premier démarrage, poste extérieur (relais) en HTTP : renvoyé vers HTTPS (307), rien de lu', versHttps(r), [r.status, r.location]);
  r = await inspect(N, null, fichier, P1, LAN);
  check('premier démarrage, autre poste du réseau local (relais) en HTTP : renvoyé vers HTTPS (307)', versHttps(r), [r.status, r.location]);
  r = await inspect(N, null, fichier, 'phrase fausse pour essai');
  check('premier démarrage, mauvaise phrase : 403', r.status === 403, r.body);
  r = await inspect(N, null, fichier, P1);
  check('premier démarrage sur le PC : vérification, résumé', r.status === 200 && r.body.token && r.body.summary.accounts === COMPTES.length && r.body.summary.site === nomA, r.body?.summary);
  r = await appel(N, null, 'POST', '/api/backup/restore', { body: { token: r.body?.token }, headers: LAN });
  check('restauration depuis un autre poste en HTTP : renvoyée vers HTTPS (307), rien de lancé', versHttps(r), [r.status, r.location]);
  r = await inspect(NS, null, fichier, P1, EXT);
  check('HTTPS, premier démarrage, poste extérieur (relais) : vérification refusée (401)', r.status === 401, r.status || r.error);
  r = await inspect(NS, null, fichier, P1, LAN);
  check('HTTPS, premier démarrage, autre poste du réseau local (relais) : vérification refusée (401)', r.status === 401, r.status || r.error);
  r = await appel(NS, null, 'POST', '/api/backup/restore', { body: { token: 'x' }, headers: LAN });
  check('HTTPS, premier démarrage, restauration depuis un autre poste : refusée (401)', r.status === 401, r.status || r.error);
  r = await inspect(NS, null, fichier, P1);
  check('HTTPS, premier démarrage, PC de la passerelle : vérification permise', r.status === 200 && r.body.token, r.status || r.error);
  r = await appel(N, null, 'GET', '/api/auth/me');
  check('rien de restauré sans confirmation', r.body?.configured === false && siteDe(join(N_DIR, 'config.json')) === nomNeuf, r.body);
  // deux restaurations dans la même minute (voir plus bas) : marge prise sur la fin de la minute
  if (new Date().getSeconds() > 45) await attendre((61 - new Date().getSeconds()) * 1000);
  r = await inspect(N, null, fichier, P1);
  r = await appel(N, null, 'POST', '/api/backup/restore', { body: { token: r.body?.token } });
  check('premier démarrage : restauration lancée (202), arrêt pour être relancée par le superviseur', r.status === 202 && r.body.restarting === true && r.body.supervised === true, r.body);
  await jusqua(async () => alive(nPid), (x) => !x, 10000);
  await attendre(1000);
  check('sous superviseur : la passerelle s\'arrête sans se relancer elle-même', !alive(nPid) && passerellesDe(N_DIR).length === 0, passerellesDe(N_DIR));
  nPid = lancerNeuf();
  check('PC neuf relancé (par l\'essai, comme systemd)', await prete(N, nPid), readFileSync(join(N_DIR, 'passerelle.log'), 'utf8').slice(-500));
  r = await appel(N, null, 'GET', '/api/auth/me');
  check('comptes restaurés : plus de premier démarrage', r.body?.configured === true && !r.body.firstRun, r.body);
  const NG = await connexion(N, 'manager');
  r = await appel(N, NG, 'GET', '/api/auth/me');
  check('connexion avec un compte de la sauvegarde, rôle gardé', r.body?.user?.role === 'manager', r.body?.user);
  r = await appel(N, null, 'GET', '/api/config');
  check('site restauré, port du PC neuf gardé', r.body?.siteName === nomA && JSON.parse(readFileSync(join(N_DIR, 'config.json'), 'utf8')).port === N_PORT, r.body?.siteName);
  r = await appel(N, NG, 'GET', '/api/events?limit=50');
  check('journal : restauration du premier démarrage', Array.isArray(r.body) && r.body.some((e) => e.text === 'Sauvegarde restaurée' && /premier démarrage/.test(e.by || '')), Array.isArray(r.body) ? r.body.slice(0, 3).map((e) => [e.text, e.by]) : r.body);
  check('autorité HTTPS de la sauvegarde reprise (téléphones toujours reconnus)', readFileSync(join(N_DATA, 'tls', 'ca.crt'), 'utf8') === Buffer.from(archive.files.find((f) => f.path === 'data/tls/ca.crt').data, 'base64').toString('utf8'));
  // Correction passée : une seconde restauration dans la même minute écrasait la copie d'avant la première
  const NA = await connexion(N, 'admin');
  r = await inspect(N, NA, fichier, P1);
  r = await appel(N, NA, 'POST', '/api/backup/restore', { body: { token: r.body?.token } });
  check('seconde restauration (administrateur) : 202', r.status === 202 && r.body.supervised === true, r.body);
  await jusqua(async () => alive(nPid), (x) => !x, 10000);
  nPid = lancerNeuf();
  check('PC neuf relancé après la seconde restauration', await prete(N, nPid));
  const copiesN = copiesAvant(N_DATA);
  const sites = copiesN.map((c) => siteDe(join(N_DATA, c, 'config.json'))).sort();
  check('deux restaurations de suite : deux copies d\'avant restauration, la première intacte', copiesN.length === 2 && sites.join('|') === [nomA, nomNeuf].sort().join('|'), { copiesN, sites });
  check('phrase jamais écrite sur le PC neuf', contient(N_DIR, [P1]).length === 0, contient(N_DIR, [P1]));
} catch (e) {
  check('essai mené jusqu\'au bout', false, e.stack);
} finally {
  // ---------- Banc remis en l'état ----------
  if (aStarted) check('passerelle en service arrêtée', arreter(A_DIR, A_PORT, A_HTTPS));
  if (nStarted) check('PC neuf arrêté', arreter(N_DIR, N_PORT, N_HTTPS));
  fauxTelegram.close(); smtp.close();
  try {
    const r = await call(Ab, 'GET', '/backup');
    check('banc principal inchangé : sans phrase, automatique comme au départ', r.status === 200 && JSON.stringify(r.body.key) === JSON.stringify(depart.key) && JSON.stringify(r.body.auto) === JSON.stringify(depart.auto), r.body);
    for (const c of [Ab, Gb, Ob]) await call(c, 'POST', '/auth/logout', {});
  } catch (e) { check("banc remis en l'état", false, e.message); }
}

fin();
if (process.exitCode === 0) for (const d of [A_DIR, N_DIR]) rmSync(d, { recursive: true, force: true }); // gardés en cas d'échec (journaux)
