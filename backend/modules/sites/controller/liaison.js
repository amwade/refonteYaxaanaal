'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.liaison = async (app, ctx) => {
  const { req, res, parts, ip, secure } = ctx;
  if (parts[0] === 'api' && parts[1] === 'lien') {
    if (!secure) return app.send(res, 403, { error: 'HTTPS obligatoire pour la liaison entre passerelles' }, 'application/json', app.NO_STORE);
    const M = req.method, a = parts[2];
    try {
      if (a === 'rattacher' && !parts[3] && M === 'POST') {
        if (app.link.linked) return app.send(res, 409, { error: 'Cette passerelle est elle-même rattachée à une console : elle ne reçoit pas de sites' }, 'application/json', app.NO_STORE);
        return app.send(res, 200, app.sites.enroll(await app.readJson(req, 1e4), ip), 'application/json', app.NO_STORE);
      }
      const site = app.sites.bySiteToken(req);
      if (!site) return app.send(res, 401, { error: 'Jeton de site refusé' }, 'application/json', app.NO_STORE);
      if (parts[3]) return app.send(res, 404, { error: 'Route inconnue' });
      if (a === 'etat' && M === 'POST') return app.send(res, 200, app.sites.report(site, await app.readJson(req, 2e6)), 'application/json', app.NO_STORE);
      if (a === 'attente' && M === 'GET') { const p = await app.sites.wait(site, res); if (!res.destroyed && !res.writableEnded) app.send(res, 200, p, 'application/json', app.NO_STORE); return; }
      if (a === 'resultat' && M === 'POST') { app.sites.result(site, await app.readJson(req, 1e5)); return app.send(res, 200, { ok: true }, 'application/json', app.NO_STORE); }
      if (a === 'detacher' && M === 'POST') { app.sites.detachBySite(site); return app.send(res, 200, { ok: true }, 'application/json', app.NO_STORE); }
    } catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
    return app.send(res, 404, { error: 'Route inconnue' });
  }
  return SUIVANT;
};
