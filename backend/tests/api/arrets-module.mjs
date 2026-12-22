// Arrêts copiés dans le module (lib/arrets-module.js), sur le banc : rôle exigé, plannings écrits dans le simulateur (arrêts
// seulement, 1 min après), journal avec l'auteur, rien sur la supervision, programmation d'une autre application jamais
// touchée, arrêt fait par le module seul (source « loopback », jamais compté comme une commande de la plateforme), changement
// fait ailleurs recopié, heure perdue signalée, place limitée à 20, case décochée ; module raccordé par Internet (plannings
// passés par la liaison, retirés avec l'équipement, ou laissés et signalés s'il est injoignable). Le banc est remis en l'état.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login, sansIp, sansSecret } from './outils.mjs';

const RACINE = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const LAMPE = 'http://127.0.0.1:8081', CLIM = 'http://127.0.0.1:8084';
const dir = mkdtempSync(join(tmpdir(), 'yax-arrets-'));
const mocks = [], created = [];
const A = await login('admin');
const G = await login('manager');
const O = await login('operator');

const device = async (id, who = A) => (await call(who, 'GET', `/devices/${id}`)).body;
async function until(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await attendre(250); } return Boolean(await fn()); }
const sim = async (base, q = '') => (await fetch(`${base}/sim/schedule${q}`)).json();
const rpc = async (base, method, params) => (await (await fetch(`${base}/rpc`, { method: 'POST', body: JSON.stringify({ id: 1, method, params }) })).json());
const SITE = { mode: 'site', offAfter: 0, on: true, onBefore: 15 };
const offJob = (j, id = 0) => j.calls.length === 1 && j.calls[0].method === 'Switch.Set' && j.calls[0].params.id === id && j.calls[0].params.on === false;
const events = async () => (await call(A, 'GET', '/events?limit=60')).body;
// Banc remis en l'état (début et fin) : ni planning ni copie sur les deux équipements, aucune programmation dans les simulateurs
async function reset() {
  for (const d of ['lampe-hall', 'clim-salle-1']) await call(G, 'POST', `/devices/${d}/planning`, { planning: null, copyOffs: false });
  for (const base of [LAMPE, CLIM]) for (const j of (await sim(base)).jobs) await rpc(base, 'Schedule.Delete', { id: j.id });
  await fetch(`${LAMPE}/sim/clock?lost=0`);
}

// État du relais de la lampe au départ, rendu à la fin (les essais suivants le supposent inchangé)
const lampeOn = (await device('lampe-hall')).status?.output === true;

try {
  await reset();
  const rev0 = (await sim(LAMPE)).rev;
  // ---------- Droits ----------
  let r = await call(O, 'POST', '/devices/lampe-hall/planning', { planning: SITE, copyOffs: true });
  check('opérateur : refusé (403)', r.status === 403, r.status);
  r = await call(null, 'POST', '/devices/lampe-hall/planning', { planning: SITE, copyOffs: true });
  check('sans session : refusé (401)', r.status === 401, r.status);
  r = await call(G, 'POST', '/devices/lampe-hall/planning', { planning: SITE, copyOffs: true }, { origine: 'http://autre.example' });
  check('autre origine : refusé (403)', r.status === 403, r.status);
  check('rien écrit dans le module après les refus', (await sim(LAMPE)).rev === rev0 && (await sim(LAMPE)).jobs.length === 0);

  // Programmation faite par une autre application (celle du fabricant) : jamais touchée
  const other = await rpc(LAMPE, 'Schedule.Create', { enable: true, timespec: '0 0 7 * * 1', calls: [{ method: 'Switch.Set', params: { id: 0, on: true } }] });

  // ---------- Copie ----------
  r = await call(G, 'POST', '/devices/lampe-hall/planning', { planning: SITE, copyOffs: true });
  let s = await sim(LAMPE);
  const ours = s.jobs.filter((j) => j.id !== other.result.id);
  check('gestionnaire : planning enregistré, arrêts copiés avant la réponse', r.status === 200 && r.body.offsCopy?.state === 'ok' && r.body.offsCopy.count === ours.length && ours.length >= 1, r.body.offsCopy);
  check('module : arrêts seulement (relais 0 éteint), format « 0 M H * * jours »', ours.every((j) => offJob(j) && /^0 \d{1,2} \d{1,2} \* \* (\*|[0-6](,[0-6])*)$/.test(j.timespec)), ours);
  // heures attendues : arrêts de l'aperçu (7 jours) + 1 min, à l'heure du module (décalage 0 pour ce simulateur)
  const hm = (j) => `${j.timespec.split(' ')[2]}:${j.timespec.split(' ')[1]}`;
  const offsAt = async (off) => new Set((await call(G, 'POST', '/plannings/preview', { planning: SITE })).body.next.filter((a) => !a.on)
    .map((a) => { const d = new Date(a.ts + 60000 + off * 1000); return `${d.getUTCHours()}:${d.getUTCMinutes()}`; }));
  const want0 = await offsAt(0);
  check('module : 1 min après chaque arrêt de la passerelle, jamais d\'allumage', ours.every((j) => want0.has(hm(j))) && [...want0].every((x) => ours.some((j) => hm(j) === x)), { ours: ours.map(hm), want: [...want0] });
  check('autre application : sa programmation gardée telle quelle', s.jobs.some((j) => j.id === other.result.id && j.timespec === '0 0 7 * * 1'));
  check('fiche : heures copiées en clair, case gardée', /\d{2}:\d{2} /.test(r.body.offsCopy.text) && r.body.copyOffs === true && !('moduleJobs' in r.body), r.body);
  let ev = await events();
  check('journal : arrêts copiés dans le module, avec l\'auteur', ev.some((e) => e.deviceId === 'lampe-hall' && e.kind === 'settings' && /arrêts copiés dans le module/.test(e.text) && /^Gestion du banc · /.test(e.by || '') && /\d{2}:\d{2} /.test(e.detail)), ev.slice(0, 5));
  r = await call(null, 'GET', '/devices?vue=supervision');
  const front = r.body.find((d) => d.id === 'lampe-hall');
  check('supervision : ni copie ni case', front && !('offsCopy' in front) && !('copyOffs' in front) && sansIp(r) && sansSecret(r), front);
  r = await call(A, 'GET', '/devices');
  check('back-office : sans secret ni adresse dans la copie', sansSecret(r) && !JSON.stringify(r.body.find((d) => d.id === 'lampe-hall').offsCopy).includes('127.0.0.1'));
  const n0 = (await sim(LAMPE)).rev;
  r = await call(G, 'POST', '/devices/lampe-hall/planning', { planning: SITE, copyOffs: true });
  check('même planning enregistré de nouveau : aucune écriture', (await sim(LAMPE)).rev === n0);

  // ---------- Arrêt fait par le module seul ----------
  await call(O, 'POST', '/devices/lampe-hall/switch', { on: true });
  await until(async () => (await device('lampe-hall')).status?.output === true, 8000);
  const fired = await sim(LAMPE, `?fire=${ours[0].id}`);
  check('module : planning exécuté, relais éteint', fired.fired === true, fired);
  check('passerelle : arrêt vu, source « loopback » (relevée sur un vrai module)', await until(async () => { const d = await device('lampe-hall'); return d.status?.output === false && d.status.source === 'loopback'; }, 15000));
  ev = await events();
  check('journal : éteint par « programmation ou script du module », sans auteur', ev.some((e) => e.deviceId === 'lampe-hall' && e.kind === 'off' && e.detail === 'programmation ou script du module' && !e.by), ev.slice(0, 4));

  // ---------- Heure perdue ----------
  await fetch(`${LAMPE}/sim/clock?lost=1`);
  check('module sans heure : signalé sur la fiche', await until(async () => (await device('lampe-hall')).offsCopy?.clock === false, 15000));
  check('module sans heure : son planning ne part pas', (await sim(LAMPE, `?fire=${ours[0].id}`)).fired === false);
  await fetch(`${LAMPE}/sim/clock?lost=0`);
  await until(async () => (await device('lampe-hall')).offsCopy?.clock === true, 15000);

  // ---------- Effacé ailleurs : recopié (relevé toutes les 10 s, passage toutes les 60 s) ----------
  await rpc(LAMPE, 'Schedule.Delete', { id: ours[0].id });
  check('effacé dans l\'application du fabricant : recopié', await until(async () => (await sim(LAMPE)).jobs.filter((j) => j.id !== other.result.id).length === ours.length, 90000), await sim(LAMPE));
  ev = await events();
  check('journal : arrêts du module recopiés', ev.some((e) => e.deviceId === 'lampe-hall' && /arrêts du module recopiés/.test(e.text)), ev.slice(0, 4));

  // ---------- Case décochée ----------
  r = await call(G, 'POST', '/devices/lampe-hall/planning', { planning: SITE, copyOffs: false });
  s = await sim(LAMPE);
  check('case décochée : arrêts retirés, l\'autre programmation gardée', r.status === 200 && s.jobs.length === 1 && s.jobs[0].id === other.result.id && !r.body.offsCopy, { jobs: s.jobs, oc: r.body.offsCopy });
  ev = await events();
  check('journal : arrêts retirés du module, avec l\'auteur', ev.some((e) => e.deviceId === 'lampe-hall' && /arrêts retirés du module/.test(e.text) && e.by), ev.slice(0, 3));

  // ---------- Plus de place ----------
  const fill = [];
  for (let i = 0; i < 19; i++) fill.push((await rpc(CLIM, 'Schedule.Create', { enable: true, timespec: `0 ${i} 5 * * 0`, calls: [{ method: 'Switch.Set', params: { id: 0, on: true } }] })).result.id);
  r = await call(G, 'POST', '/devices/clim-salle-1/planning', { planning: SITE, copyOffs: true });
  check('19 plannings d\'une autre application : rien écrit, place manquante signalée', r.body.offsCopy?.state === 'full' && /il manque de la place/.test(r.body.offsCopy.error) && (await sim(CLIM)).jobs.length === 19, r.body.offsCopy);
  ev = await events();
  check('journal : copie impossible, une ligne', ev.filter((e) => e.deviceId === 'clim-salle-1' && /copie des arrêts dans le module impossible/.test(e.text)).length === 1, ev.slice(0, 3));
  for (const id of fill) await rpc(CLIM, 'Schedule.Delete', { id });
  r = await call(G, 'POST', '/devices/clim-salle-1/planning', { planning: null, copyOffs: false });

  // ---------- Module raccordé par Internet ----------
  const der = Buffer.from(await (await fetch(`${B}/certificat/yaxaanaal-autorite.crt`)).arrayBuffer());
  writeFileSync(join(dir, 'ca.der'), der);
  r = await call(A, 'POST', '/devices', { internet: true, name: 'Lampe essai arrêts', type: 'light', building: 'Bâtiment essai', room: 'Salle 4' });
  const id = r.body?.id; if (id) created.push(id);
  const p = spawn(process.execPath, [join(RACINE, 'tools', 'mock-shelly.js'), '8391', '', 'lampe'],
    { env: { ...process.env, MOCK_HOST: '127.0.0.1', MOCK_BLU: '0', MOCK_UTC_OFFSET: '3600', MOCK_LIEN: r.body.linkUrl, MOCK_LIEN_CA: join(dir, 'ca.der') }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = ''; p.stdout.on('data', (d) => { p.log += d; }); p.stderr.on('data', (d) => { p.log += d; });
  mocks.push(p);
  check('module par Internet : en ligne', await until(async () => (await device(id))?.online && (await device(id)).status, 20000), p.log);
  r = await call(G, 'POST', `/devices/${id}/planning`, { planning: SITE, copyOffs: true });
  const NET = 'http://127.0.0.1:8391';
  s = await sim(NET);
  check('par Internet : arrêts copiés par la liaison', r.body.offsCopy?.state === 'ok' && s.jobs.length === r.body.offsCopy.count && s.jobs.length >= 1 && s.jobs.every((j) => offJob(j)), { oc: r.body.offsCopy, jobs: s.jobs, log: p.log.slice(-300) });
  const want1 = await offsAt(3600);
  check('heure du module à UTC+1 : plannings décalés d\'une heure', s.jobs.every((j) => want1.has(hm(j))) && [...want1].every((x) => s.jobs.some((j) => hm(j) === x)), { mod: s.jobs.map(hm), want: [...want1] });
  await call(O, 'POST', `/devices/${id}/switch`, { on: true });
  await until(async () => (await device(id)).status?.output === true, 8000);
  await sim(NET, `?fire=${s.jobs[0].id}`);
  check('par Internet : arrêt du module vu, jamais compté comme une commande de la plateforme', await until(async () => { const d = await device(id); return d.status?.output === false && d.status.source === 'loopback'; }, 15000));
  ev = await events();
  check('par Internet : journal « programmation ou script du module »', ev.some((e) => e.deviceId === id && e.kind === 'off' && e.detail === 'programmation ou script du module'), ev.slice(0, 3));
  r = await call(A, 'DELETE', `/devices/${id}`);
  created.splice(created.indexOf(id), 1);
  check('équipement retiré : arrêts retirés du module', r.status === 200 && !r.body.offsLeft && (await sim(NET)).jobs.length === 0, { r: r.body, jobs: (await sim(NET)).jobs });

  // Module injoignable au retrait : arrêts laissés, signalés
  r = await call(A, 'POST', '/devices', { internet: true, name: 'Lampe essai arrêts 2', type: 'light' });
  const id2 = r.body?.id; if (id2) created.push(id2);
  await new Promise((res) => { p.once('exit', res); p.kill(); });
  const p2 = spawn(process.execPath, [join(RACINE, 'tools', 'mock-shelly.js'), '8392', '', 'lampe'],
    { env: { ...process.env, MOCK_HOST: '127.0.0.1', MOCK_BLU: '0', MOCK_LIEN: r.body.linkUrl, MOCK_LIEN_CA: join(dir, 'ca.der') }, stdio: ['ignore', 'pipe', 'pipe'] });
  mocks.push(p2);
  await until(async () => (await device(id2))?.online && (await device(id2)).status, 20000);
  r = await call(G, 'POST', `/devices/${id2}/planning`, { planning: SITE, copyOffs: true });
  const count2 = r.body.offsCopy?.count || 0;
  await new Promise((res) => { p2.once('exit', res); p2.kill(); });
  await until(async () => !(await device(id2)).online, 15000);
  r = await call(A, 'DELETE', `/devices/${id2}`);
  created.splice(created.indexOf(id2), 1);
  check('module injoignable au retrait : arrêts restés comptés dans la réponse', r.status === 200 && count2 >= 1 && r.body.offsLeft === count2, { r: r.body, count2 });
  ev = await events();
  check('journal : arrêts restés dans le module, avec l\'auteur', ev.some((e) => e.deviceId === id2 && e.kind === 'error' && /resté.* dans le module/.test(e.text) && e.by), ev.slice(0, 4));
} finally {
  for (const p of mocks) if (p.exitCode === null && p.signalCode === null) await new Promise((res) => { p.once('exit', res); p.kill(); });
  for (const x of created) await call(A, 'DELETE', `/devices/${x}`);
  await reset();
  await call(O, 'POST', '/devices/lampe-hall/switch', { on: lampeOn });
  await until(async () => (await device('lampe-hall')).status?.output === lampeOn, 8000);
  rmSync(dir, { recursive: true, force: true });
}
fin();
