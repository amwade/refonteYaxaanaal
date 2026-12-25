'use strict';
// Seul accès aux données. Sans « stockage.json », ce sont les fichiers d'origine. Avec lui, les mêmes chemins désignent des
// lignes PostgreSQL et des objets S3 : les services ne changent pas.
// Restent toujours en fichiers : clés (biométrie, autorité HTTPS), code de mise en service, réglage de go2rtc, sauvegardes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeAtomic } = require('./fichiers');

let base = null, racine = null, restauration;
const miroir = process.env.YAX_STOCKAGE_MIROIR === '1'; // essais seulement : écrit aussi les fichiers, relus par les essais

const JAMAIS = /^data\/(acces\/cle\.bin|tls\/|mise-en-service\.json|go2rtc\.json|sauvegarde\.json|restauration|avant-restauration-|stockage\.id|\.gitkeep)|\.(tmp|gz|yaxsave)$/;
// Chemin géré par la base (ex. « data/events.jsonl »), ou null : le fichier reste un fichier
function cle(f) {
  if (!base) return null;
  const abs = path.resolve(f);
  if (abs === racine.config) return 'config.json';
  const rel = path.relative(racine.data, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const c = `data/${rel.split(path.sep).join('/')}`;
  if (JAMAIS.test(c)) return null;
  return /\.jsonl?$/.test(c) || c.startsWith('data/acces/biometrie') ? c : null;
}
const absent = (f) => Object.assign(new Error(`ENOENT: ${f}`), { code: 'ENOENT' });
const octetsDe = (x) => x.octets || Buffer.from(x.lignes ? x.lignes.map((l) => `${l}\n`).join('') : x.texte);

function lire(f, encodage) {
  const c = cle(f);
  if (!c) return fs.readFileSync(f, encodage);
  const x = base.fichiers.get(c);
  if (!x) throw absent(f);
  const b = octetsDe(x);
  return encodage ? b.toString(encodage) : Buffer.from(b);
}
function lireLignes(f) {
  const out = [];
  for (const l of lire(f, 'utf8').split('\n')) { if (!l) continue; try { out.push(JSON.parse(l)); } catch { /* ligne coupée */ } }
  return out;
}
function existe(f) { const c = cle(f); return c ? base.fichiers.has(c) : fs.existsSync(f); }
function ecrire(f, donnees, opts) {
  const c = cle(f);
  if (!c) return writeAtomic(f, donnees, opts);
  base.ecrire(c, donnees);
  if (miroir) writeAtomic(f, donnees, opts);
}
function ajouter(f, donnees, opts) {
  const c = cle(f);
  if (!c) return fs.appendFileSync(f, donnees, opts);
  base.ajouter(c, donnees);
  if (miroir) fs.appendFileSync(f, donnees, opts);
}
function supprimer(f, opts = { recursive: true, force: true }) {
  if (base) {
    const abs = path.resolve(f), rel = path.relative(racine.data, abs);
    if (rel && !rel.startsWith('..')) base.supprimer(`data/${rel.split(path.sep).join('/')}`);
  }
  fs.rmSync(f, opts);
}

// ---------- Fichiers privés volumineux (modèles 3D et photos des pièces) ----------
// Hors de la mémoire, à la différence du reste : lus à la demande, écrits avant la fiche qui les cite. En mode base ils vont dans S3 ;
// un fichier encore sur le disque (avant « tools/migration-jumeaux.js aller ») reste lisible.
const cleObjet = (f) => { if (!base) return null; const rel = path.relative(racine.data, path.resolve(f)); return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? `data/${rel.split(path.sep).join('/')}` : null; };
async function ecrireObjet(f, donnees, opts) {
  const c = cleObjet(f);
  if (c) return base.ecrireObjet(c, donnees);
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  writeAtomic(f, donnees, opts);
}
async function lireObjet(f) {
  const c = cleObjet(f), x = c ? await base.lireObjet(c) : null;
  return x || fs.promises.readFile(f);
}
// Un fichier ou un dossier entier
async function supprimerObjets(f) {
  const c = cleObjet(f);
  if (c) await base.supprimerObjets(c);
  await fs.promises.rm(f, { recursive: true, force: true });
}

// ---------- ouverture, import, restauration ----------
function reglages(configPath) {
  const f = process.env.YAX_STOCKAGE || path.join(path.dirname(configPath), 'stockage.json');
  if (!fs.existsSync(f)) {
    if (process.env.YAX_STOCKAGE) throw new Error(`Réglage de stockage introuvable : ${f}`);
    return null;
  }
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  const secret = (p) => fs.readFileSync(path.resolve(path.dirname(f), p), 'utf8').trim();
  const { passwordFile, ...pg } = r.postgres;
  const { accessKeyFile, secretKeyFile, ...s3 } = r.s3;
  return { postgres: { ...pg, password: secret(passwordFile) }, s3: { ...s3, accessKey: secret(accessKeyFile), secretKey: secret(secretKeyFile) } };
}

// Tous les fichiers gérés présents sur le disque (import)
function surDisque() {
  const out = fs.existsSync(racine.config) ? [racine.config] : [];
  const parcourir = (d) => {
    for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!/^(avant-restauration-|restauration-echec-|tls$)/.test(e.name)) parcourir(p); }
      else if (e.isFile() && cle(p)) out.push(p);
    }
  };
  parcourir(racine.data);
  return out;
}
async function importer() {
  const fichiers = surDisque().map((f) => [cle(f), fs.readFileSync(f)]);
  await base.vider();
  for (const [c, octets] of fichiers) base.ecrire(c, c.startsWith('data/acces/biometrie') ? octets : octets.toString('utf8'));
  await base.marquer();
  try { fs.chmodSync(racine.config, 0o600); } catch { /* Windows, ou fichier absent */ } // il garde les mots de passe
  return fichiers.length;
}
// Contenu de la base, sous la forme des fichiers d'origine (sauvegarde)
function instantane() {
  return base ? [...base.fichiers].filter(([c]) => c !== 'config.json').map(([c, x]) => ({ path: c, data: Buffer.from(octetsDe(x)) })) : [];
}
// Réécrit les fichiers à partir de la base (avant une restauration, ou pour revenir au mode fichiers)
function materialiser() {
  if (!base) return;
  for (const [c, x] of base.fichiers) {
    const dest = c === 'config.json' ? racine.config : path.join(racine.data, c.slice(5));
    fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
    writeAtomic(dest, octetsDe(x), { mode: 0o600 });
  }
}

async function ouvrir(configPath) {
  const r = reglages(configPath);
  if (!r) return;
  let config = {};
  try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch { /* configuration seulement en base */ }
  racine = { config: path.resolve(configPath), data: path.resolve(path.dirname(configPath), config.dataDir || 'data') };
  fs.mkdirSync(racine.data, { recursive: true });
  const idFile = path.join(racine.data, 'stockage.id');
  if (!fs.existsSync(idFile)) writeAtomic(idFile, crypto.randomUUID(), { mode: 0o600 });
  const { Base } = require('./base');
  base = new Base(r, fs.readFileSync(idFile, 'utf8').trim());
  if (await joindre()) await base.charger();
  else console.log(`Base de données : ${await importer()} fichiers importés (les fichiers d'origine sont gardés)`);
}

// Au démarrage du PC, la base peut répondre après la passerelle : un essai toutes les 2 s pendant 1 min
async function joindre() {
  for (let essai = 1; ; essai++) {
    try { return await base.ouvrir(); } catch (e) {
      if (essai >= 30) throw e;
      if (essai === 1) console.log(`Base de données : en attente (${e.message})`);
      await new Promise((ok) => setTimeout(ok, 2000));
    }
  }
}

// pret() est appelé tout de suite en mode fichiers, après le chargement en mode base
function initialiser(configPath, pret) {
  if (!reglages(configPath)) return pret();
  return ouvrir(configPath).then(async () => {
    const { applyPending, PENDING } = require('../../modules/systeme/service/sauvegarde');
    if (fs.existsSync(path.join(racine.data, PENDING))) {
      materialiser();
      try { restauration = applyPending({ configPath: racine.config, dataDir: racine.data }); }
      catch (e) { restauration = { ok: false, error: e.message }; }
      await importer();
    }
    pret();
  }).catch((e) => { console.error(`Base de données indisponible : ${e.message}`); process.exit(1); });
}

// Attend les écritures en cours (10 s au plus) avant d'arrêter le processus
let fermeture = false;
function fermer(fin) {
  if (!base) return fin();
  if (fermeture) return undefined;
  fermeture = true;
  const limite = setTimeout(fin, 10000);
  base.fermer().catch((e) => console.error(e.message)).finally(() => { clearTimeout(limite); fin(); });
  return undefined;
}

module.exports = { lire, lireLignes, existe, ecrire, ajouter, supprimer, ecrireObjet, lireObjet, supprimerObjets, initialiser, ouvrir, fermer, instantane, materialiser, importer,
  etat: () => ({ enBase: Boolean(base), enAttente: base ? base.enAttente : 0 }),
  restaurationFaite: () => restauration, enBase: () => Boolean(base), gere: (f) => Boolean(cle(f)),
  objetsDeLaBase: () => base, dossier: () => racine?.data }; // tools/migration-jumeaux.js
