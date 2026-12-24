'use strict';
// Relevé d'usage pour la console de l'éditeur (administrateur) : GET /api/subscription · POST { url, key } · DELETE
const { SUIVANT } = require('../../../core/controller/suivant');

exports.abonnement = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] !== 'subscription' || parts[2]) return SUIVANT;
  if (!can('admin')) return refuse('admin');
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  try {
    if (M === 'GET') return send(200, app.abonnement.view());
    if (M === 'POST') { await app.abonnement.activer(await app.readJson(req, 2000), actor); return send(200, app.abonnement.view()); }
    if (M === 'DELETE') { app.abonnement.desactiver(actor); return send(200, app.abonnement.view()); }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return SUIVANT;
};
