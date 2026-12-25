'use strict';
// Pilote PostgreSQL + S3 : tout est lu au démarrage et gardé en mémoire (les services lisent sans attendre), les écritures
// partent dans l'ordre, une transaction chacune, et sont retentées tant que la base ne répond pas.
const { Pool } = require('pg');
const { S3 } = require('./s3');
const { cible, dureeMs, CREATION, TABLES_LISTE, TABLES_LIGNES, TABLES_DOCUMENT } = require('./schema');

const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const horodatage = (ligne) => { try { const t = JSON.parse(ligne).ts; return Number.isFinite(t) ? new Date(t) : null; } catch { return undefined; } };

class Base {
  constructor({ postgres, s3 }, espace) {
    this.espace = espace;
    this.pool = new Pool({ ...postgres, max: 4, connectionTimeoutMillis: 10000 });
    this.pool.on('error', (e) => console.error(`PostgreSQL : ${e.message}`));
    this.s3 = new S3(s3);
    this.fichiers = new Map(); // chemin → { texte } | { lignes } | { octets }
    this.ecrites = new Map(); // table de liste → contenu déjà en base
    this.retentionMs = 31 * 86400000;
    this.file = Promise.resolve();
    this.enAttente = 0;
  }

  async ouvrir() {
    const c = await this.pool.connect();
    try {
      await c.query('SELECT pg_advisory_lock(727001)'); // deux passerelles ne créent pas les tables en même temps
      for (const q of CREATION) await c.query(q);
      await c.query('SELECT pg_advisory_unlock(727001)');
    } finally { c.release(); }
    await this.s3.creerCompartiment();
    return (await this.pool.query('SELECT 1 FROM sites.espaces WHERE espace = $1', [this.espace])).rowCount > 0;
  }

  async charger() {
    const e = [this.espace];
    const listes = new Map();
    for (const t of TABLES_LISTE) {
      const r = await this.pool.query(`SELECT donnees::text AS d FROM ${t} WHERE espace = $1 ORDER BY position`, e);
      listes.set(t, r.rows.map((x) => JSON.parse(x.d)));
    }
    for (const t of TABLES_DOCUMENT) {
      const r = await this.pool.query(`SELECT chemin, contenu::text AS d FROM ${t} WHERE espace = $1`, e);
      for (const { chemin, d } of r.rows) {
        const doc = JSON.parse(d);
        for (const [cle, table] of Object.entries(cible(chemin).listes || {})) if (cle in doc) doc[cle] = listes.get(table);
        this.fichiers.set(chemin, { texte: JSON.stringify(doc, null, 2) });
      }
    }
    if (listes.get('acces.personnes').length) this.fichiers.set('data/acces/utilisateurs.json', { texte: JSON.stringify(listes.get('acces.personnes'), null, 1) });
    // Mesures : la base garde tout, la mémoire seulement la durée que la passerelle utilise
    const config = JSON.parse(this.fichiers.get('config.json')?.texte || '{}');
    this.retentionMs = ((config.retentionDays || 30) + 1) * 86400000;
    const lignes = (r) => {
      for (const { chemin, d } of r.rows) {
        if (!this.fichiers.has(chemin)) this.fichiers.set(chemin, { lignes: [] });
        this.fichiers.get(chemin).lignes.push(d);
      }
    };
    for (const t of TABLES_LIGNES) {
      if (!t.startsWith('mesures.')) { lignes(await this.pool.query(`SELECT chemin, donnees::text AS d FROM ${t} WHERE espace = $1 ORDER BY chemin, n`, e)); continue; }
      const chemins = (await this.pool.query(`SELECT DISTINCT chemin FROM ${t} WHERE espace = $1`, e)).rows;
      for (const { chemin } of chemins) {
        lignes(await this.pool.query(`SELECT chemin, donnees::text AS d FROM ${t} WHERE espace = $1 AND chemin = $2 AND ts >= $3 ORDER BY n`,
          [this.espace, chemin, new Date(Date.now() - dureeMs(chemin, this.retentionMs))]));
      }
    }
    for (const { chemin } of (await this.pool.query('SELECT chemin FROM acces.fichiers WHERE espace = $1', e)).rows) {
      this.fichiers.set(chemin, { octets: await this.s3.lire(`${this.espace}/${chemin}`) });
    }
  }

  // ---------- écritures (ordre gardé) ----------
  ajouterOperation(operation) {
    this.enAttente += 1;
    this.file = this.file.then(async () => {
      for (let pause = 500; ; pause = Math.min(pause * 2, 30000)) {
        try { await operation(); break; } catch (e) {
          console.error(`Base de données : écriture en attente (${e.message})`);
          await attendre(pause);
        }
      }
      this.enAttente -= 1;
    });
    return this.file;
  }

  async transaction(travail) {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await travail(c);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally { c.release(); }
  }

  async remplacerListe(c, table, elements) {
    const textes = elements.map((x) => JSON.stringify(x)), empreinte = textes.join('\n');
    if (this.ecrites.get(table) === empreinte) return null;
    await c.query(`DELETE FROM ${table} WHERE espace = $1`, [this.espace]);
    if (textes.length) {
      await c.query(`INSERT INTO ${table} (espace, position, id, donnees) SELECT $1, o - 1, i, d::json FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS u(d, i, o)`,
        [this.espace, textes, elements.map((x) => (x?.id ?? x?.username ?? null) && String(x.id ?? x.username))]);
    }
    return () => this.ecrites.set(table, empreinte);
  }

  async insererLignes(c, table, chemin, lignes) {
    const bonnes = lignes.map((l) => ({ l, t: horodatage(l) })).filter((x) => x.t !== undefined); // ligne abîmée : ignorée
    if (!bonnes.length) return;
    await c.query(`INSERT INTO ${table} (espace, chemin, ts, donnees) SELECT $1, $2, t, d::json FROM unnest($3::timestamptz[], $4::text[]) WITH ORDINALITY AS u(t, d, o) ORDER BY o`,
      [this.espace, chemin, bonnes.map((x) => x.t), bonnes.map((x) => x.l)]);
  }

  ecrire(chemin, donnees) {
    const c0 = cible(chemin);
    if (c0.sorte === 'objet') {
      const octets = Buffer.from(donnees);
      this.fichiers.set(chemin, { octets });
      return this.ajouterOperation(async () => {
        await this.s3.ecrire(`${this.espace}/${chemin}`, octets);
        await this.pool.query('INSERT INTO acces.fichiers (espace, chemin, taille) VALUES ($1, $2, $3) ON CONFLICT (espace, chemin) DO UPDATE SET taille = excluded.taille', [this.espace, chemin, octets.length]);
      });
    }
    const texte = String(donnees);
    if (c0.sorte === 'lignes') {
      const lignes = texte.split('\n').filter(Boolean);
      this.fichiers.set(chemin, { lignes: [...lignes] });
      return this.ajouterOperation(() => this.transaction(async (c) => {
        await c.query(`DELETE FROM ${c0.table} WHERE espace = $1 AND chemin = $2`, [this.espace, chemin]);
        await this.insererLignes(c, c0.table, chemin, lignes);
      }));
    }
    this.fichiers.set(chemin, { texte });
    let valeur;
    try { valeur = JSON.parse(texte); } catch { console.error(`Base de données : ${chemin} illisible, non enregistré`); return this.file; }
    return this.ajouterOperation(async () => {
      const suites = [];
      await this.transaction(async (c) => {
        suites.length = 0;
        if (c0.sorte === 'liste') { suites.push(await this.remplacerListe(c, c0.table, valeur)); return; }
        const reste = Array.isArray(valeur) ? valeur : { ...valeur };
        for (const [cle, table] of Object.entries(c0.listes)) {
          if (!Array.isArray(valeur[cle])) continue;
          suites.push(await this.remplacerListe(c, table, valeur[cle]));
          reste[cle] = null; // la place du champ est gardée, les éléments sont dans leur table
        }
        await c.query(`INSERT INTO ${c0.schema}.documents (espace, chemin, contenu) VALUES ($1, $2, $3::json)
          ON CONFLICT (espace, chemin) DO UPDATE SET contenu = excluded.contenu, maj = now()`, [this.espace, chemin, JSON.stringify(reste)]);
      });
      suites.forEach((s) => s?.());
    });
  }

  ajouter(chemin, donnees) {
    const c0 = cible(chemin), lignes = String(donnees).split('\n').filter(Boolean);
    if (!this.fichiers.has(chemin)) this.fichiers.set(chemin, { lignes: [] });
    const garde = this.fichiers.get(chemin).lignes;
    garde.push(...lignes);
    if (c0.table.startsWith('mesures.')) {
      const limite = Date.now() - dureeMs(chemin, this.retentionMs);
      while (garde.length && horodatage(garde[0]) < limite) garde.shift();
    }
    return this.ajouterOperation(() => this.transaction((c) => this.insererLignes(c, c0.table, chemin, lignes)));
  }

  supprimer(chemin) {
    for (const k of [...this.fichiers.keys()].filter((x) => x === chemin || x.startsWith(`${chemin}/`))) {
      const c0 = cible(k);
      this.fichiers.delete(k);
      this.ajouterOperation(async () => {
        if (c0.sorte === 'objet') { await this.s3.supprimer(`${this.espace}/${k}`); await this.pool.query('DELETE FROM acces.fichiers WHERE espace = $1 AND chemin = $2', [this.espace, k]); }
        else if (c0.sorte === 'lignes') await this.pool.query(`DELETE FROM ${c0.table} WHERE espace = $1 AND chemin = $2`, [this.espace, k]);
        else if (c0.sorte === 'document') await this.pool.query(`DELETE FROM ${c0.schema}.documents WHERE espace = $1 AND chemin = $2`, [this.espace, k]);
        else await this.pool.query(`DELETE FROM ${c0.table} WHERE espace = $1`, [this.espace]);
      });
    }
  }

  // ---------- Objets lus à la demande (jumeaux numériques) : ni en mémoire, ni dans la file ; un échec revient à qui a demandé ----------
  async ecrireObjet(chemin, octets) {
    await this.s3.ecrire(`${this.espace}/${chemin}`, octets);
    await this.pool.query('INSERT INTO jumeaux.fichiers (espace, chemin, taille) VALUES ($1, $2, $3) ON CONFLICT (espace, chemin) DO UPDATE SET taille = excluded.taille, maj = now()', [this.espace, chemin, octets.length]);
  }
  async lireObjet(chemin) {
    const connu = (await this.pool.query('SELECT 1 FROM jumeaux.fichiers WHERE espace = $1 AND chemin = $2', [this.espace, chemin])).rowCount;
    return connu ? this.s3.lire(`${this.espace}/${chemin}`) : null;
  }
  // La ligne part après l'objet : une coupure au milieu laisse de quoi recommencer, jamais un objet oublié
  async supprimerObjets(chemin) {
    for (const x of await this.objets(chemin)) {
      await this.s3.supprimer(`${this.espace}/${x.chemin}`);
      await this.pool.query('DELETE FROM jumeaux.fichiers WHERE espace = $1 AND chemin = $2', [this.espace, x.chemin]);
    }
  }
  async objets(chemin) {
    return (await this.pool.query('SELECT chemin, taille FROM jumeaux.fichiers WHERE espace = $1 AND (chemin = $2 OR starts_with(chemin, $3)) ORDER BY chemin', [this.espace, chemin, `${chemin}/`])).rows;
  }

  // Vide l'espace (import ou restauration : la base reprend le contenu des fichiers). Les modèles et photos des pièces,
  // hors du fichier de sauvegarde, restent en place : jumeaux.fichiers n'est pas vidée
  async vider() {
    await this.file;
    await this.transaction(async (c) => {
      for (const t of [...TABLES_LISTE, ...TABLES_LIGNES, ...TABLES_DOCUMENT, 'acces.fichiers', 'sites.espaces']) await c.query(`DELETE FROM ${t} WHERE espace = $1`, [this.espace]);
    });
    this.fichiers.clear(); this.ecrites.clear();
  }
  async marquer() { await this.file; await this.pool.query('INSERT INTO sites.espaces (espace) VALUES ($1) ON CONFLICT DO NOTHING', [this.espace]); }
  async fermer() { await this.file; await this.pool.end(); }
}

module.exports = { Base };
