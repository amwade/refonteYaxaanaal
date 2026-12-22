'use strict';
// Routes HTTP des anomalies de consommation : lecture pour toute session, réglages et décisions pour un gestionnaire.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.anomalies = async (app, ctx) => {
  const { req, res, url, parts, sess, actor, M, deny, can, refuse } = ctx;
  if (parts[1] !== 'anomalies') return SUIVANT;
  if (!sess) return deny();
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  try {
    const site = app.localSites.check(url.searchParams.get('site') || undefined) || null;
    if (!parts[2] && M === 'GET') {
      const status = ['open', 'ignored', 'resolved'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : null;
      return send(200, app.anomalies.list({ site, status }));
    }
    if (parts[2] && parts[3] === 'series' && M === 'GET') return send(200, app.anomalies.series(decodeURIComponent(parts[2])));
    if (parts[2] === 'count' && M === 'GET') return send(200, { count: app.anomalies.count(site) });
    if (parts[2] === 'run' && !parts[3] && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      app.anomalies.run();
      return send(200, app.anomalies.list({ site }));
    }
    if (parts[2] === 'settings' && !parts[3] && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      const out = app.anomalies.setSettings(await app.readBody(req), actor);
      app.saveConfig();
      return send(200, out);
    }
    if (parts[2] && ['ignore', 'reopen'].includes(parts[3]) && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      const id = decodeURIComponent(parts[2]), b = await app.readBody(req);
      return send(200, parts[3] === 'ignore' ? app.anomalies.ignore(id, b, actor) : app.anomalies.reopen(id, actor));
    }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return SUIVANT;
};
