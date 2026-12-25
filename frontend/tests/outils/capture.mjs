#!/usr/bin/env node
// Captures d'écran sans interface : la passerelle du banc d'essai et la maquette, pour les comparer, avec un contrôle de mise en page.
// Usage : node frontend/tests/outils/capture.mjs <dossier de sortie> '<JSON : liste de cas>'
//   cas du banc     { nom, app: 'client' | 'supervision', compte: 'admin' | 'manager' | 'operator' | '', ui, w, h, page, js, attente }
//   cas de maquette { nom, ref: true, ui, w, h, page: 'energy>energy-meter', niveau: 0..3, js }
//   côte à côte     { nom, cote: ['ref-x', 'x'] }        h absent : toute la page
// Variables : BANC_URL (http://127.0.0.1:3001) · CHROMIUM (chemin du navigateur) · WEBGL=1 (vues 3D dessinées par logiciel) · MAQUETTE (index.html) · MOCKS (fichier JSON
// { "/api/chemin": réponse } pour une route que ce banc n'a pas encore). Ne vise jamais la vraie passerelle (ports 3000 et 3443).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url)), RACINE = resolve(ICI, '../../..');
const BASE = process.env.BANC_URL || 'http://127.0.0.1:3001';
if (/:(3000|3443)\b/.test(BASE)) { console.error('Refusé : ce port est celui de la vraie passerelle.'); process.exit(1); }
const MAQUETTE = process.env.MAQUETTE || join(RACINE, 'Yaxaanaal_V8/reference/index.html');
const mocks = process.env.MOCKS ? JSON.parse(readFileSync(process.env.MOCKS, 'utf8')) : null;
const [, , sortie, json] = process.argv;
if (!sortie || !json) { console.error("Usage : capture.mjs <dossier de sortie> '<JSON>'"); process.exit(1); }
mkdirSync(sortie, { recursive: true });

function navigateur() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  const dir = join(homedir(), 'Library/Caches/ms-playwright');
  for (const d of existsSync(dir) ? readdirSync(dir).filter((x) => x.startsWith('chromium_headless_shell')).sort().reverse() : []) {
    for (const s of readdirSync(join(dir, d))) { const f = join(dir, d, s, 'chrome-headless-shell'); if (existsSync(f)) return f; }
  }
  console.error('Navigateur introuvable : donnez CHROMIUM=<chemin>.'); process.exit(1);
}
const COMPTES = new Function(`return ${readFileSync(join(RACINE, '.claude/skills/yaxaanaal-banc-essai/scripts/banc.mjs'), 'utf8').match(/export const COMPTES = (\[[\s\S]*?\n\]);/)[1]}`)();
const temoins = new Map();
async function temoin(role) {
  if (!role) return null;
  if (!temoins.has(role)) {
    const c = COMPTES.find((x) => x.role === role);
    const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ username: c.username, password: c.password }) });
    const ck = r.headers.get('set-cookie');
    if (!r.ok || !ck) throw new Error(`Connexion ${c.username} refusée (${r.status})`);
    temoins.set(role, ck.split(';')[0].split('='));
  }
  return temoins.get(role);
}

const profil = mkdtempSync(join(tmpdir(), 'yax-capture-'));
const p = spawn(navigateur(), ['--headless', '--remote-debugging-port=0', '--no-first-run', '--hide-scrollbars', '--allow-file-access-from-files', ...(process.env.WEBGL ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), `--user-data-dir=${profil}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise((ok, ko) => { let t = ''; p.stderr.on('data', (d) => { t += d; const m = /127\.0\.0\.1:(\d+)/.exec(t); if (m) ok(m[1]); }); setTimeout(() => ko(new Error('navigateur muet')), 15000); });
const onglet = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(onglet.webSocketDebuggerUrl);
await new Promise((s) => ws.addEventListener('open', s));
let n = 0; const attente = new Map(), journal = [];
// 30 s au plus : une réponse perdue pendant un changement de page ne bloque pas la suite des cas
const cdp = (method, params = {}) => new Promise((s) => { const i = ++n, limite = setTimeout(() => { attente.delete(i); journal.push(`navigateur sans réponse : ${method}`); s({}); }, 30000); attente.set(i, (m) => { clearTimeout(limite); s(m); }); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { attente.get(m.id)?.(m); attente.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') journal.push(`exception : ${m.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' ') || m.params.exceptionDetails.text}`);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) journal.push(`${m.params.type} : ${m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`);
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) journal.push(`${m.params.response.status} ${m.params.response.url.replace(BASE, '')}`);
  if (m.method === 'Fetch.requestPaused') {
    const u = new URL(m.params.request.url), cle = Object.keys(mocks || {}).find((k) => `${u.pathname}${u.search}`.startsWith(k));
    if (cle === undefined) cdp('Fetch.continueRequest', { requestId: m.params.requestId });
    else cdp('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(mocks[cle])).toString('base64') });
  }
});
const evaluer = async (expr) => { const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) journal.push(`script du cas : ${r.result.exceptionDetails.exception?.description?.split('\n')[0]}`); return r.result?.result?.value; };
const pause = (ms) => new Promise((s) => setTimeout(s, ms));
// Écran prêt : titre affiché, aucune demande en cours depuis 250 ms (6 s au plus) ; « attente » : durée minimale demandée par le cas
let encours = 0, calme = 0;
const suivies = new Set();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data), id = m.params?.requestId;
  if (m.method === 'Network.requestWillBeSent') { suivies.add(id); encours = suivies.size; }
  if (['Network.loadingFinished', 'Network.loadingFailed'].includes(m.method) && suivies.delete(id)) { encours = suivies.size; calme = Date.now(); }
});
async function pret(minimum = 0) {
  const debut = Date.now();
  await pause(Math.max(200, minimum));
  while (Date.now() - debut < 6000) {
    if (!encours && Date.now() - calme > 250 && await evaluer("return Boolean(document.querySelector('h1')) && !/Lecture de la passerelle|Chargement…/.test(document.querySelector('.main')?.textContent || '');")) return;
    await pause(80);
  }
}
for (const d of ['Runtime', 'Network', 'Page']) await cdp(`${d}.enable`);
if (mocks) await cdp('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }] });

// Défauts de mise en page : page plus large que l'écran, texte ou commande qui sort de son panneau ou de l'écran, texte coupé
const CONTROLE = `
  const out = [], L = innerWidth, vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  if (document.documentElement.scrollWidth > L + 1) out.push('page plus large que l\\'écran : ' + document.documentElement.scrollWidth + ' > ' + L);
  const defile = (e) => { for (let x = e.parentElement; x; x = x.parentElement) { const s = getComputedStyle(x); if (/auto|scroll|hidden/.test(s.overflowX)) return true; } return false; };
  for (const e of document.querySelectorAll('.shell h1,.shell h2,.shell strong,.shell b,.shell small,.shell p,.shell .btn,.shell .value,.shell .pill,.shell .small,dialog[open] *')) {
    if (!vis(e) || e.closest('svg') || defile(e) && !e.closest('dialog')) continue;
    const r = e.getBoundingClientRect(), c = e.closest('.panel,.phase-card,.scene,.room,.camera,dialog,.home-hero'), k = c && c !== e ? c.getBoundingClientRect() : null, t = (e.textContent || '').trim().slice(0, 50);
    if (r.right > L + 1 || r.left < -1) out.push('hors de l\\'écran : ' + e.tagName + ' « ' + t + ' »');
    else if (k && (r.right > k.right + 1 || r.left < k.left - 1)) out.push('sort de son cadre : ' + e.tagName + ' « ' + t + ' »');
    else if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden') out.push('texte coupé : « ' + t + ' »');
  }
  return JSON.stringify({ titre: document.querySelector('h1')?.textContent || '', page: location.hash, defauts: [...new Set(out)].slice(0, 12) });`;

let ko = 0;
for (const c of JSON.parse(json)) {
  journal.length = 0; suivies.clear(); encours = 0;
  const w = c.w || 1440, mobile = w < 800, h = c.h || 900;
  const metrique = (hauteur) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: hauteur, deviceScaleFactor: 1, mobile });
  if (c.cote) {
    const img = c.cote.map((x) => pathToFileURL(resolve(sortie, `${x}.png`)).href);
    writeFileSync(join(profil, 'cote.html'), `<body style="margin:0;display:flex;gap:16px;align-items:flex-start;background:#888">${img.map((s) => `<img src="${s}" style="width:calc(50% - 8px)">`).join('')}`);
    await cdp('Emulation.setDeviceMetricsOverride', { width: c.w || 1800, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: pathToFileURL(join(profil, 'cote.html')).href }); await pause(300);
  } else if (c.ref) {
    await metrique(h);
    await cdp('Page.navigate', { url: pathToFileURL(MAQUETTE).href }); await pause(350);
    await evaluer(`localStorage.clear(); const cl = (s) => document.querySelector(s)?.click(); cl('[data-act=design][data-id=${c.ui || 'home'}]');
      ${c.niveau !== undefined ? `cl('[data-act=espace]'); cl('[data-act=profil][data-id="${c.niveau}"]');` : ''} ${(c.page || '').split('>').filter(Boolean).map((x) => `cl('[data-act=page][data-id="${x}"]');`).join(' ')}
      document.querySelector('.studio')?.remove(); document.head.insertAdjacentHTML('beforeend', '<style>.shell{min-height:100vh!important}@media(min-width:761px){.sidebar{top:0!important;height:100vh!important}}</style>');`);
    if (c.js) { await evaluer(c.js); await pause(250); }
  } else {
    const app = c.app || 'client', ck = await temoin(c.compte ?? (app === 'client' ? 'admin' : ''));
    await cdp('Network.clearBrowserCookies');
    if (ck) await cdp('Network.setCookie', { name: ck[0], value: ck[1], url: BASE });
    await metrique(h);
    await cdp('Page.navigate', { url: `${BASE}/img/favicon-32.png` }); await pause(120); // même origine, sans application : le choix de l'interface se pose ici
    await evaluer(`localStorage.clear(); localStorage.setItem('yax.ui', '${c.ui || 'home'}');`);
    journal.length = 0;
    await cdp('Page.navigate', { url: `${BASE}${c.chemin || (app === 'client' ? '/admin/' : '/')}#${c.page || 'dashboard'}` });
    await pret(c.attente);
    if (c.js) { await evaluer(c.js); await pause(250); await pret(); }
  }
  if (!c.h) {
    const H = await evaluer("return Math.max(document.documentElement.scrollHeight, document.querySelector('dialog[open]')?.scrollHeight || 0);");
    await cdp('Emulation.setDeviceMetricsOverride', { width: c.cote ? c.w || 1800 : w, height: Math.min(Math.max(H, 300), 9000), deviceScaleFactor: 1, mobile: !c.cote && mobile }); await pause(200);
  }
  const image = await cdp('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(sortie, `${c.nom}.png`), Buffer.from(image.result.data, 'base64'));
  if (c.ref || c.cote) { console.log(`${c.nom} : fait`); continue; }
  const v = JSON.parse(await evaluer(CONTROLE)), soucis = [...v.defauts, ...new Set(journal)];
  console.log(`${soucis.length ? 'À VOIR' : 'OK    '} ${c.nom} : « ${v.titre} » ${v.page}${soucis.map((s) => `\n       - ${s}`).join('')}`);
  ko += soucis.length ? 1 : 0;
}
ws.close(); p.kill();
await pause(200); rmSync(profil, { recursive: true, force: true });
if (ko) console.log(`${ko} cas à voir`);
process.exit(0);
