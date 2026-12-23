'use strict';
// Événements lus : heure de la dernière lecture du journal d'activité, par compte. Un événement est « nouveau » quand il est
// plus récent. Gardée ici et non dans le navigateur : le compte retrouve la même chose sur tous ses postes.
const path = require('path');
const depot = require('../../../core/repository/stockage');

class EventReads {
  // exists(username) : le compte existe-t-il encore ? (les comptes supprimés sont oubliés à la lecture suivante)
  constructor({ file, exists = () => true }) {
    this.file = file;
    this.exists = exists;
    this.map = new Map();
    try {
      const o = JSON.parse(depot.lire(file, 'utf8'));
      for (const [u, ts] of Object.entries(o || {})) if (Number.isFinite(ts) && ts > 0) this.map.set(u, ts);
    } catch { /* aucune lecture encore, ou fichier illisible : tout est nouveau */ }
  }
  at(username) { return this.map.get(username) ?? null; }
  mark(username, now = Date.now()) {
    this.map.set(username, now);
    for (const u of this.map.keys()) if (!this.exists(u)) this.map.delete(u);
    try { depot.ecrire(this.file, JSON.stringify(Object.fromEntries(this.map)), { mode: 0o600 }); } catch { /* disque plein : la lecture vaut jusqu'à la relance */ }
    return now;
  }
}

exports.EventReads = EventReads;

exports.demarrer = (app) => {
  app.eventReads = new EventReads({ file: path.join(app.DATA_DIR, 'lecture-journal.json'), exists: (u) => Boolean(app.auth.find(u)) });
};
