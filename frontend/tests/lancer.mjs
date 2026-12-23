// Tous les essais d'écran : construit les écrans d'essai, puis lance chaque essai l'un après l'autre.
// Usage : node tests/lancer.mjs [nom…]   (nom d'un fichier d'essai, sans .mjs)
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { construire } from './outils/construire.mjs';

const ICI = dirname(fileURLToPath(import.meta.url)), FRONT = join(ICI, '..');
const noms = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(ICI).filter((n) => n.endsWith('.mjs') && n !== 'lancer.mjs').map((n) => n.slice(0, -4)).sort();
const lancer = (args) => spawnSync(process.execPath, args, { cwd: FRONT, stdio: 'inherit' }).status === 0;

await construire();
const echecs = noms.filter((n) => { console.log(`\n== ${n}`); return !lancer([join(ICI, `${n}.mjs`)]); });
console.log(echecs.length ? `\nÉCHEC : ${echecs.join(', ')}` : `\n${noms.length} essais d'écran réussis`);
process.exit(echecs.length ? 1 : 0);
