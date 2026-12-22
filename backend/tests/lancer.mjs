#!/usr/bin/env node
// Essais de la passerelle, sur le PC de développement comme dans l'intégration continue (GitHub Actions).
//   syntaxe  tous les scripts du projet (node --check), les scripts shell (bash -n) et les fichiers JSON
//   unite    tests/unite/*.mjs, sans réseau
//   api      tests/api/*.mjs sur un banc neuf (banc.mjs) : simulateurs et passerelle de test sur 127.0.0.1,
//            jamais la vraie passerelle (ports 3000 et 3443) ni les vrais appareils
// Usage : node tests/lancer.mjs [syntaxe] [unite] [api]   (les trois par défaut ; Node 22 ou plus)
// BANC_DOSSIER : dossier du banc (dossier temporaire par défaut, effacé si tout passe, gardé sinon pour ses journaux).
// BANC_PORT, BANC_HTTPS, BANC_SIMS : voir banc.mjs.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = dirname(dirname(fileURLToPath(import.meta.url)));
const BANC = join(RACINE, '..', '.claude', 'skills', 'yaxaanaal-banc-essai', 'scripts', 'banc.mjs');
const IGNORES = new Set(['.git', 'node_modules', 'data', 'bin', join('..', 'frontend', 'pages', 'vendor'), join('..', 'frontend', 'dist'), join('..', 'frontend', 'dist-essai')]);
const ETAPES = { syntaxe, unite, api };
const demandees = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ETAPES);
const echecs = [];

const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: RACINE, encoding: 'utf8', ...opts });
const node = (args, opts) => run(process.execPath, args, opts);

function fichiers(dir, garder, out = []) {
  for (const e of readdirSync(join(RACINE, dir), { withFileTypes: true })) {
    const p = dir === '.' ? e.name : join(dir, e.name);
    if (e.isDirectory()) { if (!IGNORES.has(p) && e.name !== 'node_modules') fichiers(p, garder, out); } else if (garder(e.name, p)) out.push(p);
  }
  return out.sort();
}

function syntaxe() {
  const js = [...fichiers('.', (n) => /\.m?js$/.test(n)), ...fichiers(join('..', 'frontend'), (n) => /\.m?js$/.test(n)), ...fichiers(join('..', '.claude'), (n) => /\.m?js$/.test(n))];
  const sh = [...fichiers('.', (n) => n.endsWith('.sh')), ...fichiers(join('..', 'deploiement'), (n) => n.endsWith('.sh')), ...fichiers(join('..', '.claude'), (n) => n.endsWith('.sh'))];
  // config.json n'est pas dans le dépôt (secrets) : on ne lit que les fichiers qui y sont
  const json = fichiers('.', (n, p) => n.endsWith('.json') && p !== 'config.json');
  let ko = 0;
  for (const f of js) {
    const r = node(['--check', f]);
    if (r.status) { ko++; echecs.push(`syntaxe ${f}`); console.log(`ÉCHEC syntaxe ${f}\n${r.stderr}`); }
  }
  for (const f of sh) {
    const r = run('bash', ['-n', f]);
    if (r.status) { ko++; echecs.push(`syntaxe ${f}`); console.log(`ÉCHEC syntaxe ${f}\n${r.stderr}`); }
  }
  for (const f of json) {
    try { JSON.parse(readFileSync(join(RACINE, f), 'utf8')); } catch (e) { ko++; echecs.push(`JSON ${f}`); console.log(`ÉCHEC JSON ${f} : ${e.message}`); }
  }
  console.log(`Syntaxe : ${js.length} scripts JS, ${sh.length} scripts shell, ${json.length} fichiers JSON, ${ko} échec(s)`);
}

function unite() {
  for (const f of fichiers(join('tests', 'unite'), (n) => n.endsWith('.mjs'))) {
    console.log(`\n== ${f}`);
    const r = node([f], { stdio: 'inherit', timeout: 60000 });
    if (r.status !== 0) echecs.push(`unité ${f}${r.error ? ` (${r.error.code})` : ''}`);
  }
}

function api() {
  const dir = process.env.BANC_DOSSIER || mkdtempSync(join(tmpdir(), 'yax-banc-'));
  const url = `http://127.0.0.1:${process.env.BANC_PORT || 3001}`;
  const essais = fichiers(join('tests', 'api'), (n) => n.endsWith('.mjs') && n !== 'outils.mjs')
    // le contrat d'abord : sa référence a été prise sur un banc neuf
    .sort((a, b) => b.endsWith('contrat.mjs') - a.endsWith('contrat.mjs'));
  console.log(`\n== banc d'essai (${dir})`);
  // Reconnaissance : un faux moteur, piloté par les images de la caméra simulée (tests/outils/moteur-essai.mjs)
  const env = { ...process.env, YAX_IA_ESSAI: join(RACINE, 'tests', 'outils', 'moteur-essai.mjs') };
  if (node([BANC, 'demarrer', dir], { stdio: 'inherit', env }).status !== 0) {
    echecs.push('banc : démarrage');
    node([BANC, 'arreter', dir], { stdio: 'inherit' });
    console.log(`Journaux du banc : ${dir}`);
    return;
  }
  try {
    for (const f of essais) {
      console.log(`\n== ${f}`);
      const r = node([f], { stdio: 'inherit', timeout: 300000, env: { ...process.env, BANC_URL: url } });
      if (r.status !== 0) echecs.push(`API ${f}${r.error ? ` (${r.error.code})` : ''}`);
    }
  } finally {
    if (node([BANC, 'arreter', dir], { stdio: 'inherit' }).status !== 0) echecs.push('banc : arrêt');
  }
  if (echecs.length || process.env.BANC_DOSSIER) console.log(`Journaux du banc : ${dir}`);
  else rmSync(dir, { recursive: true, force: true });
}

for (const e of demandees) {
  if (!ETAPES[e]) { console.error(`Étape inconnue : ${e} (syntaxe, unite ou api)`); process.exit(2); }
  ETAPES[e]();
}
console.log(echecs.length ? `\nÉCHEC : ${echecs.join(' · ')}` : '\nTous les essais sont passés.');
process.exit(echecs.length ? 1 : 0);
