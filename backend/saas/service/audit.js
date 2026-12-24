'use strict';
// Journal d'audit : une ligne par action, ajoutée au fichier audit.jsonl (0600). Rien ne le modifie ni ne l'efface.
// Une ligne que le disque refuse reste en mémoire et repart avec la suivante.
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../../core/repository/fichiers');

const PAGE = 200;

class Audit {
  constructor(dossier, horloge = Date.now) {
    this.fichier = path.join(dossier, 'audit.jsonl');
    this.horloge = horloge;
    this.lignes = [];
    this.enAttente = [];
    if (!fs.existsSync(this.fichier)) return;
    this.lignes = readJsonLines(this.fichier).filter((l) => Number.isInteger(l.id) && Number.isFinite(l.ts) && typeof l.text === 'string');
    // Dernière ligne coupée par un arrêt brutal : la suivante doit commencer sur une ligne neuve
    const brut = fs.readFileSync(this.fichier);
    if (brut.length && brut[brut.length - 1] !== 10) this.enAttente.push('\n');
  }

  ajouter(text, by = null) {
    const ligne = { id: (this.lignes.at(-1)?.id || 0) + 1, ts: this.horloge(), by: by || null, text };
    this.lignes.push(ligne);
    this.enAttente.push(`${JSON.stringify(ligne)}\n`);
    this.vider();
    return ligne;
  }

  vider() {
    if (!this.enAttente.length) return;
    try {
      fs.appendFileSync(this.fichier, this.enAttente.join(''), { mode: 0o600 });
      this.enAttente = [];
    } catch (e) { console.error(`Journal d'audit : écriture impossible (${e.code || e.message}), nouvel essai à la prochaine action.`); }
  }

  // Les plus récentes d'abord ; « avant » : identifiant de la plus ancienne ligne déjà reçue
  page(avant = Infinity, limite = PAGE) {
    const plus = this.lignes.filter((l) => l.id < avant), entries = plus.slice(-Math.min(limite, PAGE)).reverse();
    return { entries, total: this.lignes.length, more: plus.length > entries.length };
  }
}

module.exports = { Audit, PAGE };
