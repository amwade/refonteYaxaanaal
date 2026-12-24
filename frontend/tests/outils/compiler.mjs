// Compile chaque composant seul (gabarit et script) : erreurs de syntaxe sans construire l'application
import { parse, compileScript } from '@vue/compiler-sfc';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
let n = 0, ko = 0;
(function lire(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { lire(p); continue; } if (!f.endsWith('.vue')) continue; n++;
  const { descriptor, errors } = parse(readFileSync(p, 'utf8'), { filename: p }); let e = [...errors];
  try { compileScript(descriptor, { id: 'x', inlineTemplate: true }); } catch (x) { e.push(x); }
  if (e.length) { ko++; console.log(p, String(e[0].message).slice(0, 200)); } } })(process.argv[2]);
console.log(`${n} composants, ${ko} en erreur`);
