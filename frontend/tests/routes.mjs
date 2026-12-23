// Aucune fonction perdue : chaque route que l'ancienne interface utilisait est encore appelée par un écran.
// Usage : node tests/routes.mjs [groupe] (groupe : domotique, energie, energie-gestion, video, securite, alertes, administration, base)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url)), SRC = join(ICI, '../src'), groupe = process.argv[2];
const fichiers = [];
(function lire(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) lire(p); else if (/\.(js|vue)$/.test(f)) fichiers.push(p); } })(join(SRC));
// Seulement la nouvelle interface
const vus = new Set();
for (const f of fichiers.filter((x) => ['etat', 'ui', 'coque', 'blocs', 'pages'].some((d) => x.startsWith(join(SRC, d))))) {
  // tout texte qui a la forme d'un chemin : `/devices/${enc(d.id)}/timer`, '/access'…  Une expression vaut « :x »
  for (const [, , t] of readFileSync(f, 'utf8').matchAll(/(['"`])((?:\/api)?\/[a-z0-9-]+(?:(?!\1)[^\n])*)\1/g)) {
    let c = t.replace(/^\/api/, ''), avant;
    do { avant = c; c = c.replace(/\$\{[^${}]*\}/g, ':x'); } while (c !== avant);
    vus.add(c.replace(/\?.*$/, '').replace(/:x$/, (m, i) => (c[i - 1] === '/' || c[i - 1] === '.' ? m : '')).replace(/\/$/, ''));
  }
}
const forme = (r) => new RegExp(`^${r.replace(/[.]/g, '\\.').replace(/:x/g, '(?::x|[a-z0-9.-]+)')}$`);
const attendues = readFileSync(join(ICI, 'outils/routes-attendues.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => { const [m, r, g] = l.split(/\s+/); return { m, r, g }; });
const liste = attendues.filter((x) => !groupe || x.g === groupe), manque = liste.filter((x) => ![...vus].some((v) => v === x.r || forme(x.r).test(v)));
for (const x of manque) console.log(`ÉCHEC ${x.m} ${x.r} (${x.g}) : plus aucun écran ne s'en sert`);
console.log(`${liste.length - manque.length} routes sur ${liste.length} encore utilisées${groupe ? ` (${groupe})` : ''}`);
process.exit(manque.length ? 1 : 0);
