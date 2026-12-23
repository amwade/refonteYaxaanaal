// Scènes rapides : rien par défaut, réglage par un gestionnaire, exécution sur les modules simulés et une centrale simulée (code
// demandé avant toute commande, armement, centrale injoignable), équipement protégé ou hors ligne, une scène à la fois, comptes limités.
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, COMPTES, SIM, attendre, call, check, fin, login, sansIp, sansSecret } from './outils.mjs';
import { siteLimite } from '../outils/site-limite.mjs';

// Poste extérieur (accès depuis Internet) : HTTPS du banc, avec son autorité, d'où la relance
if (!process.env.NODE_EXTRA_CA_CERTS) {
  const a = await login('admin'), dir = process.env.BANC_DOSSIER || dirname((await call(a, 'GET', '/backup')).body.auto.defaultDir);
  await call(a, 'POST', '/auth/logout', {});
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...process.env, BANC_DOSSIER: dir, NODE_EXTRA_CA_CERTS: join(dir, 'data', 'tls', 'ca.crt') } });
  process.exit(r.status ?? 1);
}
const HTTPS = `https://127.0.0.1:${Number(process.env.BANC_HTTPS) || 3444}`;
const entetes = { Origin: HTTPS, 'Content-Type': 'application/json', 'X-Forwarded-For': `198.18.${1 + Math.floor(Math.random() * 200)}.${1 + Math.floor(Math.random() * 200)}` };
const ext = async (cookie, chemin, corps) => { const r = await fetch(`${HTTPS}/api${chemin}`, { method: corps ? 'POST' : 'GET', headers: { ...entetes, ...(cookie && { Cookie: cookie }) }, body: corps && JSON.stringify(corps), redirect: 'manual' }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], body: await r.json().catch(() => null) }; };

const P = Number(new URL(B).port) + 5320, CODE = '4821';
const sim = spawn(process.execPath, [fileURLToPath(new URL('../../tools/mock-alarm.js', import.meta.url)), String(P), 'admin', 'demo1234', '1'], { stdio: 'ignore', env: { ...process.env, MOCK_HOST: '127.0.0.1' } });
const jusqua = async (f, ms = 25000) => { for (const t = Date.now(); Date.now() - t < ms; await attendre(250)) { const v = await f().catch(() => null); if (v) return v; } return null; };
const partitions = async () => (await (await fetch(`http://127.0.0.1:${P}/simulateur/etat`)).json()).subs.map((s) => s.arming).join();

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const etat = async (id) => (await call(A, 'GET', `/devices/${id}`)).body.status?.output;
const commuter = (id, on) => call(A, 'POST', `/devices/${id}/switch`, { on });
const regler = (id, corps, cookie = G) => call(cookie, 'POST', `/scenes/${id}`, corps);
const lancer = (id, corps = {}, cookie = G) => call(cookie, 'POST', `/scenes/${id}/run`, corps);
const scene = async (id, q = '') => (await call(G, 'GET', `/scenes${q}`)).body.scenes.find((s) => s.id === id);
const journal = async (f) => (await call(A, 'GET', '/events?limit=60')).body.find(f);
const avant = { lampe: await etat('lampe-hall'), clim: await etat('clim-salle-1') };
let alarme = null, attente = null, annexe = null, limite = null;
try {
  // ---------- Droits et refus ----------
  check('GET : 401 sans session, permis à un opérateur', (await call(null, 'GET', '/scenes')).status === 401 && (await call(O, 'GET', '/scenes')).status === 200);
  for (const p of ['/scenes/night', '/scenes/night/run']) check(`POST ${p} : 401 sans session, 403 pour un opérateur, 403 depuis une autre origine`, (await call(null, 'POST', p, {})).status === 401
    && (await call(O, 'POST', p, {})).status === 403 && (await call(A, 'POST', p, {}, { origine: 'http://ailleurs.exemple' })).status === 403);
  let r = await call(G, 'GET', '/scenes');
  check('au départ : quatre scènes, aucune réglée', r.body.site === 'principal' && r.body.scenes.map((s) => s.id).join() === 'arrival,night,away,eco' && r.body.scenes.every((s) => !s.configured && !s.active), r.text);
  check('choix proposés : équipements et types du site', ['lampe-hall', 'clim-salle-1'].every((id) => r.body.options.devices.some((d) => d.id === id)) && r.body.options.types.some((t) => t.id === 'light' && t.label === 'Éclairage' && t.count >= 1), r.text);
  await commuter('lampe-hall', true); await commuter('clim-salle-1', true);
  for (const id of ['arrival', 'night', 'away', 'eco']) { r = await lancer(id, { code: CODE }); if (r.status !== 409) break; }
  check('scène non réglée : 409, aucun équipement commandé', r.status === 409 && (await etat('lampe-hall')) === true && (await etat('clim-salle-1')) === true, r.text);
  check('scène inconnue 404, site inconnu 400, corps qui n\'est pas un objet 400, autre méthode 404', (await regler('fete', {})).status === 404 && (await lancer('fete')).status === 404 && (await call(G, 'GET', '/scenes?site=ailleurs')).status === 400
    && (await lancer('night', { site: 'ailleurs' })).status === 400 && (await regler('night', [1])).status === 400 && (await call(G, 'DELETE', '/scenes/night')).status === 404);
  r = await regler('night', { on: { types: ['light'] }, off: { devices: ['lampe-hall'] } });
  check('même équipement allumé et éteint : 400', r.status === 400 && /à la fois/.test(r.body.error), r.text);
  check('armement réservé à la nuit et à l\'absence : 400', (await regler('eco', { arm: { alarm: 'x', subsystem: 'all', mode: 'away' } })).status === 400);

  // ---------- Scène sans alarme ----------
  r = await regler('night', { off: { types: ['light'] } });
  const nuit = r.body?.scenes?.[1];
  check('réglage par un gestionnaire : même réponse que la lecture', r.status === 200 && nuit.configured && !nuit.needsCode && /^Éteint l'éclairage \(\d+\)$/.test(nuit.description) && r.text === (await call(G, 'GET', '/scenes')).text, r.text);
  r = await lancer('night');
  check('exécution : lampe éteinte, climatiseur laissé en marche', r.status === 200 && r.body.ok && r.body.done === 1 && r.body.armed === null && r.body.result === '1 équipement éteint' && (await etat('lampe-hall')) === false && (await etat('clim-salle-1')) === true, r.text);
  let e = await journal((x) => x.deviceId === 'lampe-hall' && x.kind === 'off');
  check('journal de l\'équipement : la scène et l\'auteur', e?.detail === 'scène « Mode nuit »' && e.by, e);
  e = await journal((x) => x.deviceId === 'scenes' && x.kind === 'site');
  check('journal du réglage : auteur, genre privé', e?.text === 'Scène « Mode nuit » réglée' && e.by && !(await call(A, 'GET', '/events?limit=60&vue=supervision')).body.some((x) => x.deviceId === 'scenes' && x.kind === 'site'), e);
  check('scène active et dernière exécution', (await scene('night')).active && (await scene('night')).last.ok && (await scene('night')).last.by);
  check('vue de la supervision : sans nom de personne', !('by' in (await scene('night', '?vue=supervision')).last));
  r = await lancer('night');
  check('déjà dans l\'état voulu : rien n\'est commandé', r.body.ok && r.body.done === 0 && r.body.already >= 1, r.text);

  // ---------- Scène qui arme ----------
  await jusqua(partitions);
  r = await call(A, 'POST', '/alarms', { host: `127.0.0.1:${P}`, username: 'admin', password: 'demo1234', name: 'Centrale essai scènes', code: CODE });
  alarme = r.body?.id;
  await jusqua(async () => (await call(A, 'GET', `/alarms/${alarme}`)).body.online === true);
  const absence = { off: { types: ['light', 'ac'] }, arm: { alarm: alarme, subsystem: 'all', mode: 'away' } };
  check('partition inconnue : 400', (await regler('away', { arm: { ...absence.arm, subsystem: 42 } })).status === 400);
  check('réglage proposé : éteindre et armer cette centrale', (await scene('away')).suggested.arm?.alarm === alarme);
  r = await regler('away', absence);
  check('scène d\'absence réglée : code demandé', r.status === 200 && r.body.scenes[2].needsCode && /arme l'alarme$/.test(r.body.scenes[2].description) && sansSecret(r) && sansIp(r), r.text);
  await commuter('lampe-hall', true);
  for (const [nom, corps] of [['sans code', {}], ['code faux', { code: '0000' }]]) {
    r = await lancer('away', corps);
    check(`${nom} : 403 « code », rien de commandé`, r.status === 403 && r.body.reason === 'code' && (await etat('lampe-hall')) === true && (await partitions()) === 'disarm,disarm', r.text);
  }
  r = await lancer('away', { code: CODE });
  check('avec le code : centrale armée, équipements éteints', r.status === 200 && r.body.ok && r.body.armed === true && r.body.done === 2 && r.body.result === '2 équipements éteints, alarme armée' && await jusqua(async () => (await partitions()) === 'away,away', 5000) && (await etat('lampe-hall')) === false && (await etat('clim-salle-1')) === false, r.text);
  e = await journal((x) => x.deviceId === 'scenes' && x.kind === 'scenario');
  check('journal : exécution avec l\'auteur, jamais le code', e?.text === 'Scène « Mode absence »' && e.by && !(await call(A, 'GET', '/events?limit=60')).text.includes(CODE), e);
  r = await lancer('away', { code: CODE });
  check('alarme déjà armée : dit, sans échec', r.body.ok && r.body.armed === true && /alarme déjà armée/.test(r.body.result), r.text);
  await call(A, 'POST', `/alarms/${alarme}/command`, { action: 'disarm', subsystem: 'all', code: CODE });

  // ---------- Équipement protégé, équipement hors ligne ----------
  await commuter('lampe-hall', true); await commuter('clim-salle-1', true);
  await call(A, 'POST', '/devices/clim-salle-1/settings', { controlCode: '7391' });
  attente = (await call(A, 'POST', '/devices', { internet: true, name: 'Lampe essai scènes', type: 'light' })).body?.id;
  r = await lancer('night');
  check('module hors ligne : en échec, les autres sont commandés', r.status === 200 && !r.body.ok && r.body.failed.map((f) => f.id).join() === attente && r.body.failed[0].error === 'injoignable' && r.body.done === 1, r.text);
  await regler('eco', { off: { types: ['ac'] } });
  r = await lancer('eco', { code: '7391' });
  check('équipement protégé par un code : jamais commandé, listé', r.body.ok && r.body.done === 0 && r.body.skipped[0]?.id === 'clim-salle-1' && /code de commande/.test(r.body.skipped[0].reason) && (await etat('clim-salle-1')) === true, r.text);
  check('scène qui n\'a rien fait : la précédente reste active', !(await scene('eco')).active && (await scene('night')).active);
  await call(A, 'POST', '/devices/clim-salle-1/settings', { controlCode: null });
  await call(A, 'DELETE', `/devices/${attente}`); attente = null;

  // ---------- Une scène à la fois ----------
  await commuter('lampe-hall', true);
  await fetch(`${SIM.lampe}/sim/slow?ms=2500`);
  const premiere = lancer('night');
  await attendre(400);
  r = await lancer('eco');
  check('deuxième scène pendant la première : 409', r.status === 409 && /déjà en cours/.test(r.body.error) && (await etat('clim-salle-1')) === true, r.text);
  await fetch(`${SIM.lampe}/sim/slow?ms=0`);
  check('la première se termine', (await premiere).body.ok === true);

  // ---------- Compte limité depuis Internet pour l'alarme ----------
  await call(A, 'POST', '/internet-access', { site: 'principal', module: 'alarme', role: 'manager', allowed: false });
  const compte = COMPTES.find((c) => c.role === 'manager'), dehors = (await ext(null, '/auth/login', { username: compte.username, password: compte.password })).cookie;
  r = await ext(dehors, '/scenes/away/run', { code: CODE });
  check('centrale désarmée avant l\'essai', (await partitions()) === 'disarm,disarm');
  check('scène qui arme : refusée depuis Internet (403), alarme et équipements inchangés', r.status === 403 && r.body.restricted === true && (await partitions()) === 'disarm,disarm' && (await etat('clim-salle-1')) === true, r);
  check('son réglage aussi', (await ext(dehors, '/scenes/away', { off: { types: ['light'] } })).status === 403 && (await scene('away')).arm?.alarm === alarme);
  r = await ext(dehors, '/scenes/night/run', {});
  check('scène sans alarme : permise', r.status === 200 && r.body.ok, r);
  check('même compte sur le réseau local : la scène qui arme redemande le code', (await lancer('away')).body.reason === 'code');
  await call(A, 'POST', '/internet-access', { site: 'principal', module: 'alarme', role: 'manager', allowed: true });

  // ---------- Centrale injoignable ----------
  await commuter('lampe-hall', true);
  sim.kill();
  await jusqua(async () => (await call(A, 'GET', `/alarms/${alarme}`)).body.online === false);
  r = await lancer('away', { code: CODE });
  check('centrale injoignable : équipements éteints quand même, ok faux', r.status === 200 && !r.body.ok && r.body.armed === false && r.body.done === 2 && /alarme non armée : /.test(r.body.result) && !/127\.0\.0\.1/.test(r.text) && (await etat('lampe-hall')) === false, r.text);
  check('journal : échec', (await journal((x) => x.deviceId === 'scenes'))?.kind === 'error');

  // ---------- Autre site, compte limité par site ----------
  const site = async () => { const x = await call(A, 'POST', '/local-sites', { name: 'Annexe scènes', hours: 'same' }); annexe = x.body.added; return annexe; };
  await site();
  r = await call(G, 'GET', `/scenes?site=${annexe}`);
  check('autre site : ses propres scènes, sans les appareils du premier', r.body.site === annexe && r.body.scenes.every((s) => !s.configured && !s.active) && !r.body.options.devices.length && !r.body.options.alarms.length, r.text);
  check('équipement et centrale d\'un autre site : 400', (await regler('eco', { site: annexe, off: { devices: ['lampe-hall'] } })).status === 400 && (await regler('away', { ...absence, site: annexe })).status === 400);
  await regler('arrival', { site: annexe, on: { types: ['light'] } });
  check('réglée sur ce site seulement', (await scene('arrival', `?site=${annexe}`)).configured && !(await scene('arrival')).configured);
  await call(A, 'DELETE', `/local-sites/${annexe}`);
  const ancien = annexe;
  await site();
  check('site retiré puis recréé : scène oubliée', annexe !== ancien || !(await scene('arrival', `?site=${annexe}`)).configured);
  limite = await siteLimite(A, {});
  check('compte limité par site : 403 partout', (await call(limite.cookie, 'GET', '/scenes')).status === 403 && (await regler('eco', { site: limite.site }, limite.cookie)).status === 403 && (await lancer('eco', { site: limite.site }, limite.cookie)).status === 403);
} finally {
  await fetch(`${SIM.lampe}/sim/slow?ms=0`).catch(() => {});
  for (const id of ['arrival', 'night', 'away', 'eco']) await regler(id, {});
  await call(A, 'POST', '/internet-access', { site: 'principal', module: 'alarme', role: 'manager', allowed: true });
  await call(A, 'POST', '/devices/clim-salle-1/settings', { controlCode: null });
  if (limite) await limite.retirer();
  if (annexe) await call(A, 'DELETE', `/local-sites/${annexe}`);
  if (attente) await call(A, 'DELETE', `/devices/${attente}`);
  if (alarme) await call(A, 'DELETE', `/alarms/${alarme}`, { code: CODE });
  await commuter('lampe-hall', Boolean(avant.lampe)); await commuter('clim-salle-1', Boolean(avant.clim));
  sim.kill();
}
const fin2 = (await call(G, 'GET', '/scenes')).body;
check('banc remis en l\'état', fin2.scenes.every((s) => !s.configured && !s.active) && !fin2.options.alarms.length && (await etat('lampe-hall')) === Boolean(avant.lampe));
fin();
