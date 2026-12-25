#!/usr/bin/env node
// Démarrage complet de Yaxaanaal : dépendances, écrans, services de données, puis la passerelle.
//   node backend/demarrer.js
'use strict';
const { spawn, spawnSync, execFileSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const BACK = __dirname, FRONT = path.join(__dirname, '..', 'frontend');
const windows = process.platform === 'win32';
const lireJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const configPath = process.env.YAX_CONFIG || path.join(BACK, 'config.json');
const stockage = lireJson(process.env.YAX_STOCKAGE || path.join(path.dirname(configPath), 'stockage.json'));

const ouvert = (port, host = '127.0.0.1') => new Promise((ok) => {
  const s = net.connect({ port, host });
  const fin = (r) => { s.destroy(); ok(r); };
  s.setTimeout(800, () => fin(false)); s.once('connect', () => fin(true)); s.once('error', () => fin(false));
});
function npm(dossier, ...args) {
  const r = spawnSync(windows ? 'npm.cmd' : 'npm', args, { cwd: dossier, stdio: 'inherit', shell: windows,
    env: { ...process.env, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH}` } });
  return r.status === 0;
}
// Date du fichier le plus récent d'un dossier ou d'un fichier
const recent = (p) => {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  return st.isDirectory() ? Math.max(0, ...fs.readdirSync(p).map((n) => recent(path.join(p, n)))) : st.mtimeMs;
};

function dependances() {
  if (!stockage || fs.existsSync(path.join(BACK, 'node_modules', 'pg'))) return;
  console.log('Installation de la dépendance de la base de données…');
  if (!npm(BACK, 'ci', '--omit=dev')) { console.error('Installation impossible : vérifiez la connexion Internet, puis relancez.'); process.exit(1); }
}
function ecrans() {
  const construit = path.join(FRONT, 'dist', 'connexion.html');
  const sources = ['src', 'vite.config.js', 'vite.admin.config.js', 'admin/index.html', 'package.json', 'connexion.html', 'certificat.html', 'mural.html', 'mur-cameras.html', 'index.html', 'photo.html', 'public'].map((n) => recent(path.join(FRONT, n)));
  if (fs.existsSync(construit) && fs.existsSync(path.join(FRONT, 'dist', 'admin', 'index.html')) && fs.statSync(construit).mtimeMs >= Math.max(...sources)) return;
  console.log('Construction des écrans…');
  // Une bibliothèque ajoutée par une mise à jour manque aux anciennes dépendances : elles sont alors refaites
  const paquets = lireJson(path.join(FRONT, 'package.json')) || {}, prets = Object.keys({ ...paquets.dependencies, ...paquets.devDependencies }).every((n) => fs.existsSync(path.join(FRONT, 'node_modules', n)));
  if ((prets || npm(FRONT, 'ci')) && npm(FRONT, 'run', 'build')) return;
  console.warn(fs.existsSync(construit) ? 'Construction impossible : les écrans de la construction précédente restent servis.' : "Construction impossible : la passerelle démarre sans écrans.");
}
// Sur ce Mac, PostgreSQL et MinIO sont des services lancés à l'ouverture de session
async function services() {
  if (!stockage) return;
  const s3 = new URL(stockage.s3.endpoint);
  const liste = [['PostgreSQL', 'postgres', stockage.postgres.port || 5432, stockage.postgres.host], ['MinIO', 'minio', Number(s3.port) || 80, s3.hostname]];
  for (const [nom, service, port, host] of liste) {
    if (await ouvert(port, host)) continue;
    if (process.platform === 'darwin') {
      console.log(`Démarrage de ${nom}…`);
      try { execFileSync('launchctl', ['kickstart', `gui/${process.getuid()}/sn.yaxaanaal.${service}`], { stdio: 'ignore' }); } catch { /* signalé plus bas */ }
      for (let i = 0; i < 30 && !(await ouvert(port, host)); i++) await new Promise((ok) => setTimeout(ok, 1000));
    }
    if (!(await ouvert(port, host))) console.warn(`${nom} ne répond pas sur ${host}:${port} : la passerelle l'attendra une minute.`);
  }
}

(async () => {
  const port = Number(process.env.PORT) || lireJson(configPath)?.port || 3000;
  if (await ouvert(port)) { console.log(`La passerelle tourne déjà : http://localhost:${port}`); return; }
  if (!fs.existsSync(configPath)) { console.error(`Configuration absente : ${configPath} (modèle : backend/config.exemple.json)`); process.exit(1); }
  dependances();
  ecrans();
  await services();
  const serveur = spawn(process.execPath, ['server.js'], { cwd: BACK, stdio: 'inherit' });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => serveur.kill(signal));
  serveur.on('exit', (code) => process.exit(code ?? 0));
})();
