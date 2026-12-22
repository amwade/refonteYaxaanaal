'use strict';
// État de la plateforme (administrateur) : GET /api/health · POST /api/health/settings { diskWarnPct, diskCritPct }
const { SUIVANT } = require('../../../core/controller/suivant');

exports.surveillance = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] !== 'health') return SUIVANT;
  if (!can('admin')) return refuse('admin');
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  try {
    if (!parts[2] && M === 'GET') return send(200, app.surveillance.view());
    if (parts[2] === 'settings' && !parts[3] && M === 'POST') {
      app.surveillance.setSettings(await app.readBody(req), actor);
      return send(200, app.surveillance.view());
    }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return SUIVANT;
};
