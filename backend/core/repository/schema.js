'use strict';
// Où va chaque donnée : un schéma PostgreSQL par module, les fichiers chiffrés dans S3.
// « liste » : une ligne par élément (configuration des appareils, comptes, personnes) ; « lignes » : journaux et mesures ;
// « document » : le reste d'un module. Le type json (et non jsonb) garde l'ordre des champs tel qu'écrit.

const LISTES_CONFIG = {
  devices: 'energie.equipements', sensors: 'energie.capteurs', meters: 'energie.compteurs', links: 'energie.liaisons', cameras: 'video.cameras',
  alarms: 'alarme.centrales', accessTerminals: 'acces.terminaux', scenarios: 'alertes.scenarios', localSites: 'sites.sites_locaux'
};
const MODULE_DOCUMENT = { economies: 'energie', courant: 'energie', plannings: 'energie', notifications: 'alertes', scenarios: 'alertes', sites: 'sites' };

function cible(chemin) {
  if (chemin === 'config.json') return { sorte: 'document', schema: 'sites', listes: LISTES_CONFIG };
  if (chemin === 'data/comptes.json') return { sorte: 'document', schema: 'comptes', listes: { accounts: 'comptes.comptes' } };
  if (chemin === 'data/jumeaux.json') return { sorte: 'document', schema: 'jumeaux', listes: { items: 'jumeaux.plans' } };
  if (chemin === 'data/acces/utilisateurs.json') return { sorte: 'liste', table: 'acces.personnes' };
  if (chemin.startsWith('data/acces/biometrie/')) return { sorte: 'objet' };
  if (chemin === 'data/events.jsonl') return { sorte: 'lignes', table: 'journal.evenements' };
  if (chemin === 'data/acces/journal.jsonl') return { sorte: 'lignes', table: 'acces.passages' };
  if (chemin === 'data/detections/evenements.jsonl') return { sorte: 'lignes', table: 'video.detections' };
  if (chemin.startsWith('data/capteurs/') && chemin.endsWith('.jsonl')) return { sorte: 'lignes', table: 'mesures.capteurs' };
  if (chemin.endsWith('.jsonl')) return { sorte: 'lignes', table: 'mesures.releves' };
  if (chemin === 'data/acces/synchro.json') return { sorte: 'document', schema: 'acces', listes: {} };
  return { sorte: 'document', schema: MODULE_DOCUMENT[/^data\/(\w+)\.json$/.exec(chemin)?.[1]] || 'sites', listes: {} };
}

// Mesures relues au démarrage et gardées en mémoire : la durée d'historique de la passerelle (retentionDays), sauf pour le compteur
// principal et la production solaire, qui servent aux rapports et aux exports de 400 jours (KEEP_DAYS de energie/service/compteurs.js).
// La base, elle, garde tout.
const LONGUES = /^data\/(compteurs|solaire)\//, LONGUE_MS = 400 * 86400000;
const dureeMs = (chemin, retentionMs) => (LONGUES.test(chemin) ? Math.max(LONGUE_MS, retentionMs) : retentionMs);

const SCHEMAS = ['sites', 'comptes', 'energie', 'mesures', 'video', 'alarme', 'acces', 'alertes', 'journal', 'jumeaux'];
const TABLES_LISTE = [...Object.values(LISTES_CONFIG), 'comptes.comptes', 'acces.personnes', 'jumeaux.plans'];
const TABLES_LIGNES = ['journal.evenements', 'acces.passages', 'mesures.releves', 'mesures.capteurs', 'video.detections'];
const TABLES_DOCUMENT = ['sites.documents', 'comptes.documents', 'energie.documents', 'alertes.documents', 'acces.documents', 'jumeaux.documents'];

const CREATION = [
  ...SCHEMAS.map((s) => `CREATE SCHEMA IF NOT EXISTS ${s}`),
  'CREATE TABLE IF NOT EXISTS sites.espaces (espace text PRIMARY KEY, cree timestamptz NOT NULL DEFAULT now())',
  'CREATE TABLE IF NOT EXISTS acces.fichiers (espace text, chemin text, taille int, PRIMARY KEY (espace, chemin))',
  // Modèles 3D et photos des pièces : l'objet est dans S3, cette table dit lesquels existent
  'CREATE TABLE IF NOT EXISTS jumeaux.fichiers (espace text, chemin text, taille int, maj timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (espace, chemin))',
  ...TABLES_DOCUMENT.map((t) => `CREATE TABLE IF NOT EXISTS ${t} (espace text, chemin text, contenu json NOT NULL, maj timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (espace, chemin))`),
  ...TABLES_LISTE.map((t) => `CREATE TABLE IF NOT EXISTS ${t} (espace text, position int, id text, donnees json NOT NULL, PRIMARY KEY (espace, position))`),
  ...TABLES_LIGNES.flatMap((t) => [
    `CREATE TABLE IF NOT EXISTS ${t} (espace text, chemin text, n bigserial, ts timestamptz, donnees json NOT NULL, PRIMARY KEY (espace, chemin, n))`,
    `CREATE INDEX IF NOT EXISTS ${t.split('.')[1]}_date ON ${t} (espace, ts)`
  ])
];

module.exports = { cible, dureeMs, CREATION, TABLES_LISTE, TABLES_LIGNES, TABLES_DOCUMENT };
