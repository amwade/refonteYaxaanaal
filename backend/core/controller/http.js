'use strict';
// Réponses et lecture des requêtes HTTP

exports.fonctions = (app) => {
;

// ---------- HTTP ----------
app.send = function send(res, code, body, type = 'application/json', extra = {}) {
  // Aucun en-tête CORS : les pages sont servies par la passerelle elle-même (même origine). Une page d'un autre site
  // ne doit pas pouvoir lire ses réponses, même réduites (état des équipements, consommation, horaires).
  // Compte limité à certains sites : le routeur a posé le filtre de cette route (modules/comptes/service/acces-sites.js)
  if (res.yaxFilter && type === 'application/json' && code < 300) body = res.yaxFilter(body);
  res.writeHead(code, { 'Content-Type': type, ...extra });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
;
app.readBody = function readBody(req) {
  if (req.yaxRaw) return new Promise((resolve, reject) => { try { resolve(req.yaxRaw.length ? JSON.parse(req.yaxRaw.toString('utf8')) : {}); } catch (e) { reject(e); } });
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
};
;
// Corps brut (terminaux ZKTeco, photos) avec une taille maximale
app.readRaw = function readRaw(req, limit) {
  if (req.yaxRaw) return Promise.resolve(req.yaxRaw); // corps déjà lu par la garde des sites
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { req.destroy(); reject(Object.assign(new Error('Requête trop volumineuse'), { status: 413 })); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
};
;
app.readJson = async function readJson(req, limit = 1e5) {
  const raw = (await app.readRaw(req, limit)).toString('utf8');
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Requête invalide'), { status: 400 }); }
};
;
app.slugify = function slugify(s, fallback = 'equipement') {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || fallback;
};
};

exports.demarrer = (app) => {
;
app.hoursParam = (url) => Math.min(Math.max(Number(url.searchParams.get('hours')) || 24, 1), 24 * 31);
app.stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
app.MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8' };
app.XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
};
