'use strict';
// Assemblage de la console : données, services, routes. Séparé du lancement (serveur.js) pour les essais.
const fs = require('fs');
const path = require('path');
const { Registre } = require('./repository/registre');
const { Audit } = require('./service/audit');
const { Usage } = require('./service/usage');
const { Comptes } = require('./service/comptes');
const { Gestion } = require('./service/gestion');
const routes = require('./controller/routes');
const pages = require('./controller/pages');
const { creerRouteur } = require('./controller/routeur');

const PAGES = path.join(__dirname, '..', '..', 'frontend', 'dist-console');

function creerConsole({ dossier, ecrans = PAGES, relais = ['127.0.0.1', '::1'], horloge = Date.now }) {
  fs.mkdirSync(dossier, { recursive: true, mode: 0o700 });
  const audit = new Audit(dossier, horloge), registre = new Registre(dossier), comptes = new Comptes({ dossier, audit });
  const usage = new Usage({ dossier, registre, audit, horloge }), gestion = new Gestion({ registre, usage, audit, horloge });
  const table = routes({ gestion, audit, comptes, usage });
  return { gerer: creerRouteur({ routes: table, comptes, pages: pages(ecrans), relais }), routes: table, registre, audit, comptes, usage, gestion, fermer: () => { usage.fermer(); audit.vider(); } };
}

module.exports = { creerConsole, PAGES };
