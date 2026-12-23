'use strict';
// Diagnostic à la demande (administrateur) : GET /api/diagnostic (dernier résultat) · POST /api/diagnostic { site? } (409 s'il y en
// a déjà un en cours). Sans site : tous les appareils de la passerelle.
const { SUIVANT } = require('../../../core/controller/suivant');
const { MAIN } = require('../../sites/service/sites-locaux');

exports.diagnostic = async (app, ctx) => {
  const { req, res, parts, sess, actor, M, full, can, refuse } = ctx;
  if (parts[1] !== 'diagnostic' || parts[2]) return SUIVANT;
  if (!can('admin')) return refuse('admin');
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  if (M === 'GET') return send(200, app.siteDiagnostic.view(full));
  if (M !== 'POST') return SUIVANT;
  try {
    const b = await app.readJson(req), { multi } = app.localSites;
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw app.httpError(400, 'Requête invalide');
    const site = b.site != null && b.site !== '' ? app.localSites.check(b.site) || MAIN : multi ? null : MAIN;
    await app.siteDiagnostic.run({ site, place: multi ? (site ? app.localSites.name(site) : 'tous les sites') : '', by: actor, name: sess.name });
    return send(200, app.siteDiagnostic.view(full));
  } catch (e) { return send(e.status || 500, { error: e.message }); }
};
