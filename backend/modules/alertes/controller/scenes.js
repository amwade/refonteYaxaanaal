'use strict';
// Scènes rapides : GET /api/scenes?site= (operate) · POST /api/scenes/:id { site, on, off, arm } (manage) · POST /api/scenes/:id/run
// { site, code? } (manage). Refus d'un code d'alarme : reason « code ».
const { SUIVANT } = require('../../../core/controller/suivant');
const { MAIN } = require('../../sites/service/sites-locaux');

exports.scenes = async (app, ctx) => {
  const { req, res, url, parts, sess, ip, actor, M, full, can, refuse } = ctx;
  if (parts[1] !== 'scenes') return SUIVANT;
  const id = parts[2], reading = !id && M === 'GET', need = reading ? 'operate' : 'manage';
  if (!can(need)) return refuse(need);
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  const place = (site) => (site ? app.localSites.check(site) || MAIN : MAIN);
  try {
    if (reading) return send(200, app.scenes.view(place(url.searchParams.get('site')), full));
    if (!id || M !== 'POST' || (parts[3] && parts[3] !== 'run') || parts[4]) return SUIVANT;
    const b = await app.readJson(req);
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw app.httpError(400, 'Requête invalide');
    const site = place(b.site), limited = app.internetLimited(sess, ip, 'alarme', site);
    if (parts[3]) return send(200, await app.scenes.run(site, id, { code: b.code, by: actor, name: sess.name, limited }));
    app.scenes.configure(site, id, b, { by: actor, limited });
    return send(200, app.scenes.view(site, full));
  } catch (e) { return send(e.status || 500, { error: e.message, ...(e.reason && { reason: e.reason }), ...(e.restricted && { restricted: true }) }); }
};
