#!/usr/bin/env node
// Contrastes des couleurs de Yaxaanaal (WCAG 2.1), sans dépendance.
//   node contraste.mjs '#0A7F97' '#FFFFFF'        rapport de contraste de deux couleurs
//   node contraste.mjs --css frontend/src/styles/maquette.css   textes et accent sur les fonds, dans les trois interfaces
// Seuil : 4,5:1 pour du texte (3:1 pour un grand titre ou une icône seule). Code de sortie 1 si un couple est sous 4,5.
import { readFileSync } from 'node:fs';

const hex = (h) => { const m = String(h).trim().replace('#', ''); const f = m.length === 3 ? m.split('').map((c) => c + c).join('') : m; if (!/^[0-9a-f]{6}$/i.test(f)) throw new Error(`Couleur non lue : ${h}`); return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255); };
const lum = (c) => { const [r, g, b] = hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const fmt = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

const args = process.argv.slice(2);
if (args[0] !== '--css') {
  if (args.length !== 2) { console.error("Usage : node contraste.mjs '#texte' '#fond'  |  node contraste.mjs --css frontend/src/styles/maquette.css"); process.exit(1); }
  const r = ratio(args[0], args[1]);
  console.log(`${args[0]} sur ${args[1]} : ${fmt(r)}:1 ${r >= 4.5 ? '(texte OK)' : r >= 3 ? '(grand titre ou icône seulement)' : '(insuffisant)'}`);
  process.exit(r >= 4.5 ? 0 : 1);
}

const css = readFileSync(args[1] || 'frontend/src/styles/maquette.css', 'utf8');
const block = (sel) => { const i = css.indexOf(sel); if (i < 0) throw new Error(`Bloc absent : ${sel}`); const body = css.slice(i + sel.length, css.indexOf('}', i)); return Object.fromEntries([...body.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\b/g)].map((m) => [m[1], m[2]])); };
const nexus = block('\n.shell{');
const themes = { 'Nexus': nexus, 'Connect Home': { ...nexus, ...block('\n.shell.home{') }, 'Control Center': { ...nexus, ...block('\n.shell.business{') } };
const PAIRS = ['text', 'muted', 'accent'].flatMap((t) => ['bg', 'panel', 'panel2'].map((b) => [t, b]));
let low = 0;
for (const [name, v] of Object.entries(themes)) {
  console.log(`Interface ${name}`);
  for (const [t, b] of PAIRS) {
    if (!v[t] || !v[b]) continue;
    const r = ratio(v[t], v[b]);
    if (r < 4.5) low++;
    console.log(`  ${r < 4.5 ? '!!' : 'ok'} --${t} (${v[t]}) sur --${b} (${v[b]}) : ${fmt(r)}:1`);
  }
}
console.log(low ? `\n${low} couple(s) sous 4,5:1` : '\nTous les couples tiennent 4,5:1');
process.exit(low ? 1 : 0);
