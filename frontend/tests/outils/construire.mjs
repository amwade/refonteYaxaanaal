// Construit les écrans d'essai (dist-essai/<nom>.js), en parallèle. Usage : node tests/outils/construire.mjs [nom…]
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FRONT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const ECRANS = { client: 'src/entrees/client.js', supervision: 'src/entrees/supervision.js', connexion: 'src/connexion/main.js', certificat: 'src/certificat/main.js', mural: 'src/mural/main.js', murcameras: 'src/murcameras/main.js', photo: 'src/photo/main.js', saas: 'src/console/main.js', 'saas-connexion': 'src/console/connexion.js' };
export async function construire(noms = Object.keys(ECRANS)) {
  await Promise.all(noms.map((n) => new Promise((ok, ko) => {
    const p = spawn(process.execPath, [join(FRONT, 'node_modules/vite/bin/vite.js'), 'build', '--config', 'vite.essai.config.js', '--logLevel', 'error', '--configLoader', 'runner', '--bypass-lock'], { cwd: FRONT, env: { ...process.env, ECRAN: n, ENTREE: ECRANS[n] }, stdio: ['ignore', 'inherit', 'inherit'] });
    p.on('exit', (c) => (c ? ko(new Error(`${n} : construction en échec`)) : ok()));
  })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await construire(process.argv.slice(2).length ? process.argv.slice(2) : undefined);
