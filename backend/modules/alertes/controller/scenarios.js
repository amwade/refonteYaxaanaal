'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.scenarios = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] === 'scenarios') {
      if (!can('manage')) return refuse('manage');
      const id = parts[2] ? decodeURIComponent(parts[2]) : null, sub = parts[3];
      try {
        if (!id && M === 'GET') return app.send(res, 200, app.scenarios.publicView(), 'application/json', app.NO_STORE);
        if (!id && M === 'POST') { app.scenarios.add(await app.readJson(req), actor); return app.send(res, 201, app.scenarios.publicView()); }
        if (id && !sub && M === 'POST') { app.scenarios.update(id, await app.readJson(req), actor); return app.send(res, 200, app.scenarios.publicView()); }
        if (id && !sub && M === 'DELETE') { app.scenarios.remove(id, actor); return app.send(res, 200, app.scenarios.publicView()); }
        if (id && sub === 'run' && M === 'POST') { const result = await app.scenarios.runNow(id, actor); return app.send(res, 200, { ...app.scenarios.publicView(), result }); }
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
