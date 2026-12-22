'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { MAIN: MAIN_SITE } = require('../../sites/service/sites-locaux');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.capteurs = async (app, ctx) => {
  const { req, res, url, parts, sess, actor, M, full, deny, can, refuse } = ctx;
  if (parts[1] === 'sensors') {
      const id = parts[2] ? decodeURIComponent(parts[2]) : null;
      if (!id && M === 'GET') return app.send(res, 200, full ? app.sensors.publicList() : app.sensors.frontList(), 'application/json', app.NO_STORE);
      if (id && id !== 'discover' && parts[3] === 'history' && !parts[4] && M === 'GET') {
        if (!app.sensors.has(id)) return app.send(res, 404, { error: 'Capteur inconnu' });
        const hours = Math.min(720, Math.max(1, Number(url.searchParams.get('hours')) || 24));
        return app.send(res, 200, app.sensors.history(id, Date.now() - hours * 3600000), 'application/json', app.NO_STORE);
      }
      if (!sess) return deny();
      try {
        if (id === 'discover' && !parts[3] && M === 'POST') {
          if (!can('admin')) return refuse('admin');
          return app.send(res, 200, await app.sensors.discover(), 'application/json', app.NO_STORE);
        }
        if (!id && M === 'POST') {
          if (!can('admin')) return refuse('admin');
          const body = await app.readBody(req), site = app.localSites.check(body.site);
          const v = await app.sensors.add(body, actor);
          if (site) { app.setSite(v.id, site); app.saveConfig(); }
          return app.send(res, 201, { ...v, site: site || MAIN_SITE });
        }
        if (id && parts[3] === 'settings' && !parts[4] && M === 'POST') {
          if (!can('manage')) return refuse('manage');
          const body = await app.readBody(req);
          if ('site' in body) body.site = app.localSites.check(body.site) || ''; // vérifié ici, écrit par sensors.settings()
          return app.send(res, 200, app.sensors.settings(id, body, actor));
        }
        if (id && !parts[3] && M === 'DELETE') {
          if (!can('admin')) return refuse('admin');
          app.sensors.remove(id, actor);
          return app.send(res, 200, { ok: true });
        }
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
