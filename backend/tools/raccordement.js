#!/usr/bin/env node
'use strict';
// Outil de raccordement des modules par Internet, à lancer sur le PC portable de l'installateur, branché au réseau du site.
// Usage : node tools/raccordement.js [--port N] [--sans-navigateur] [--essai]
//   Ouvre une page sur ce PC seulement (127.0.0.1) : recherche des modules du réseau, raccordement d'un module avec le code
//   de raccordement donné par le back-office, rétablissement de l'ancien réglage (lib/raccordement.js).
//   --port N            port de la page (par défaut, un port libre)
//   --sans-navigateur   n'ouvre pas le navigateur : l'adresse de la page est seulement affichée
//   --essai             banc d'essai : recherche limitée aux simulateurs de ce PC (127.0.0.1), codes « localhost » permis,
//                       attentes raccourcies
//   YAX_RACCORDEMENT_FICHIER : fichier des réglages gardés (par défaut ~/.yaxaanaal/raccordements.json, 0600)
// Sécurité de la page : écoute sur 127.0.0.1 seulement, nom d'hôte vérifié (rebond DNS), clé tirée au hasard à chaque
// lancement (adresse affichée, puis cookie HttpOnly SameSite=Strict), même origine exigée pour toute écriture. Les mots de
// passe des modules et les codes de raccordement ne sont ni gardés, ni renvoyés, ni écrits dans le terminal.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { writeAtomic } = require('../core/repository/fichiers');
const { discoverModules } = require('../modules/recherche/adapter/decouverte-appareils');
const { readModule, raccorder, retablir, STEPS } = require('../modules/energie/adapter/raccordement');

const args = process.argv.slice(2);
const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const ESSAI = args.includes('--essai');
const OPEN = !args.includes('--sans-navigateur');
const PORT = Number(arg('--port')) || 0;
const FILE = process.env.YAX_RACCORDEMENT_FICHIER || path.join(os.homedir(), '.yaxaanaal', 'raccordements.json');
const KEY = crypto.randomBytes(24).toString('base64url');
const COOKIE = 'yax_raccordement';
const TIMING = ESSAI ? { restartMs: 20000, connectMs: 20000, pollMs: 500, refusMs: 500 } : undefined;
const ROOT = path.join(__dirname, '..');
const STATIC = {
  '/': ['tools/raccordement/index.html', 'text/html; charset=utf-8'],
  '/page.js': ['tools/raccordement/page.js', 'text/javascript; charset=utf-8'],
  '/page.css': ['tools/raccordement/page.css', 'text/css; charset=utf-8'],
  '/style.css': ['../frontend/pages/style.css', 'text/css; charset=utf-8'],
  '/theme.js': ['../frontend/pages/theme.js', 'text/javascript; charset=utf-8'],
  '/common.js': ['../frontend/pages/common.js', 'text/javascript; charset=utf-8'],
  '/img/mark-40.png': ['../frontend/public/img/mark-40.png', 'image/png'],
  '/img/mark-80.png': ['../frontend/public/img/mark-80.png', 'image/png'],
  '/img/mark-120.png': ['../frontend/public/img/mark-120.png', 'image/png'],
  '/img/favicon-32.png': ['../frontend/public/img/favicon-32.png', 'image/png']
};
const SECURITY = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"
};

// ---------- Réglages gardés (ancien réglage Ws de chaque module raccordé, par identifiant du module) ----------
function load() {
  try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return j && typeof j.modules === 'object' && j.modules ? j : { modules: {} }; }
  catch { return { modules: {} }; }
}
const kept = load();
const store = {
  get: (id) => kept.modules[id] || null,
  put: (id, rec) => { kept.modules[id] = rec; save(); },
  drop: (id) => { delete kept.modules[id]; save(); }
};
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true, mode: 0o700 });
  writeAtomic(FILE, JSON.stringify(kept, null, 2), { mode: 0o600 });
}

// ---------- État de la page ----------
const S = { scan: [], scannedAt: null, scanning: null, scanError: null, manual: new Map(), job: null, seq: 0 };
const macKey = (m) => String(m || '').replace(/[^0-9a-f]/gi, '').toUpperCase();
const pubRec = (r) => (r ? { platform: r.platform, name: r.name || '', linkedAt: r.linkedAt, startedAt: r.startedAt, passwordAdded: Boolean(r.passwordAdded) } : null);
// Modules trouvés ou saisis, plus les modules gardés qui ne sont pas dans la liste (adresse enregistrée)
function modules() {
  const rows = new Map();
  for (const m of [...S.scan, ...S.manual.values()]) rows.set(m.address, m);
  const byMac = new Map(Object.values(kept.modules).map((r) => [macKey(r.mac), r]));
  const out = [...rows.values()].map((m) => {
    const r = byMac.get(macKey(m.mac)); if (r) byMac.delete(macKey(m.mac));
    return { address: m.address, label: m.label, gen: m.gen, supported: m.supported !== false && m.gen >= 2, authEnabled: Boolean(m.authEnabled), kept: pubRec(r), found: true };
  });
  for (const r of byMac.values()) out.push({ address: r.address, label: r.label, gen: 2, supported: true, authEnabled: true, kept: pubRec(r), found: false });
  return out;
}
function pubJob(j) {
  if (!j) return null;
  return { id: j.id, kind: j.kind, address: j.address, label: j.label, steps: j.steps, done: j.done, ok: j.ok, error: j.error,
    needReplace: j.needReplace, needPassword: j.needPassword, result: j.result, startedAt: j.startedAt, endedAt: j.endedAt };
}
const etat = () => ({ modules: modules(), scanning: Boolean(S.scanning), scannedAt: S.scannedAt, scanError: S.scanError, job: pubJob(S.job), essai: ESSAI });

async function scan() {
  if (!S.scanning) {
    S.scanError = null;
    S.scanning = discoverModules({ local: !ESSAI, only: ESSAI ? (ip) => ip === '127.0.0.1' : null })
      .then((r) => {
        S.scan = r.items.map((i) => ({ address: i.address, label: i.label, gen: i.gen, mac: i.mac, supported: i.supported, authEnabled: i.authEnabled }));
        S.scannedAt = Date.now();
      })
      .catch((e) => { S.scanError = `Recherche impossible : ${e.message}`; })
      .finally(() => { S.scanning = null; });
  }
  await S.scanning;
}
async function refreshOne(address) {
  try {
    const m = await readModule(address, { loopback: ESSAI });
    const i = S.scan.findIndex((x) => x.address === address);
    if (i >= 0) S.scan[i] = { ...S.scan[i], authEnabled: m.authEnabled, mac: m.mac };
    if (i < 0 || S.manual.has(address)) S.manual.set(address, m);
  } catch { /* module redémarré ou injoignable : la liste garde l'état précédent */ }
}

function startJob(kind, b) {
  if (S.job && !S.job.done) throw Object.assign(new Error('Une opération est déjà en cours sur un module : attendez la fin.'), { status: 409 });
  const address = String(b.address || '').trim();
  if (!address) throw Object.assign(new Error('Adresse du module requise'), { status: 400 });
  const known = modules().find((m) => m.address === address);
  const steps = STEPS[kind].map(([key, label]) => ({ key, label, state: 'attente' }));
  const job = { id: ++S.seq, kind, address, label: known?.label || 'Module', steps, done: false, ok: false, error: null, needReplace: null, needPassword: false, result: null, startedAt: Date.now(), endedAt: null };
  const set = (k, st) => { const s = steps.find((x) => x.key === k); if (s) s.state = st; };
  const ui = { start: (k) => set(k, 'encours'), done: (k) => set(k, 'fait'), skip: (k) => set(k, 'saute') };
  // Seuls les champs attendus ; mots de passe et code ne restent que le temps de l'opération
  const o = kind === 'raccorder'
    ? { address, code: String(b.code || ''), password: String(b.password || ''), newPassword: String(b.newPassword || ''),
      newPassword2: b.newPassword2 === undefined ? undefined : String(b.newPassword2), replace: b.replace === true }
    : { address, password: String(b.password || '') };
  S.job = job;
  const what = kind === 'raccorder' ? 'Raccordement' : "Rétablissement de l'ancien réglage";
  (kind === 'raccorder' ? raccorder : retablir)({ ...o, store, loopback: ESSAI, timing: TIMING }, ui)
    .then((r) => { job.ok = true; job.result = { label: r.label, address: r.address, name: r.name || '' }; console.log(`${what} de ${job.label} (${address}) : réussi`); })
    .catch((e) => {
      job.error = e.message || 'Erreur'; job.needReplace = e.needReplace || null; job.needPassword = Boolean(e.needPassword);
      for (const s of steps) if (s.state === 'encours') s.state = 'echec';
      console.log(`${what} de ${job.label} (${address}) : échec, ${job.error}`);
    })
    .finally(async () => { await refreshOne(address); job.done = true; job.endedAt = Date.now(); });
  return pubJob(job);
}

// ---------- Serveur de la page ----------
const send = (res, code, obj, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY, ...headers }); res.end(JSON.stringify(obj)); };
const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const cookieOf = (req) => (String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`)) || '').slice(COOKIE.length + 1);
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > 16384) { reject(Object.assign(new Error('Demande trop longue'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('Demande illisible'), { status: 400 })); } });
  });
}
let port = 0;
async function handle(req, res) {
  const host = String(req.headers.host || '');
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Adresse refusée\n'); }
  const url = new URL(req.url, `http://${host}`);
  if (url.pathname === '/ouvrir' && req.method === 'GET') {
    if (!same(url.searchParams.get('cle'), KEY)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY }); return res.end("Clé refusée : ouvrez l'adresse affichée par l'outil dans le terminal.\n"); }
    res.writeHead(302, { Location: '/', 'Set-Cookie': `${COOKIE}=${KEY}; Path=/; HttpOnly; SameSite=Strict`, ...SECURITY });
    return res.end();
  }
  if (!url.pathname.startsWith('/api/')) {
    const f = req.method === 'GET' && Object.hasOwn(STATIC, url.pathname) && STATIC[url.pathname];
    if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY }); return res.end('Introuvable\n'); }
    res.writeHead(200, { 'Content-Type': f[1], ...SECURITY });
    return res.end(fs.readFileSync(path.join(ROOT, f[0])));
  }
  if (!same(cookieOf(req), KEY)) return send(res, 401, { error: "Ouvrez la page par l'adresse affichée par l'outil dans le terminal." });
  if (req.method !== 'GET' && req.headers.origin !== `http://${host}`) return send(res, 403, { error: 'Demande refusée (autre origine)' });
  const route = `${req.method} ${url.pathname}`;
  if (route === 'GET /api/etat') return send(res, 200, etat());
  if (route === 'POST /api/recherche') { await scan(); return send(res, 200, etat()); }
  if (route === 'POST /api/modules') {
    const b = await readBody(req);
    const m = await readModule(b.address, { loopback: ESSAI });
    S.manual.set(m.address, m);
    return send(res, 200, etat());
  }
  if (route === 'POST /api/raccorder') return send(res, 202, { job: startJob('raccorder', await readBody(req)) });
  if (route === 'POST /api/retablir') return send(res, 202, { job: startJob('retablir', await readBody(req)) });
  if (route === 'GET /api/travail') return send(res, 200, { job: pubJob(S.job) });
  return send(res, 404, { error: 'Route inconnue' });
}

const server = http.createServer((req, res) => handle(req, res).catch((e) => send(res, e.status || 500, { error: e.message || 'Erreur' })));
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Le port ${PORT} est déjà pris : relancez sans --port, ou avec un autre port.` : `Démarrage impossible : ${e.message}`);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  port = server.address().port;
  const page = `http://127.0.0.1:${port}/ouvrir?cle=${KEY}`;
  console.log('Outil de raccordement des modules (Yaxaanaal)');
  console.log(`  Page : ${page}`);
  console.log(`  Réglages gardés : ${FILE}`);
  if (ESSAI) console.log('  Mode essai : simulateurs de ce PC seulement');
  console.log('  Arrêt : Ctrl+C');
  if (OPEN) {
    const [cmd, a] = process.platform === 'darwin' ? ['open', [page]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', page]] : ['xdg-open', [page]];
    try { spawn(cmd, a, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); } catch { /* adresse affichée ci-dessus */ }
  }
  scan().catch(() => {});
});
