// Alarme et vidéo liées : rôles, liens zone-caméras, intrusion simulée → images gardées (déclenchement et 10 s plus tard), relecture, suppression.
// Lance une centrale et une caméra simulées sur les ports du banc + 5300.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { B, login, call, check, attendre, sansIp, sansSecret, fin } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const base = Number(new URL(B).port) + 5300;
const lancer = (args) => spawn(process.execPath, args, { cwd: RACINE, stdio: 'ignore', env: { ...process.env, MOCK_HOST: '127.0.0.1' } });
const sims = [lancer(['tools/mock-camera.js', String(base), String(base + 1), 'admin', 'demo1234', 'onvif']), lancer(['tools/mock-alarm.js', String(base + 2), 'admin', 'demo1234', '2'])];
process.on('exit', () => sims.forEach((s) => s.kill()));
await attendre(900);
const sim = (p) => fetch(`http://127.0.0.1:${base + 2}${p}`, { method: 'POST' });
const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
let al = null, cam = null;
async function jusqua(fn, ms) { const f = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > f) return null; await attendre(1000); } }
try {
  let r = await call(admin, 'POST', '/cameras', { host: `127.0.0.1:${base}`, rtspPort: base + 1, username: 'admin', password: 'demo1234', name: 'Caméra intrusion' });
  cam = r.body?.id; check('caméra ajoutée', r.status === 201 && cam, r.text.slice(0, 200));
  r = await call(admin, 'POST', '/alarms', { host: `127.0.0.1:${base + 2}`, username: 'admin', password: 'demo1234', name: 'Centrale intrusion', code: '1234' });
  al = r.body?.id; check('centrale ajoutée', r.status === 201 && al, r.text.slice(0, 200));
  await jusqua(async () => (await call(admin, 'GET', `/alarms/${al}`)).body?.zones?.length > 0, 15000);

  r = await call(null, 'GET', '/intrusions');
  check('sans session : 401', r.status === 401, r.status);
  r = await call(oper, 'GET', '/intrusions');
  check('opérateur : 403', r.status === 403, r.status);
  r = await call(oper, 'POST', `/intrusions/links/${al}`, { zones: { 3: [cam] } });
  check('opérateur : liens refusés', r.status === 403, r.status);
  r = await call(gest, 'POST', `/intrusions/links/${al}`, { zones: { 3: [cam] } }, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);
  r = await call(gest, 'GET', '/intrusions');
  const vue = r.body.alarms?.find((a) => a.id === al);
  check('gestionnaire : centrales, zones et caméras proposées', r.status === 200 && vue?.zones.some((z) => z.id === 3) && r.body.cameras.some((c) => c.id === cam), r.text.slice(0, 300));
  check('vue sans IP ni secret', sansIp(r) && sansSecret(r), r.text.slice(0, 200));
  for (const [nom, z] of [['zone inconnue', { 99: [cam] }], ['caméra inconnue', { 3: ['zz'] }], ['liens invalides', 'x']]) {
    r = await call(gest, 'POST', `/intrusions/links/${al}`, { zones: z });
    check(`${nom} : 400`, r.status === 400, r.text);
  }
  r = await call(gest, 'POST', '/intrusions/links/inconnue', { zones: {} });
  check('centrale inconnue : 404', r.status === 404, r.status);
  r = await call(gest, 'POST', `/intrusions/links/${al}`, { zones: { 3: [cam] } });
  check('zone 3 liée à la caméra', r.status === 200 && r.body.alarms.find((a) => a.id === al).zones.find((z) => z.id === 3).cameras[0] === cam, r.text.slice(0, 200));

  r = await call(admin, 'POST', `/alarms/${al}/command`, { action: 'arm', subsystem: 1, mode: 'away', code: '1234' });
  check('partition armée', r.status === 200, r.text.slice(0, 150));
  await jusqua(async () => (await call(admin, 'GET', `/alarms/${al}`)).body.subsystems.find((s) => s.id === 1)?.arming === 'away', 15000);
  await sim('/simulateur/zone/3/declencher');
  const ev = await jusqua(async () => (await call(gest, 'GET', '/intrusions')).body.events[0], 40000);
  check('intrusion en zone liée : événement gardé avec la zone et la centrale', Boolean(ev) && ev.zones[0].id === 3 && ev.alarmId === al, JSON.stringify(ev));
  check('deux prises par caméra (déclenchement et 10 s plus tard)', ev?.shots.length === 2 && ev.shots.map((s) => s.at).sort().join() === '0,10', JSON.stringify(ev?.shots));
  check('images prises', ev?.shots.every((s) => s.ok), JSON.stringify(ev?.shots));
  if (ev) {
    const img = await fetch(`${B}/api/intrusions/${ev.id}/0`, { headers: { Cookie: admin.cookie || '' } }).catch(() => null);
    r = await call(gest, 'GET', `/intrusions/${ev.id}/0`);
    check('image relue par le gestionnaire (JPEG)', r.status === 200 && /image\/jpeg/.test(r.headers?.get?.('content-type') || 'image/jpeg'), r.status);
    r = await call(null, 'GET', `/intrusions/${ev.id}/0`);
    check('image sans session : 401', r.status === 401, r.status);
    r = await call(oper, 'GET', `/intrusions/${ev.id}/0`);
    check('image pour un opérateur : 403', r.status === 403, r.status);
    r = await call(gest, 'GET', `/intrusions/${ev.id}/9`);
    check('image inconnue : 404', r.status === 404, r.status);
    r = await call(admin, 'GET', '/events?limit=100');
    const mien = JSON.stringify((r.body || []).filter((x) => x.deviceId === al && /Images d'intrusion/.test(x.text)));
    check("journal : images gardées, sans adresse", mien.includes("Images d'intrusion gardées") && !/\b\d{1,3}(\.\d{1,3}){3}\b/.test(mien), mien.slice(0, 150));
    r = await call(oper, 'DELETE', `/intrusions/${ev.id}`);
    check('opérateur : suppression refusée', r.status === 403, r.status);
    r = await call(gest, 'DELETE', `/intrusions/${ev.id}`);
    check('suppression', r.status === 200 && !r.body.events.some((e) => e.id === ev.id), r.text.slice(0, 150));
    r = await call(gest, 'GET', `/intrusions/${ev.id}/0`);
    check('image supprimée : 404', r.status === 404, r.status);
  }
} finally {
  await sim('/simulateur/zone/3/fermer').catch(() => {});
  if (al) { await call(admin, 'POST', `/alarms/${al}/command`, { action: 'disarm', subsystem: 1, code: '1234' }).catch(() => {}); await call(admin, 'DELETE', `/alarms/${al}`, { code: '1234' }).catch(() => {}); }
  if (cam) await call(admin, 'DELETE', `/cameras/${cam}`).catch(() => {});
}
// Les simulateurs gardent le processus en vie : sans cet arrêt, l'essai attend jusqu'au délai du lanceur.
sims.forEach((s) => s.kill());
fin();
// Ne se déclenche que si quelque chose retient encore le processus (vu sous Linux) : le dire, puis sortir
setTimeout(() => { console.log('encore actif 20 s après la fin :', process.getActiveResourcesInfo().join(', ')); process.exit(); }, 20000).unref();
