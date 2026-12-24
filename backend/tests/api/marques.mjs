// Aucune marque dans les noms donnés d'office, le journal et les messages : caméra, centrale et terminal simulés ajoutés sans nom.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { attendre, call, check, fin, login } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../..', import.meta.url));
const lancer = (args) => spawn(process.execPath, args, { cwd: RACINE, stdio: 'ignore', env: { ...process.env, MOCK_HOST: '127.0.0.1' } });
const sims = [lancer(['tools/mock-camera.js', '8620', '8621', 'admin', 'demo1234', 'rtsp']), lancer(['tools/mock-alarm.js', '8622', 'admin', 'demo1234', '2']),
  lancer(['tools/mock-access.js', 'hikvision', '8623', 'admin', 'demo1234'])];
const MARQUES = /Hikvision|HIKVISION|Dahua|ZKTeco|Ezviz|DS-[A-Z0-9]/;
const ajoutes = [];
try {
  await attendre(1500);
  const admin = await login('admin');
  for (const [quoi, route, corps] of [
    ['caméra', '/cameras', { host: '127.0.0.1:8620', rtspPort: 8621, username: 'admin', password: 'demo1234' }],
    ['centrale', '/alarms', { host: '127.0.0.1:8622', username: 'admin', password: 'demo1234', code: '1234' }],
    ['terminal', '/access/terminals', { brand: 'auto', host: '127.0.0.1:8623', username: 'admin', password: 'demo1234' }]
  ]) {
    const r = await call(admin, 'POST', route, corps);
    check(`${quoi} : ajout sans nom`, r.status === 201, r.body);
    if (r.status !== 201) continue;
    ajoutes.push([route, r.body.id, corps]);
    check(`${quoi} : nom donné d'office sans marque`, !MARQUES.test(r.body.name) && !MARQUES.test(r.body.id), [r.body.name, r.body.id]);
    check(`${quoi} : remarques sans marque`, !MARQUES.test(JSON.stringify(r.body.notes || [])), r.body.notes);
  }
  const ev = (await call(admin, 'GET', '/events?limit=100')).body.filter((e) => ajoutes.some(([, id]) => id === e.deviceId));
  check('journal des ajouts sans marque', ev.length >= 3 && !MARQUES.test(JSON.stringify(ev.map(({ text, detail }) => [text, detail]))), ev.map((e) => e.detail));
  const inconnu = await call(admin, 'POST', '/access/terminals', { brand: 'auto', host: '127.0.0.1:8622', username: 'admin', password: 'demo1234' });
  check('terminal non reconnu : message sans marque', inconnu.status >= 400 && !MARQUES.test(inconnu.body.error), inconnu.body);
  const absent = await call(admin, 'POST', '/access/terminals', { brand: 'zkteco', serial: 'INCONNU1' });
  check('terminal qui n’appelle pas : message sans marque', absent.status === 400 && !MARQUES.test(absent.body.error), absent.body);
  for (const [route, id] of ajoutes) {
    const r = await call(admin, 'DELETE', `${route}/${id}`, route === '/alarms' ? { code: '1234' } : undefined);
    check(`${id} retiré`, r.status === 200, r.body);
  }
} finally {
  sims.forEach((p) => p.kill());
  fin();
}
