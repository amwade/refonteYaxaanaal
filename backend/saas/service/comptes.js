'use strict';
// Comptes de la console : la classe des comptes de la passerelle (scrypt, sessions, blocages, double authentification), avec
// ses propres fichier, cookies et journal. Aucun compte d'une passerelle n'est lu ici : un administrateur chez un client n'a
// aucun droit sur la console. Un seul rôle, « Super admin ».
const fs = require('fs');
const path = require('path');
const { AuthManager } = require('../../modules/comptes/service/auth');
const { erreur } = require('../commun');

const COOKIE = 'yax_console', COOKIE_HTTPS = '__Host-yax_console';
const RESERVE = 'support'; // compte temporaire de la classe d'origine, sans usage ici

// Textes du journal de la classe d'origine, dits pour la console
const traduire = (t) => t.replace('à l’espace client', 'à la console').replace('de l’espace client', 'de la console').replace(/ \(administrateur\)$/, '')
  .replace(/^Administrateur$/, 'Super admin').replace(/'/g, '’');

class Comptes extends AuthManager {
  constructor({ dossier, audit }) {
    // Fichier abîmé : la classe d'origine le prendrait pour « aucun compte » et rouvrirait la création du premier compte
    const fichier = path.join(dossier, 'comptes.json');
    if (fs.existsSync(fichier)) {
      let j = null;
      try { j = JSON.parse(fs.readFileSync(fichier, 'utf8')); } catch { /* traité juste après */ }
      if (!Array.isArray(j?.accounts)) throw new Error(`Comptes illisibles : ${fichier}. Remettez une copie de sauvegarde du dossier de données ; rien n'a été modifié.`);
    }
    super({ dataDir: dossier, logEvent: (_origine, _genre, texte, detail, auteur) => audit.ajouter([texte, detail].filter(Boolean).map(traduire).join(' · '), auteur) });
    this.roaming = true; // derrière le relais HTTPS, l'adresse d'un même poste change (4G, réseau à plusieurs sorties)
    this.siteName = () => 'Console SaaS';
  }

  tokenOf(req) {
    const nom = req.socket.encrypted ? COOKIE_HTTPS : COOKIE;
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === nom) return part.slice(i + 1).trim();
    }
    return '';
  }
  cookie(secure, token, maxAge) {
    return `${secure ? `${COOKIE_HTTPS}=${token}; Secure` : `${COOKIE}=${token}`}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
  }

  // Le journal d'audit désigne un auteur par son nom : deux comptes ne portent pas le même
  verifierNouveau({ username, name }) {
    if (String(username || '').trim().toLowerCase() === RESERVE) throw erreur(400, 'L’identifiant « support » est réservé.');
    const nom = String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (this.accounts.some((a) => a.name.toLowerCase() === nom)) throw erreur(409, 'Ce nom est déjà celui d’un autre compte : le journal d’audit doit désigner une seule personne.');
  }
  premier({ name, username, password }, poste) {
    if (this.configured) throw erreur(409, 'Un compte existe déjà : connectez-vous.');
    if (!poste.local) throw erreur(403, 'Le premier compte se crée sur le serveur de la console, à l’adresse http://127.0.0.1, ou par un tunnel SSH.');
    this.verifierNouveau({ username, name });
    return this.setup({ name, username, password }, poste.ip, true, poste.nom, poste.secure);
  }
  async ajouter({ name, username, password }, by) {
    this.verifierNouveau({ username, name });
    return this.fiche(await this.create({ name, username, password, role: 'admin' }, by));
  }
  liste() { return this.list().map((a) => this.fiche(a)); }
  fiche(a) {
    return { username: a.username, name: a.name, createdAt: a.createdAt, createdBy: a.createdBy, lastLogin: a.lastLogin, passwordSetAt: a.passwordSetAt,
      sessions: a.sessions, totp: a.totp, backupLeft: a.backupLeft };
  }
}

module.exports = { Comptes, COOKIE, COOKIE_HTTPS };
