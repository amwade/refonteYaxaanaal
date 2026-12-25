#!/usr/bin/env node
// Modèles 3D et photos des jumeaux numériques : passage du disque au stockage de la base (PostgreSQL et S3), et retour.
//   node tools/migration-jumeaux.js etat      ce qui est sur le disque et dans la base (nombres et tailles)
//   node tools/migration-jumeaux.js aller     copie dans la base les fichiers du disque qui n'y sont pas ; le disque n'est pas modifié
//   node tools/migration-jumeaux.js retour    recopie sur le disque les fichiers et les fiches de la base ; la base n'est pas modifiée
// À lancer passerelle arrêtée. Rien n'est effacé, chaque copie est relue et comparée ; relancer reprend là où la copie s'est arrêtée.
// YAX_CONFIG et YAX_STOCKAGE : comme pour la passerelle.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const depot = require('../core/repository/stockage');
const { writeAtomic } = require('../core/repository/fichiers');

const CONFIG = process.env.YAX_CONFIG || path.join(__dirname, '..', 'config.json'), quoi = process.argv[2];
const fin = (msg, code = 1) => { console[code ? 'error' : 'log'](msg); process.exitCode = code; };
const empreinte = (b) => crypto.createHash('sha256').update(b).digest('hex');
const taille = (n) => `${(n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
const resume = (l) => `${l.length} fichier${l.length > 1 ? 's' : ''}, ${taille(l.reduce((s, x) => s + x.taille, 0))}`;

function surDisque(data) {
  const out = [], lire = (d) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const p = path.join(d, e.name); if (e.isDirectory()) lire(p); else if (e.isFile() && !e.name.endsWith('.tmp')) out.push({ chemin: `data/${path.relative(data, p).split(path.sep).join('/')}`, taille: fs.statSync(p).size, p }); } };
  lire(path.join(data, 'jumeaux'));
  return out.sort((a, b) => (a.chemin < b.chemin ? -1 : 1));
}

(async () => {
  if (!['etat', 'aller', 'retour'].includes(quoi)) return fin('Usage : node tools/migration-jumeaux.js etat|aller|retour');
  await depot.ouvrir(CONFIG);
  if (!depot.enBase()) return fin('Cette passerelle garde ses données en fichiers (pas de « stockage.json ») : rien à déplacer', quoi === 'etat' ? 0 : 1);
  const base = depot.objetsDeLaBase(), data = depot.dossier();
  const disque = surDisque(data), en = (await base.objets('data/jumeaux')).map((x) => ({ ...x, taille: Number(x.taille) })), connus = new Map(en.map((x) => [x.chemin, x]));
  console.log(`Disque : ${resume(disque)}. Base : ${resume(en)}.`);
  if (quoi === 'aller') {
    let n = 0;
    for (const f of disque) {
      if (connus.has(f.chemin)) continue;
      const octets = fs.readFileSync(f.p);
      await base.ecrireObjet(f.chemin, octets);
      const relu = await base.lireObjet(f.chemin);
      if (!relu || empreinte(relu) !== empreinte(octets)) return fin(`Copie différente de l'original : ${f.chemin}. Rien n'a été effacé, relancez la commande`);
      n += 1;
    }
    console.log(`${n} fichier${n > 1 ? 's' : ''} copié${n > 1 ? 's' : ''} dans la base et relu${n > 1 ? 's' : ''}. Les fichiers du disque sont gardés.`);
  }
  if (quoi === 'retour') {
    let n = 0;
    for (const f of en) {
      const dest = path.join(data, f.chemin.slice(5)), octets = await base.lireObjet(f.chemin);
      if (!dest.startsWith(path.join(data, 'jumeaux') + path.sep)) return fin('Chemin inattendu dans la base : arrêt');
      if (!octets) return fin(`Fichier absent du stockage S3 : ${f.chemin}`);
      if (fs.existsSync(dest) && empreinte(fs.readFileSync(dest)) === empreinte(octets)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
      writeAtomic(dest, octets, { mode: path.basename(dest) === 'source.glb' ? 0o400 : 0o600 });
      n += 1;
    }
    // Fiches (versions, repères, associations) : gardées à côté de l'ancienne copie du disque, s'il y en a une
    const fiche = path.join(data, 'jumeaux.json'), contenu = depot.existe(fiche) ? depot.lire(fiche) : null;
    if (contenu) { if (fs.existsSync(fiche) && !fs.readFileSync(fiche).equals(Buffer.from(contenu))) fs.copyFileSync(fiche, `${fiche}.avant-retour`); writeAtomic(fiche, contenu, { mode: 0o600 }); }
    console.log(`${n} fichier${n > 1 ? 's' : ''} écrit${n > 1 ? 's' : ''} sur le disque${contenu ? ', avec les fiches' : ''}. La base est inchangée.`);
  }
})().catch((e) => fin(`Arrêt : ${e.message}. Rien n'a été effacé, relancez la commande`)).finally(() => depot.fermer(() => process.exit()));
