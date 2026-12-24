// Aucune marque dans ce qui s'affiche d'anciennes données : journal enregistré avant le 24 déc. 2026, notes gardées avec une caméra.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { journal } = require('../../modules/alertes/controller/alertes.js');
let ko = 0;
const check = (nom, cond, detail) => { if (!cond) ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

const events = [
  ['added', 'Hikvision DS-K1T342MFWX · 10.0.0.41'], ['added', 'Hikvision DS-PWA96 · 10.0.0.31 · 1 partition, 8 zones'],
  ['added', 'chemin RTSP Hikvision / Ezviz / HiLook · 10.0.0.51 · RTSP'], ['added', 'Dahua ASI7213 · 10.0.0.42'],
  ['added', '10.0.0.43 · ONVIF'], ['settings', 'Détail inchangé · avec un point médian']
].map(([kind, detail], ts) => ({ ts, kind, detail, text: 'x', deviceId: 'd' }));
const lire = async (full) => {
  let rendu;
  const app = { events, PRIVATE_KINDS: new Set(), internetEvents: (s, ip, l) => l, send: (res, code, corps) => { rendu = corps; } };
  await journal(app, { res: {}, url: new URL('http://x/api/events'), parts: ['api', 'events'], sess: {}, ip: '', M: 'GET', full, deny: () => {}, can: () => true });
  return rendu;
};
for (const [vue, full] of [['espace client', true], ['supervision', false]]) {
  const l = await lire(full), details = l.map((e) => e.detail);
  check(`${vue} : journal sans fabricant`, l.length === 6 && !/Hikvision|Dahua|DS-|ASI7213/.test(JSON.stringify(details)), details);
  check(`${vue} : le reste du détail est gardé`, /1 partition, 8 zones/.test(details.join()) && details.includes('Détail inchangé · avec un point médian'), details);
}
check('journal enregistré laissé tel quel', events[0].detail.startsWith('Hikvision'));

const app = {};
app.localSites = { of: () => 'principal' }; app.video = { running: false };
require('../../modules/video/service/vues.js').fonctions(app);
const cam = { cfg: { id: 'c', name: 'Caméra 1', host: '10.0.0.5', notes: ["ONVIF a refusé ces identifiants : la caméra a été ajoutée par son flux RTSP. Sur Hikvision, activez ONVIF et créez un utilisateur ONVIF."] }, client: {}, relayState: new Map() };
const notes = app.publicCamera(cam).notes;
check('note de caméra enregistrée : sans marque', !/Hikvision/.test(notes[0]) && /Activez ONVIF dans la caméra et créez/.test(notes[0]), notes);
process.exit(ko ? 1 : 0);
