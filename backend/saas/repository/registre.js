'use strict';
// Registre de la console : formules, clients, factures, tickets et passerelles raccordées, dans un seul fichier JSON (0600).
// Une modification travaille sur une copie, qui ne remplace les données en mémoire qu'une fois écrite sur le disque : une
// écriture qui échoue ne change rien, et aucun numéro de facture n'est consommé pour rien.
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../core/repository/fichiers');
const { erreur } = require('../commun');

const VERSION = 1;
const LISTES = ['formules', 'clients', 'factures', 'tickets', 'passerelles'];
// Les trois formules existent dès le départ, sans prix ni quota : c'est l'éditeur qui les fixe.
const neuf = () => ({
  version: VERSION,
  seq: { client: 0, facture: 0, ticket: 0, passerelle: 0 },
  formules: [['home', 'Home'], ['business', 'Business'], ['entreprise', 'Entreprise']].map(([id, name]) => ({ id, name, price: null, sites: null, devices: null })),
  clients: [], factures: [], tickets: [], passerelles: []
});

class Registre {
  constructor(dossier) {
    this.fichier = path.join(dossier, 'registre.json');
    this.donnees = this.lire();
    this.trace = this.etatDuFichier();
  }

  // Un fichier absent est un premier démarrage. Un fichier illisible arrête le démarrage : repartir d'un registre vide
  // effacerait les clients et ferait resservir les numéros de facture.
  lire() {
    let brut;
    try { brut = fs.readFileSync(this.fichier, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') return neuf();
      throw e;
    }
    let d = null;
    try { d = JSON.parse(brut); } catch { /* traité juste après */ }
    if (!d || !d.seq || LISTES.some((l) => !Array.isArray(d[l]))) throw new Error(`Registre illisible : ${this.fichier}. Remettez une copie de sauvegarde du dossier de données ; rien n'a été modifié.`);
    if (d.version > VERSION) throw new Error(`Registre écrit par une version plus récente de la console : ${this.fichier}. Mettez la console à jour.`);
    return d;
  }

  etatDuFichier() {
    try { const s = fs.statSync(this.fichier, { bigint: true }); return `${s.ino} ${s.mtimeNs} ${s.size}`; } catch { return ''; }
  }

  // Deux consoles lancées sur le même dossier s'écraseraient l'une l'autre : la seconde écriture est refusée.
  modifier(action) {
    if (this.etatDuFichier() !== this.trace) throw erreur(409, 'Les données ont été modifiées par un autre programme : relancez la console.');
    const copie = structuredClone(this.donnees);
    const resultat = action(copie);
    writeAtomic(this.fichier, JSON.stringify(copie, null, 2), { mode: 0o600 });
    this.donnees = copie;
    this.trace = this.etatDuFichier();
    return resultat;
  }
}

module.exports = { Registre };
