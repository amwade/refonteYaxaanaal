'use strict';
// Routes HTTP : accès aux contenus depuis Internet (administrateur).
//   GET  /api/internet-access                                  → modules, rôles, sites et réglages
//   POST /api/internet-access { site, module, role, allowed }  → un réglage à la fois
const { SUIVANT } = require('../../../core/controller/suivant');

exports.accesInternet = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] !== 'internet-access' || parts.length !== 2) return SUIVANT;
  if (!can('admin')) return refuse('admin');
  try {
    if (M === 'GET') return app.send(res, 200, app.internetSettings(), 'application/json', app.NO_STORE);
    if (M === 'POST') return app.send(res, 200, app.setInternetRule(await app.readJson(req), actor), 'application/json', app.NO_STORE);
  } catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
  return app.send(res, 405, { error: 'Méthode non prise en charge' });
};
