'use strict';
// Interventions (administrateur) : GET /api/interventions?site= · POST '' { title, date, site, deviceId?, note?, status? } → 201 ·
// POST :id { title?, date?, status?, note?, deviceId? } · DELETE :id
const { SUIVANT } = require('../../../core/controller/suivant');
const { MAIN } = require('../../sites/service/sites-locaux');

exports.interventions = async (app, ctx) => {
  const { req, res, url, parts, sess, actor, M, full, can, refuse } = ctx;
  if (parts[1] !== 'interventions') return SUIVANT;
  if (!can('admin')) return refuse('admin');
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  const body = async () => {
    const b = await app.readJson(req);
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw app.httpError(400, 'Requête invalide');
    return b;
  };
  const id = parts[2], carnet = app.interventions;
  try {
    if (!id && M === 'GET') {
      const site = url.searchParams.get('site');
      return send(200, carnet.list(site ? app.localSites.check(site) || MAIN : null, full));
    }
    if (!id && M === 'POST') return send(201, carnet.view(carnet.add(await body(), { by: actor, name: sess.name }), full));
    if (id && !parts[3] && M === 'POST') return send(200, carnet.view(carnet.update(id, await body(), actor), full));
    if (id && !parts[3] && M === 'DELETE') { carnet.remove(id, actor); return send(200, { ok: true }); }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return SUIVANT;
};
