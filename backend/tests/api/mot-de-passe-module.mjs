// Mot de passe d'un module déjà ajouté : rôles, refus, vérification auprès du module, jamais renvoyé ni journalisé.
// Lance son module simulé sur le port du banc + 5110, le protège après l'ajout, puis le retire.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { B, attendre, call, check, fin, login } from './outils.mjs';

const MOCK = fileURLToPath(new URL('../../tools/mock-shelly.js', import.meta.url));
const port = Number(new URL(B).port) + 5110, MDP = 'Module-Essai-2026';
let sim = null;
async function simulateur(password) {
  if (sim) { const fini = new Promise((ok) => sim.once('exit', ok)); sim.kill(); await fini; }
  sim = spawn(process.execPath, [MOCK, String(port), password, 'lampe'], { env: { ...process.env, MOCK_HOST: '127.0.0.1' }, stdio: 'ignore' });
  await attendre(600);
}
process.on('exit', () => sim?.kill());

const admin = await login('admin'), manager = await login('manager');
await simulateur('');
const ajout = await call(admin, 'POST', '/devices', { host: `127.0.0.1:${port}`, name: 'Essai protégé', type: 'light' });
const id = ajout.body?.added?.[0]?.id || ajout.body?.id;
check('module d’essai ajouté', ajout.status === 201 && id, `${ajout.status} ${ajout.text}`);
const route = `/devices/${id}/password`;
let r = await call(admin, 'POST', route, { password: MDP });
check('module sans mot de passe : 409', r.status === 409, `${r.status} ${r.text}`);

await simulateur(MDP);
const fiche = async () => (await call(admin, 'GET', '/devices')).body.find((d) => d.id === id);
let d;
for (let i = 0; i < 15 && !/mot de passe/.test((d = await fiche()).lastError || ''); i++) await attendre(500);
check('module protégé : hors ligne avec un message clair', d.online === false && /mot de passe que la plateforme ne connaît pas/.test(d.lastError), d.lastError);

r = await call(null, 'POST', route, { password: MDP });
check('sans session : 401', r.status === 401, r.status);
r = await call(manager, 'POST', route, { password: MDP });
check('gestionnaire : 403', r.status === 403, r.status);
r = await call(admin, 'POST', route, { password: '' });
check('vide : 400', r.status === 400, r.status);
r = await call(admin, 'POST', route, { password: 'mauvais' });
check('mot de passe faux : 400, session gardée', r.status === 400 && /refusé/.test(r.body.error), `${r.status} ${r.text}`);
check('rien de gardé après un refus', (await fiche()).protected === false);

r = await call(admin, 'POST', route, { password: MDP });
check('bon mot de passe : module de nouveau en ligne', r.status === 200 && r.body.online === true && r.body.protected === true, `${r.status} ${r.text}`);
check('jamais renvoyé', !r.text.includes(MDP) && !(await call(admin, 'GET', '/devices')).text.includes(MDP));
const journal = await call(admin, 'GET', '/events?limit=50');
check('journal avec l’auteur, sans le mot de passe', journal.body.some((e) => /mot de passe du module enregistré/.test(e.text) && e.by) && !journal.text.includes(MDP));

await call(admin, 'DELETE', `/devices/${id}`);
sim.kill();
fin();
