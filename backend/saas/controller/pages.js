'use strict';
// Pages de la console, construites par Vite dans frontend/dist-console (« npm run build:console »). Sans session, seule la
// page de connexion s'ouvre. Les scripts et styles ne contiennent aucune donnée : ils sont servis à tous.
const fs = require('fs');
const path = require('path');

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
const FICHIER = /^\/(?:assets\/)?[\w-][\w.-]*\.(js|css|png|svg|woff2)$/;

module.exports = (racine) => function pages(req, res, url, session) {
  const envoyer = (statut, corps, type, cache = 'no-store') => { res.writeHead(statut, { 'Content-Type': type, 'Cache-Control': cache }); res.end(corps); };
  const texte = (statut, t) => envoyer(statut, `${t}\n`, 'text/plain; charset=utf-8');
  const vers = (adresse) => { res.writeHead(302, { Location: adresse, 'Cache-Control': 'no-store' }); res.end(); };
  const lire = (nom) => { try { return fs.readFileSync(path.join(racine, nom)); } catch { return null; } };

  if (req.method !== 'GET' && req.method !== 'HEAD') return texte(405, 'Méthode non permise.');
  if (url.pathname === '/' || url.pathname === '/connexion') {
    const accueil = url.pathname === '/';
    if (accueil && !session) return vers('/connexion');
    if (!accueil && session) return vers('/');
    const page = lire(accueil ? 'index.html' : 'connexion.html');
    return page ? envoyer(200, page, TYPES.html) : texte(503, 'Les écrans de la console ne sont pas construits. Dans le dossier frontend : npm run build:console');
  }
  const m = FICHIER.exec(url.pathname), fichier = m && lire(url.pathname.slice(1));
  if (!fichier) return texte(404, 'Page introuvable.');
  // Le nom des fichiers d'assets/ change avec leur contenu
  return envoyer(200, fichier, TYPES[m[1]], url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
};
