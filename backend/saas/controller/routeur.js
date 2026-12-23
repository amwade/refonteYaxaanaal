'use strict';
// Entrée HTTP de la console : HTTPS exigé hors du serveur, origine contrôlée sur toute écriture, session, puis la table des
// routes (routes.js) ou les pages (pages.js).
const { erreur } = require('../commun');
const { poste: lirePoste } = require('../service/reseau');

const LIMITE = 20000; // octets d'une demande
const ENTETES = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow',
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

function repondre(res, statut, corps, entetes = {}) {
  res.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...entetes });
  res.end(JSON.stringify(corps));
}

function lireCorps(req, limite) {
  return new Promise((ok, ko) => {
    if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] || '')) return ko(erreur(415, 'Demande invalide : du JSON est attendu.'));
    const trop = () => ko(Object.assign(erreur(413, 'Demande trop volumineuse.'), { couper: true }));
    if (Number(req.headers['content-length']) > limite) return trop();
    const morceaux = [];
    let taille = 0;
    req.on('data', (m) => { taille += m.length; if (taille <= limite) morceaux.push(m); else trop(); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(morceaux).toString('utf8'))); } catch { ko(erreur(400, 'Demande invalide : JSON illisible.')); } });
    req.on('error', ko);
  });
}

// '/api/clients/:id' → expression et noms des paramètres
function compiler([methode, chemin, action, options = {}]) {
  const noms = [];
  const motif = new RegExp(`^${chemin.replace(/:(\w+)/g, (_, n) => { noms.push(n); return '([\\w.-]{1,64})'; })}$`);
  return { methode, chemin, action, options, lire: (path) => { const m = motif.exec(path); return m && Object.fromEntries(noms.map((n, i) => [n, m[i + 1]])); } };
}

function creerRouteur({ routes, comptes, pages, relais }) {
  const table = routes.map(compiler);

  async function api(req, res, url, poste) {
    const possibles = table.map((r) => ({ r, p: r.lire(url.pathname) })).filter((x) => x.p), trouvee = possibles.find((x) => x.r.methode === req.method);
    const libre = trouvee?.r.options.libre, cle = trouvee?.r.options.cle;
    // Une page d'un autre site ne peut rien écrire ici, même ouverte sur un poste connecté
    if (req.method !== 'GET' && !cle && req.headers.origin !== poste.origine) throw erreur(403, 'Demande refusée : elle ne vient pas de la console.');
    const session = comptes.session({ headers: req.headers, socket: { encrypted: poste.secure } }, poste.ip);
    if (!session && !libre && !cle) throw erreur(401, 'Session expirée : reconnectez-vous.');
    if (!possibles.length) throw erreur(404, 'Route inconnue.');
    if (!trouvee) throw Object.assign(erreur(405, 'Méthode non permise.'), { entetes: { Allow: possibles.map((x) => x.r.methode).join(', ') } });

    const c = { p: trouvee.p, query: url.searchParams, poste, session, cookie: null };
    if (session) c.by = { username: session.username, name: session.name, token: session.token, actor: session.name };
    if (cle) c.cle = /^Bearer (\S{1,100})$/.exec(req.headers.authorization || '')?.[1] || '';
    if (req.method === 'POST') c.corps = await lireCorps(req, trouvee.r.options.limite || LIMITE);
    if (req.method !== 'GET' && session) comptes.touch(session); // le rafraîchissement automatique des écrans ne prolonge rien
    const corps = await trouvee.r.action(c);
    repondre(res, trouvee.r.options.statut || 200, corps, c.cookie ? { 'Set-Cookie': c.cookie } : {});
  }

  return async function gerer(req, res) {
    for (const [k, v] of Object.entries(ENTETES)) res.setHeader(k, v);
    const poste = lirePoste(req, relais);
    let url;
    try {
      try { url = new URL(req.url, 'http://console'); } catch { throw erreur(400, 'Adresse invalide.'); }
      if (!poste.local && !poste.secure) throw erreur(403, 'La console ne s’ouvre qu’en HTTPS, ou en local sur son serveur.');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url, poste);
      return pages(req, res, url, comptes.session({ headers: req.headers, socket: { encrypted: poste.secure } }, poste.ip));
    } catch (e) {
      if (!e.status) console.error(e);
      if (res.headersSent) return res.destroy();
      const message = e.status ? e.message.replace(/'/g, '’') : e.code === 'ENOSPC' || e.code === 'EROFS' || e.code === 'EACCES' ? 'Écriture impossible sur le disque du serveur : rien n’a été enregistré.' : 'Erreur du serveur : rien n’a été confirmé. Consultez le journal de la console sur le serveur.';
      if (e.couper) { res.setHeader('Connection', 'close'); res.on('finish', () => req.destroy()); }
      repondre(res, e.status || 500, { error: message }, { ...e.entetes, ...(e.apres ? { 'Retry-After': String(e.apres) } : {}) });
    }
  };
}

module.exports = { creerRouteur, ENTETES };
