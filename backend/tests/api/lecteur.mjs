// Lecteur Hikvision simulé : capture du visage d'un micrologiciel strict, envois vérifiés, rien d'effacé sans remplacement.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, fin } from './outils.mjs';

const require = createRequire(import.meta.url);
const { HikAccess } = require('../../modules/acces/adapter/hikvision.js');
const mock = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tools/mock-access.js');

async function lecteur(port, env, essai) {
  const p = spawn(process.execPath, [mock, 'hikvision', String(port), 'admin', 'demo1234'], { env: { ...process.env, ...env }, stdio: 'ignore' });
  const t = new HikAccess({ host: '127.0.0.1', port, username: 'admin', password: 'demo1234' });
  try {
    for (let i = 0; i < 50; i++) { try { await t.ping(); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    await essai(t);
  } finally { p.kill(); }
}
const jpeg = (b) => Buffer.isBuffer(b) && b[0] === 0xff && b[1] === 0xd8;
const erreur = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } };
const fiche = async (t, id) => (await t.listUsers()).find((u) => u.id === id);
const caps = { face: true };
const personne = (o) => ({ id: '2001', name: 'Fatou Sarr', card: '', pin: '', validFrom: null, validTo: null, face: null, fingers: [], capabilities: caps, ...o });
const doigt = { finger: 1, data: Buffer.alloc(512, 7) };

await lecteur(8597, {}, async (t) => {
  check('capture du visage', jpeg(await t.captureFace()));
  await t.upsertUser(personne({}));
  let u = await fiche(t, '2001');
  check("fiche sans photo ni empreinte : le visage et l'empreinte du lecteur restent", u.faces === 1 && u.fingers === 1, JSON.stringify(u));
  await t.upsertUser(personne({ dropFace: true, dropFingers: true }));
  u = await fiche(t, '2001');
  check('supprimés dans la plateforme : effacés du lecteur', u.faces === 0 && u.fingers === 0, JSON.stringify(u));
  await t.upsertUser(personne({ fingers: [doigt] }));
  check('empreinte envoyée et gardée', (await fiche(t, '2001')).fingers === 1);
});
await lecteur(8598, { MOCK_FACE: 'strict' }, async (t) => {
  check('micrologiciel strict : autre forme de demande, puis attente de la photo', jpeg(await t.captureFace()));
  check('la fois suivante aussi', jpeg(await t.captureFace()));
});
await lecteur(8599, { MOCK_FP: 'refus' }, async (t) => {
  const m = await erreur(() => t.upsertUser(personne({ fingers: [doigt] })));
  check("empreinte refusée par le lecteur : dit, avec le code", /qualité/.test(m) && /code 3/.test(m), m);
});
await lecteur(8600, { MOCK_FP: 'oubli' }, async (t) => {
  await t.upsertUser(personne({ dropFingers: true }));
  const m = await erreur(() => t.upsertUser(personne({ fingers: [doigt] })));
  check('empreinte acceptée mais pas gardée : dit', /n'a pas gardé l'empreinte \(0 sur 1\)/.test(m), m);
});
fin();
