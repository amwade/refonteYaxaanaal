// Fidélité à la maquette : feuille de style reprise mot pour mot, mêmes menus, mêmes sous-menus, mêmes niveaux d'accès, mêmes icônes.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONES } from '../src/ui/icones.js';

const ICI = dirname(fileURLToPath(import.meta.url)), lire = (f) => readFileSync(join(ICI, f), 'utf8');
let ko = 0; const check = (nom, ok, d = '') => { if (!ok) ko++; console.log(`${ok ? 'OK ' : 'ÉCHEC'} ${nom}${ok ? '' : ` ${JSON.stringify(d).slice(0, 400)}`}`); };
const ref = lire('../../Yaxaanaal_V8/reference/index.html'), css = /<style>([\s\S]*?)<\/style>/.exec(ref)[1], ici = lire('../src/styles/maquette.css');
// Règles « sélecteur{corps} », avec leur @media, sans le bandeau de démonstration
function regles(t, media = '') {
  const out = []; let i = 0; t = t.replace(/\/\*[\s\S]*?\*\//g, '');
  while (i < t.length) { const o = t.indexOf('{', i); if (o < 0) break; const s = t.slice(i, o).trim(); let n = 1, j = o + 1; while (n) { if (t[j] === '{') n++; else if (t[j] === '}') n--; j++; } const c = t.slice(o + 1, j - 1);
    if (s.startsWith('@')) out.push(...regles(c, s.replace(/\s/g, ''))); else { const sel = s.split(',').map((x) => x.trim()).filter((x) => !/^\.(studio|studio-brand|studio-status|choices|choice)\b/.test(x)).join(','); if (sel) out.push(`${media} ${sel}{${c.trim().replace(/calc\(100vh - 66px\)/g, '100vh').replace(/top:66px/g, 'top:0')}}`); } i = j; }
  return out;
}
const a = regles(css), b = regles(ici);
check(`feuille de style : ${a.length} règles de la maquette, dans le même ordre`, a.length === b.length && a.every((r, i) => r === b[i]), a.filter((r, i) => r !== b[i]).slice(0, 3));
const js = (nom) => new Function(`return ${new RegExp(`const ${nom}=([\\s\\S]*?)\\n(?=const |let |function )`).exec(ref)[1].trim().replace(/;$/, '')}`)();
const nav = lire('../src/coque/navigation.js'), val = (nom) => new Function(`return ${new RegExp(`const ${nom} = ([\\s\\S]*?);\\n`).exec(nav)[1]}`)();
// « Jumeau numérique » (twins) : section de Domotique propre à la pièce choisie (26 déc. 2026), absente de la maquette ; jamais dans le menu
check('dix menus : mêmes identifiants, icônes, libellés et ordre', JSON.stringify(js('menus')) === JSON.stringify(val('MENUS')), js('menus'));
const sous = val('SOUS_MENUS');
check('sous-menus : mêmes libellés et même ordre, Jumeau numérique en plus', JSON.stringify(js('submenus')) === JSON.stringify({ ...sous, devices: sous.devices.filter(([id]) => id !== 'twins') }), js('submenus'));
check('Jumeau numérique : entre Capteurs et Horaires et plannings', sous.devices.map(([id]) => id).join() === 'devices,sensors,twins,schedules', sous.devices);
const parcours = new Function(`return ${/const parcours=(\{[\s\S]*?\n\})/.exec(ref)[1]}`)(), niveaux = val('NIVEAU');
check('niveaux d\'accès des 31 pages', Object.keys(parcours).every((k) => parcours[k][0] === niveaux[k]) && Object.keys(niveaux).filter((k) => k !== 'twins').length === Object.keys(parcours).length, Object.keys(parcours).filter((k) => parcours[k][0] !== niveaux[k]));
const icons = new Function(`return ${/const icons=(\{[\s\S]*?\});\s*\nconst ico=/.exec(ref)[1]}`)();
const plat = (l) => l.map(([t, at]) => `<${t} ${Object.entries(at).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
check(`${Object.keys(icons).length} icônes de la maquette, tracés identiques`, Object.entries(icons).every(([k, v]) => ICONES[k] && plat(ICONES[k]) === v), Object.keys(icons).filter((k) => plat(ICONES[k] || []) !== icons[k]));
process.exit(ko ? 1 : 0);
