#!/usr/bin/env node
// Banc d'essai Yaxaanaal : une passerelle de test et des modules simulés, sur ce PC seulement (127.0.0.1).
// Ne touche jamais la vraie passerelle (ports 3000 et 3443), ni le vrai config.json, ni les vrais modules.
//
// Usage : node banc.mjs <commande> <dossier>
//   preparer  écrit <dossier>/config.json (configuration neuve, jamais copiée du vrai config.json)
//   demarrer  prépare si besoin, lance les simulateurs puis la passerelle du banc, crée les comptes de test
//   comptes   crée les comptes de test s'ils manquent (administrateur, gestionnaire, opérateur)
//   etat      processus et ports du banc
//   arreter   arrête seulement les processus lancés par ce banc (PID vérifiés), et le go2rtc éventuel de sa passerelle
//
// Variables : BANC_PORT (3001) · BANC_HTTPS (3444) · BANC_SIMS (« lampe:8081,clim:8084,2pm:8082 », « aucun » pour un
// second banc qui partage les simulateurs du premier) · YAX_PROJET (dossier de la passerelle, trouvé sinon tout seul)
// Banc sur d'autres ports : donner aussi aux essais BANC_URL, BANC_SIM_LAMPE, BANC_SIM_CLIM et BANC_SIM_2PM (http://127.0.0.1:<port>),
// sinon ils parlent aux simulateurs du banc habituel, qui peut être celui d'une autre session
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

// Comptes de test du banc (valeurs d'essai, jamais un vrai mot de passe)
export const COMPTES = [
  { username: 'testcam', password: 'Essai-Caméra-2026!', name: 'Essai administrateur', role: 'admin' },
  { username: 'gest', password: 'Gestion-Banc-2026', name: 'Gestion du banc', role: 'manager' },
  { username: 'oper', password: 'Operateur-Banc-2026', name: 'Opérateur du banc', role: 'operator' }
];

const PORT = Number(process.env.BANC_PORT) || 3001;
const HTTPS = Number(process.env.BANC_HTTPS) || 3444;
const SIMS = (process.env.BANC_SIMS ?? 'lampe:8081,clim:8084,2pm:8082') === 'aucun' ? [] :
  (process.env.BANC_SIMS ?? 'lampe:8081,clim:8084,2pm:8082').split(',').filter(Boolean).map((s) => { const [profile, port] = s.split(':'); return { profile, port: Number(port) }; });
const REAL = [3000, 3443];
const B = `http://127.0.0.1:${PORT}`;

const [cmd, dossierArg] = process.argv.slice(2);
const fail = (m) => { console.error(m); process.exit(1); };
if (!cmd || !dossierArg) fail('Usage : node banc.mjs preparer|demarrer|comptes|etat|arreter <dossier>');
const DIR = resolve(dossierArg);
const CFG = join(DIR, 'config.json');
const PIDS = join(DIR, 'pids.json');
if (REAL.includes(PORT) || REAL.includes(HTTPS)) fail('Les ports 3000 et 3443 sont ceux de la vraie passerelle : choisissez-en d\'autres.');

function findProject() {
  const ok = (d) => existsSync(join(d, 'server.js')) && existsSync(join(d, 'modules', 'energie', 'adapter', 'shelly.js'));
  if (process.env.YAX_PROJET) { if (ok(process.env.YAX_PROJET)) return resolve(process.env.YAX_PROJET); fail(`YAX_PROJET ne contient pas la passerelle : ${process.env.YAX_PROJET}`); }
  for (const start of [dirname(fileURLToPath(import.meta.url)), process.cwd()]) {
    for (let d = start; ; d = dirname(d)) {
      if (ok(d)) return d;
      if (ok(join(d, 'backend'))) return join(d, 'backend');
      if (dirname(d) === d) break;
    }
  }
  fail('Passerelle introuvable : lancez depuis son dossier ou donnez YAX_PROJET.');
}

const busy = (port) => new Promise((res) => {
  const s = net.connect({ host: '127.0.0.1', port });
  s.setTimeout(600);
  s.once('connect', () => { s.destroy(); res(true); });
  s.once('timeout', () => { s.destroy(); res(false); });
  s.once('error', () => res(false));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const psCmd = (pid, env = false) => { try { return execFileSync('ps', [...(env ? ['eww'] : []), '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).trim(); } catch { return ''; } };
const readPids = () => (existsSync(PIDS) ? JSON.parse(readFileSync(PIDS, 'utf8')) : []);

// Un processus n'est arrêté que s'il est bien celui que ce banc a lancé
function verified(p) {
  if (!alive(p.pid)) return false;
  if (p.role === 'passerelle') return psCmd(p.pid).includes('server.js') && psCmd(p.pid, true).includes(`YAX_CONFIG=${CFG}`);
  return psCmd(p.pid).includes('mock-shelly.js') && psCmd(p.pid).includes(String(p.port));
}

function preparer() {
  mkdirSync(DIR, { recursive: true });
  if (existsSync(CFG)) { console.log(`Configuration du banc déjà là : ${CFG}`); return; }
  const off = PORT - 3001;
  const sim = (profile, fallback) => SIMS.find((s) => s.profile === profile)?.port || fallback;
  const open = [['07:30', '18:30']];
  const config = {
    siteName: off ? `Site d'essai ${PORT}` : "Site d'essai", port: PORT, dataDir: 'data', pollIntervalSeconds: 2,
    tariffPerKwh: 100, currency: 'FCFA',
    video: { apiPort: 1985 + off, webrtcPort: 8556 + off },
    devices: [
      { id: 'lampe-hall', name: 'Lampe hall', type: 'light', building: 'Bâtiment A', room: 'Hall', host: `127.0.0.1:${sim('lampe', 8081)}`, switchId: 0, password: '', autoOffAt: null },
      { id: 'clim-salle-1', name: 'Climatiseur salle 1', type: 'ac', building: 'Bâtiment A', room: 'Salle 1', host: `127.0.0.1:${sim('clim', 8084)}`, switchId: 0, password: '', autoOffAt: null }
    ],
    cameras: [], alarms: [], accessTerminals: [], scenarios: [],
    calendar: { week: [[], open, open, open, open, open, [['08:00', '13:00']]], holidays: [], periods: [] },
    notifications: { enabled: true, telegram: {}, email: {}, recipients: [] },
    power: { lowV: 207, highV: 253, restartDelaySec: 180, restartStepSec: 30 },
    https: { force: false }, security: { frontLogin: false }
  };
  writeFileSync(CFG, JSON.stringify(config, null, 2) + '\n');
  console.log(`Configuration du banc écrite : ${CFG}`);
}

async function demarrer() {
  const P = findProject();
  preparer();
  const running = readPids().filter(verified);
  if (running.length) fail(`Ce banc tourne déjà (PID ${running.map((p) => p.pid).join(', ')}) : « arreter » d'abord.`);
  for (const port of [PORT, HTTPS, ...SIMS.map((s) => s.port)]) if (await busy(port)) fail(`Port ${port} déjà pris (autre banc, autre session ?) : rien n'a été lancé.`);
  const pids = [];
  for (const s of SIMS) {
    const log = openSync(join(DIR, `sim-${s.profile}-${s.port}.log`), 'a');
    const c = spawn(process.execPath, [join(P, 'tools', 'mock-shelly.js'), String(s.port), '', s.profile], { cwd: DIR, env: { ...process.env, MOCK_HOST: '127.0.0.1' }, detached: true, stdio: ['ignore', log, log] });
    c.unref(); pids.push({ role: 'simulateur', profile: s.profile, port: s.port, pid: c.pid });
  }
  const log = openSync(join(DIR, 'passerelle.log'), 'a');
  // Service en ligne des compteurs : simulé (tools/mock-service-compteur.js) ou absent, jamais le vrai
  const g = spawn(process.execPath, ['server.js'], { cwd: P, env: { YAX_SERVICE_COMPTEUR_API: `http://127.0.0.1:${PORT + 8}`, ...process.env, YAX_CONFIG: CFG, HTTPS_PORT: String(HTTPS), PORT: String(PORT) }, detached: true, stdio: ['ignore', log, log] });
  g.unref(); pids.push({ role: 'passerelle', port: PORT, https: HTTPS, pid: g.pid });
  writeFileSync(PIDS, JSON.stringify(pids, null, 2) + '\n');
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`${B}/api/auth/me`); if (r.ok) break; } catch {}
    if (!alive(g.pid)) fail(`La passerelle du banc s'est arrêtée : voir ${join(DIR, 'passerelle.log')}`);
    await sleep(500);
  }
  console.log(`Banc prêt : ${B}/ (back-office ${B}/admin/, HTTPS https://localhost:${HTTPS}/)`);
  console.log(`Simulateurs : ${SIMS.map((s) => `${s.profile} 127.0.0.1:${s.port}`).join(' · ') || 'aucun'}`);
  await comptes();
}

async function comptes() {
  const H = { 'Content-Type': 'application/json', Origin: B };
  const me = await (await fetch(`${B}/api/auth/me`)).json();
  const [admin, ...others] = COMPTES;
  let r = await fetch(`${B}/api/auth/${me.configured ? 'login' : 'setup'}`, { method: 'POST', headers: H, body: JSON.stringify({ name: admin.name, username: admin.username, password: admin.password }) });
  if (!r.ok) fail(`Connexion du compte de test refusée (${r.status}) : ce banc a d'autres comptes. Utilisez un dossier neuf.`);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const list = await (await fetch(`${B}/api/auth/accounts`, { headers: { Cookie: cookie } })).json();
  for (const a of others) {
    if (list.accounts.some((x) => x.username === a.username)) continue;
    r = await fetch(`${B}/api/auth/accounts`, { method: 'POST', headers: { ...H, Cookie: cookie }, body: JSON.stringify(a) });
    if (!r.ok) fail(`Compte ${a.username} non créé (${r.status}) : ${(await r.json()).error}`);
  }
  console.log(`Comptes de test : ${COMPTES.map((a) => `${a.username} (${a.role})`).join(' · ')} — mots de passe dans COMPTES (banc.mjs)`);
}

async function etat() {
  const pids = readPids();
  if (!pids.length) console.log('Aucun processus enregistré pour ce banc.');
  for (const p of pids) console.log(`${p.role.padEnd(11)} ${String(p.pid).padEnd(7)} port ${p.port}${p.profile ? ` (${p.profile})` : ''} : ${verified(p) ? 'en marche' : alive(p.pid) ? 'PID repris par un autre processus' : 'arrêté'}`);
  for (const port of [PORT, HTTPS, ...SIMS.map((s) => s.port)]) console.log(`port ${port} : ${(await busy(port)) ? 'occupé' : 'libre'}`);
}

async function arreter() {
  const pids = readPids();
  const gw = pids.find((p) => p.role === 'passerelle');
  let kids = [];
  if (gw && verified(gw)) { try { kids = execFileSync('pgrep', ['-P', String(gw.pid)], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number); } catch {} }
  const left = [];
  for (const p of pids) {
    if (!verified(p)) { if (alive(p.pid)) console.log(`PID ${p.pid} n'est plus un processus du banc : laissé`); continue; }
    process.kill(p.pid, 'SIGTERM');
    for (let i = 0; i < 20 && alive(p.pid); i++) await sleep(250);
    if (alive(p.pid)) left.push(p); else console.log(`arrêté : ${p.role} ${p.profile || ''} (PID ${p.pid})`);
  }
  for (const k of kids) if (alive(k) && /go2rtc/.test(psCmd(k))) { process.kill(k, 'SIGTERM'); console.log(`arrêté : go2rtc du banc (PID ${k})`); }
  if (left.length) fail(`Toujours en marche : ${left.map((p) => p.pid).join(', ')}`);
  writeFileSync(PIDS, '[]\n');
  for (const port of [PORT, HTTPS, ...SIMS.map((s) => s.port)]) if (await busy(port)) console.log(`Attention : port ${port} encore occupé par un autre processus`);
}

const run = { preparer, demarrer, comptes, etat, arreter }[cmd];
if (!run) fail(`Commande inconnue : ${cmd}`);
await run();
