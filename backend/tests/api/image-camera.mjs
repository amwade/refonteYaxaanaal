// Réglages d'image d'une caméra : rôles, bornes, anciennes valeurs gardées puis rétablies, caméra sans ONVIF, journal.
// Lance ses deux caméras simulées (ONVIF et RTSP seul) sur les ports du banc + 5 et les retire à la fin.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { B, call as appel, check, fin, login, sansSecret } from './outils.mjs';

const MOCK = fileURLToPath(new URL('../../tools/mock-camera.js', import.meta.url));
const base = Number(new URL(B).port);
const ports = [[base + 5100, base + 6560, 'onvif'], [base + 5101, base + 6561, 'rtsp']];
const sims = ports.map(([http, rtsp, mode]) => spawn(process.execPath, [MOCK, String(http), String(rtsp), 'admin', 'demo1234', mode], { env: { ...process.env, MOCK_HOST: '127.0.0.1' }, stdio: 'ignore' }));
process.on('exit', () => sims.forEach((s) => s.kill()));
await new Promise((ok) => setTimeout(ok, 700));

const call = async (method, path, { cookie, body, origin } = {}) => {
  const r = await appel(cookie, method, path.replace(/^\/api/, ''), body, { origine: origin });
  return { status: r.status, json: r.body, text: r.text };
};
const admin = await login('admin'), manager = await login('manager'), operator = await login('operator');
const ajouter = ([http, rtsp], name) => call('POST', '/api/cameras', { cookie: admin, body: { host: `127.0.0.1:${http}`, rtspPort: rtsp, username: 'admin', password: 'demo1234', name } });
const onvif = await ajouter(ports[0], 'Essai image'), rtsp = await ajouter(ports[1], 'Essai sans ONVIF');
check('caméras d’essai ajoutées', onvif.status === 201 && rtsp.status === 201, `${onvif.status} ${rtsp.status} ${JSON.stringify(rtsp.json)}`);
const route = `/api/cameras/${onvif.json.id}/image`;
const valeurs = (j) => Object.fromEntries([...j.niveaux.map((n) => [n.key, n.value]), ['irCut', j.irCut?.value]]);

let r = await call('GET', route);
check('sans session : 401', r.status === 401, r.status);
r = await call('GET', route, { cookie: operator });
check('opérateur : 403', r.status === 403, r.status);
r = await call('POST', route, { cookie: operator, body: { brightness: 60 } });
check('opérateur : pas de changement', r.status === 403, r.status);
r = await call('POST', route, { cookie: manager, body: { brightness: 60 }, origin: 'http://ailleurs.test' });
check('autre origine : 403', r.status === 403, r.status);

r = await call('GET', route, { cookie: manager });
check('lecture : quatre niveaux, bornes et mode', r.status === 200 && r.json.niveaux.map((n) => n.key).join() === 'brightness,contrast,saturation,sharpness'
  && r.json.niveaux[3].max === 15 && r.json.irCut.modes.join() === 'ON,OFF,AUTO' && r.json.avant === null, JSON.stringify(r.json));
check('lecture sans secret', sansSecret(r), r.text);

r = await call('POST', route, { cookie: manager, body: { brightness: 101 } });
check('hors bornes : 400', r.status === 400, `${r.status} ${JSON.stringify(r.json)}`);
r = await call('POST', route, { cookie: manager, body: { irCut: 'MINUIT' } });
check('mode inconnu : 400', r.status === 400, r.status);
r = await call('POST', route, { cookie: manager, body: { contrast: '80' } });
check('texte au lieu d’un nombre : 400', r.status === 400, r.status);
r = await call('POST', `${route}/restore`, { cookie: manager });
check('rien à rétablir : 409', r.status === 409, r.status);

r = await call('POST', route, { cookie: manager, body: { brightness: 70, irCut: 'OFF' } });
check('changement appliqué et relu sur la caméra', r.status === 200 && valeurs(r.json).brightness === 70 && valeurs(r.json).irCut === 'OFF' && valeurs(r.json).contrast === 50, JSON.stringify(r.json));
check('anciennes valeurs gardées', r.json.avant?.brightness === 50 && r.json.avant?.irCut === 'AUTO', JSON.stringify(r.json.avant));
r = await call('POST', route, { cookie: admin, body: { brightness: 20, sharpness: 12 } });
check('second changement : la première référence est gardée', r.status === 200 && r.json.avant.brightness === 50 && r.json.avant.sharpness === 7, JSON.stringify(r.json.avant));
const fiche = await call('GET', `/api/cameras/${onvif.json.id}`, { cookie: admin });
check('fiche de la caméra : pas de champ en plus', !('imageBefore' in fiche.json));

r = await call('POST', `${route}/restore`, { cookie: manager });
check('rétablissement', r.status === 200 && valeurs(r.json).brightness === 50 && valeurs(r.json).sharpness === 7 && valeurs(r.json).irCut === 'AUTO' && r.json.avant === null, JSON.stringify(r.json));

const journal = await call('GET', '/api/events?limit=50', { cookie: admin });
const lignes = journal.json.filter((e) => /réglages d'image/.test(e.text));
check('journal : auteur et valeurs', lignes.length === 3 && lignes.every((e) => e.by) && lignes.some((e) => /luminosité 50 → 70/.test(e.detail)), JSON.stringify(lignes));

r = await call('GET', `/api/cameras/${rtsp.json.id}/image`, { cookie: manager });
check('Hikvision sans ONVIF : réglages lus par son interface propre', r.status === 200 && r.json.niveaux.length === 4, `${r.status} ${JSON.stringify(r.json)}`);

for (const c of [onvif, rtsp]) await call('DELETE', `/api/cameras/${c.json.id}`, { cookie: admin });
sims.forEach((s) => s.kill());
fin();
