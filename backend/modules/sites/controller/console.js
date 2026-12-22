'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const https = require('https');
const { cleanReport } = require('../service/console');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.console = async (app, ctx) => {
  const { req, res, parts, sess, actor, M, deny, can, refuse } = ctx;
  if (parts[1] === 'sites') {
      if (!sess) return deny();
      const a = parts[2] ? decodeURIComponent(parts[2]) : null, b = parts[3];
      const allowed = sess.sites; // null : tous les sites
      const localOk = !allowed || allowed.includes('local');
      const by = { name: sess.name, actor };
      try {
        if (!a && M === 'GET') {
          let local = null;
          if (localOk) { const r = cleanReport(app.siteReport()); delete r.months; local = { id: 'local', name: app.config.siteName || 'Site principal', state: 'ok', local: true, report: r }; }
          return app.send(res, 200, { mode: app.link.linked ? 'site' : app.sites.size ? 'console' : 'none', link: app.link.publicView(), local, sites: app.sites.list(allowed),
            restricted: Boolean(allowed), https: app.httpsReady(), defaultUrl: app.config.console?.url || app.lanUrl(), consoleName: app.config.siteName || 'Site principal' }, 'application/json', app.NO_STORE);
        }
        if (a === 'link') {
          if (!can('admin')) return refuse('admin');
          if (!b && M === 'POST') return app.send(res, 200, await app.link.attach((await app.readJson(req, 1e4)).key, by), 'application/json', app.NO_STORE);
          if (b === 'options' && !parts[4] && M === 'POST') return app.send(res, 200, app.link.setOptions(await app.readJson(req, 1e4), by), 'application/json', app.NO_STORE);
          if (!b && M === 'DELETE') return app.send(res, 200, await app.link.detach(by), 'application/json', app.NO_STORE);
          return app.send(res, 404, { error: 'Route inconnue' });
        }
        if (a === 'invite' && !b && M === 'POST') {
          if (!can('admin')) return refuse('admin');
          if (app.link.linked) return app.send(res, 409, { error: 'Cette passerelle est rattachée à une console : elle ne peut pas recevoir de sites (détachez-la d\'abord)' });
          return app.send(res, 201, app.sites.invite(await app.readJson(req, 1e4), by), 'application/json', app.NO_STORE);
        }
        if (a && app.sites.find(a) && (!allowed || allowed.includes(a))) {
          if (!b && M === 'GET') { app.sites.requestRefresh(a); return app.send(res, 200, app.sites.publicSite(app.sites.find(a)), 'application/json', app.NO_STORE); }
          if (b === 'switch' && !parts[4] && M === 'POST') {
            if (!can('operate')) return refuse('operate');
            const body = await app.readJson(req, 1e4);
            return app.send(res, 200, await app.sites.command(a, { deviceId: String(body.deviceId || ''), on: body.on }, sess.name), 'application/json', app.NO_STORE);
          }
          if (!can('admin')) return refuse('admin');
          if (b === 'key' && !parts[4] && M === 'POST') return app.send(res, 200, app.sites.invite({ siteId: a, url: (await app.readJson(req, 1e4)).url }, by), 'application/json', app.NO_STORE);
          if (!b && M === 'POST') return app.send(res, 200, app.sites.rename(a, (await app.readJson(req, 1e4)).name, by), 'application/json', app.NO_STORE);
          if (!b && M === 'DELETE') { app.sites.remove(a, by); app.auth.dropSite(a); return app.send(res, 200, { ok: true }, 'application/json', app.NO_STORE); }
        }
        if (a && a !== 'local' && !app.sites.find(a)) return app.send(res, 404, { error: 'Site inconnu' });
        if (a && allowed && !allowed.includes(a)) return app.send(res, 403, { error: "Votre compte n'a pas accès à ce site" });
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
