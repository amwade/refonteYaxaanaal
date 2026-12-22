// Alarme et vidéo liées : liens zone-caméras, prise d'images à l'intrusion, envoi unique, conservation, suppression (sans réseau)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url);
const I = require('../../modules/alarme/service/intrusions');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'intr-'));
const cams = new Map([['c1', { cfg: { id: 'c1', name: 'Entrée' }, online: true }], ['c2', { cfg: { id: 'c2', name: 'Parking' }, online: true }], ['c3', { cfg: { id: 'c3', name: 'Hors ligne' }, online: false }], ['c4', { cfg: { id: 'c4', name: 'Quatrième' }, online: true }], ['c5', { cfg: { id: 'c5', name: 'Cinquième' }, online: true }]]);
const refuse = (f) => { try { f(); return null; } catch (e) { return e.status === 400 ? e.message : `statut ${e.status}`; } };
const zones = new Set([1, 2]), known = new Set(cams.keys());
check('lien valide gardé, zone vide ignorée', JSON.stringify(I.checkLinks({ 1: ['c1', 'c1'], 2: [] }, zones, known)) === '{"1":["c1"]}');
check('zone inconnue refusée', /Zone inconnue/.test(refuse(() => I.checkLinks({ 9: ['c1'] }, zones, known))));
check('caméra inconnue refusée', /Caméra inconnue/.test(refuse(() => I.checkLinks({ 1: ['zz'] }, zones, known))));
check('5 caméras pour une zone refusées', /4 caméras au plus/.test(refuse(() => I.checkLinks({ 1: ['c1', 'c2', 'c3', 'c4', 'c5'] }, zones, known))));
check('caméras des zones en alarme, sans doublon, 4 au plus', JSON.stringify(I.camerasFor({ 1: ['c1', 'c2'], 2: ['c2', 'c3', 'c4', 'c5'] }, [1, 2])) === '["c1","c2","c3","c4"]');
check('zone sans lien : aucune caméra', I.camerasFor({ 1: ['c1'] }, [2]).length === 0);

let t = 1800000000000, sent = [], snaps = 0, fail = null;
const al = { cfg: { id: 'a1', name: 'Centrale', zoneCameras: { 1: ['c1', 'c3'], 2: ['c2'] } }, zones: [{ id: 1, name: 'Salon' }, { id: 2, name: 'Garage' }] };
const logs = [];
const make = () => new I.Intrusions({ file: path.join(dir, 'i.json'), dir: path.join(dir, 'images'), now: () => t, delayMs: 0, cameras: () => cams,
  snapshot: async (c) => { snaps++; if (fail === c.cfg.id) throw new Error('refusé'); return { buffer: Buffer.from(`img-${c.cfg.id}-${snaps}`), type: 'image/jpeg' }; },
  send: async (m) => { sent.push(m); return { recipients: 2, sent: 2, failed: 0 }; }, alarm: (id) => (id === 'a1' ? al : null), siteOf: () => 'principal', logEvent: (...a) => logs.push(a) });
let s = make();
check('autre type de changement : rien', s.onAlarm({ type: 'armed', alarmId: 'a1', zones: [{ id: 1 }] }) === null);
check('intrusion sans zone : rien', s.onAlarm({ type: 'intrusion', alarmId: 'a1', zones: [] }) === null);
check('zone sans lien : rien', s.onAlarm({ type: 'intrusion', alarmId: 'a1', zones: [{ id: 7, name: 'Cave' }] }) === null && sent.length === 0);
const p = s.onAlarm({ type: 'intrusion', alarmId: 'a1', alarmName: 'Centrale', subsystemName: 'Maison', zones: [{ id: 1, name: 'Salon' }] });
check('caméras déjà prises connues tout de suite (scénarios)', s.recentCameras(t).has('c1') && s.recentCameras(t).has('c3') && !s.recentCameras(t).has('c2'));
const rec = await p;
check('un seul envoi, titre avec la zone, niveau critique, module alarme', sent.length === 1 && /Intrusion, Salon/.test(sent[0].title) && sent[0].level === 'critical' && sent[0].module === 'alarme', JSON.stringify(sent[0]?.title));
check('deux images de la caméra en ligne (déclenchement puis 10 s plus tard)', sent[0].images.length === 2 && /declenchement/.test(sent[0].images[0].name) && /plus10s/.test(sent[0].images[1].name), JSON.stringify(sent[0].images.map((x) => x.name)));
check('caméra hors ligne : notée, non interrogée', sent[0].missing.includes('Hors ligne') && rec.shots.filter((x) => x.cam === 'c3').every((x) => !x.ok && /injoignable/.test(x.error)) && snaps === 2);
check('événement gardé sans le contenu des images', rec.sent === true && rec.shots.every((x) => !('buffer' in x)) && s.view().length === 1);
check('image relue depuis le disque, inconnue : null', s.image(rec.id, 0)?.toString().startsWith('img-c1') && s.image(rec.id, 5) === null && s.image('zz', 0) === null);
check('vue sans chemin de fichier', !JSON.stringify(s.view()).includes(dir));
check('journal privé (admin) sans adresse', logs.every((l) => l[1] === 'admin') && logs.length === 1);
check('rechargé depuis le fichier', make().view().length === 1);
fail = 'c2';
const r2 = await s.onAlarm({ type: 'intrusion', alarmId: 'a1', alarmName: 'Centrale', zones: [{ id: 2, name: 'Garage' }] });
check('image en échec : événement gardé, envoi sans images, caméra dite manquante', r2.shots.every((x) => !x.ok) && sent[1].images.length === 0 && sent[1].missing.includes('Parking'));
// conservation
t += 31 * 86400000;
check('plus de 30 jours : supprimé avec ses images', s.prune() === 2 && s.view().length === 0 && !fs.existsSync(path.join(dir, 'images', `${rec.id}-0.jpg`)));
fail = null;
for (let i = 0; i < 55; i++) { t += 1000; await s.onAlarm({ type: 'intrusion', alarmId: 'a1', alarmName: 'C', zones: [{ id: 2, name: 'Garage' }] }); }
check('50 événements au plus', s.view().length === 50);
const first = s.view()[0].id;
s.remove(first);
check('suppression d\'un événement et de ses images', s.view().length === 49 && !fs.existsSync(path.join(dir, 'images', `${first}-0.jpg`)));
let e = null; try { s.remove('zz'); } catch (x) { e = x; }
check('événement inconnu : 404', e?.status === 404);
// réglage
const al2 = { cfg: { id: 'a1', name: 'Centrale' }, zones: [{ id: 1 }, { id: 2 }] };
const s2 = new I.Intrusions({ file: path.join(dir, 'j.json'), dir, cameras: () => cams, snapshot: null, send: null, alarm: () => al2, siteOf: () => 'principal', logEvent: () => {} });
s2.setLinks('a1', { 1: ['c1'] });
check('liens enregistrés dans la centrale', JSON.stringify(al2.cfg.zoneCameras) === '{"1":["c1"]}');
s2.setLinks('a1', {});
check('liens vidés : réglage retiré', !('zoneCameras' in al2.cfg));
s.forgetAlarm('a1');
check('centrale retirée : événements oubliés', s.view().length === 0);
console.log(`\n${ok} réussis, ${ko} échecs`);
process.exit(ko ? 1 : 0);
