// Jumeaux numériques avec PostgreSQL et S3 (hors de tests/lancer.mjs : il demande les deux services).
//   YAX_STOCKAGE_ESSAIS=<stockage.json d'essai> node tests/base/jumeaux.mjs <dossier neuf>
// Base et compartiment réservés aux essais. Pièce de synthèse : écriture, relecture après redémarrage, suppression, migration aller et retour.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paquet, piece } from '../outils/piece.mjs';

const require = createRequire(import.meta.url), P = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), DIR = resolve(process.argv[2]), DATA = join(DIR, 'data'), CONFIG = join(DIR, 'config.json');
const reglage = JSON.parse(readFileSync(process.env.YAX_STOCKAGE_ESSAIS, 'utf8'));
if (!/essais/.test(reglage.postgres.database)) throw new Error('La base d’essai doit contenir « essais » dans son nom');
if (process.argv[3] !== 'suite') {
  let ok = 0, ko = 0;
  const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };
  const env = { ...process.env, YAX_CONFIG: CONFIG, YAX_STOCKAGE: process.env.YAX_STOCKAGE_ESSAIS };
  const etape = (n, e = env) => { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), DIR, 'suite', n], { env: e, encoding: 'utf8' }); const m = r.stdout.match(/RESULTAT (.*)/); if (!m) throw new Error(`${n} : ${r.stdout}${r.stderr}`); return JSON.parse(m[1]); };
  const migrer = (q) => spawnSync(process.execPath, [join(P, 'tools/migration-jumeaux.js'), q], { env, encoding: 'utf8' });
  mkdirSync(DATA, { recursive: true }); writeFileSync(CONFIG, '{"siteName":"Essai"}');
  // 1. Tout en fichiers, puis passage en base
  const { YAX_STOCKAGE: _sans, ...fichiers } = env, a = etape('creer', fichiers), glb = () => readdirSync(join(DATA, 'jumeaux', a.id, 'v1')).sort().join();
  check('mode fichiers : pièce importée sur le disque', glb() === 'amenage.glb,scan.glb,source.glb', glb());
  let r = etape('lire'); check('passage en base : fiche importée, fichiers encore lus sur le disque', r.nom === 'Pièce' && r.scan === a.scan && r.photo === a.photo && r.marks === 3, r);
  r = migrer('aller'); check('migration aller : tout copié et relu, disque intact', r.status === 0 && /7 fichiers copiés/.test(r.stdout) && glb().split(',').length === 3, r.stdout + r.stderr);
  r = migrer('aller'); check('relancée : rien de plus à copier', r.status === 0 && /0 fichier copié/.test(r.stdout), r.stdout);
  renameSync(join(DATA, 'jumeaux'), join(DATA, 'mis-de-cote')); rmSync(join(DATA, 'jumeaux.json'));
  r = etape('lire'); check('sans les fichiers du disque : tout revient de la base', r.scan === a.scan && r.photo === a.photo && r.amenage === a.amenage, r);
  // 2. Travail en base
  r = etape('versions'); check('nouvelle version et suppression en base : rien d’écrit sur le disque', r.versions === 1 && r.objets === r.attendus && !existsSync(join(DATA, 'jumeaux')), r);
  // 3. Retour aux fichiers
  r = migrer('retour'); check('migration retour : fichiers et fiches sur le disque, privés', r.status === 0 && existsSync(join(DATA, 'jumeaux.json')) && (statSync(join(DATA, 'jumeaux.json')).mode & 0o77) === 0, r.stdout + r.stderr);
  r = etape('lire', fichiers); check('retour au mode fichiers : même pièce', r.nom === 'Pièce' && r.photo === a.photo && r.amenage, r);
  r = etape('reposer'); check('objets perdus : le paquet d’origine les remet, sans deuxième pièce', r.vide === 0 && r.remis === 7 && r.tout, r);
  r = etape('retirer'); check('pièce supprimée : plus aucun objet en base', r.objets === 0, r);
  console.log(`\n${ok} OK, ${ko} échec(s)`); process.exitCode = ko ? 1 : 0;
} else {
  const depot = require('../../core/repository/stockage'), { Twins } = require('../../modules/jumeau/service/jumeaux'), sha = (b) => require('crypto').createHash('sha256').update(b).digest('hex');
  await depot.ouvrir(CONFIG);
  const sites = { multi: false, check: () => null, name: (s) => s }, tw = new Twins({ file: join(DATA, 'jumeaux.json'), dir: join(DATA, 'jumeaux'), sites, device: () => null, logEvent() {} });
  const etat = async (t) => ({ id: t.id, nom: t.name, marks: t.marks.length, scan: sha((await tw.modelFile(t, 1)).data), amenage: sha((await tw.modelFile(t, 1, 'furnished')).data), photo: sha(await tw.read(tw.at(t, 'photos', `${t.photos[0].id}.jpg`))) });
  const objets = async () => (await depot.objetsDeLaBase().objets('data/jumeaux')).length, quoi = process.argv[4];
  let out;
  if (quoi === 'creer') out = await etat((await tw.importPackage(tw.readPackage(paquet({ nom: 'Pièce' })), { name: 'Pièce' }, 'Essai')).twin);
  if (quoi === 'lire') out = await etat(tw.items[0]);
  if (quoi === 'versions') { const t = tw.items[0]; await tw.replace(t, piece({ solBon: true }), '260202-1000', 'Essai'); const entre = await objets(); tw.use(t, 1, 'Essai'); await tw.dropVersion(t, 2, 'Essai'); out = { versions: t.versions.length, objets: await objets(), attendus: entre - 2 }; }
  // Objets perdus (nouveau stockage S3, même base) : le paquet d'origine les remet
  if (quoi === 'reposer') { const t = tw.items[0], avant = await etat(t), n = await objets(); await depot.supprimerObjets(join(DATA, 'jumeaux', t.id)); const vide = await objets(), r = await tw.importPackage(tw.readPackage(paquet({ nom: 'Pièce' })), { name: 'Pièce' }, 'Essai'); out = { vide, remis: r.restored, tout: await objets() === n && JSON.stringify(await etat(t)) === JSON.stringify(avant) }; }
  if (quoi === 'retirer') { await tw.remove(tw.items[0], 'Essai'); out = { objets: await objets() }; }
  console.log(`RESULTAT ${JSON.stringify(out)}`);
  depot.fermer(() => process.exit());
}
