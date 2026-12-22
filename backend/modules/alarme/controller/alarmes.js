'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { discoverSecurity } = require('../../recherche/adapter/decouverte-appareils');
const { MAIN: MAIN_SITE } = require('../../sites/service/sites-locaux');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.alarmes = async (app, ctx) => {
  const { req, res, parts, sess, ip, actor, M, full, deny, can, refuse } = ctx;
  // Vue d'une centrale : l'état seulement pour un compte limité depuis Internet (lib/acces-internet.js)
  const view = (al) => (app.internetLimited(sess, ip, 'alarme', app.localSites.of(al.cfg)) ? app.stateAlarm(al) : full ? app.alarms.publicAlarm(al) : app.frontAlarm(app.alarms.publicAlarm(al)));
  if (parts[1] === 'alarms') {
      const id = parts[2] ? decodeURIComponent(parts[2]) : null;
      try {
        if (!id && M === 'GET') return app.send(res, 200, [...app.alarms.alarms.values()].map(view));
        if (id && !parts[3] && M === 'GET') {
          return app.send(res, 200, view(app.alarms.get(id)));
        }
        if (!sess) return deny();
        // POST /api/alarms/discover { networks? } : centrales du réseau (Hikvision SADP, puis autres réseaux adresse par adresse)
        if (id === 'discover' && !parts[3] && M === 'POST') {
          if (!can('admin')) return refuse('admin');
          if (app.HOSTED) return app.send(res, 409, { error: "La recherche des centrales n'est pas disponible sur un serveur en ligne (alarme : saisissez l'adresse)" });
          const sweep = app.scanNetworks(await app.readBody(req), actor);
          const isKnown = (ip, port, id) => app.knownAmong([...app.alarms.alarms.values()].map((x) => x.cfg).filter((c) => !c.via), ip, port, id);
          return app.send(res, 200, app.scanReply(await app.runDeviceScan(app.scanKey('alarm', sweep), () => discoverSecurity('alarm', { isKnown, sweep }).then((x) => (app.lastScan.alarm = x)))));
        }
        if (((!id && M === 'POST') || (id && !parts[3] && M === 'DELETE')) && !can('admin')) return refuse('admin');
        if (!id && M === 'POST') {
          const body = await app.readBody(req), site = app.localSites.check(body.site);
          body.via = app.checkVia(body.via, 'Alarme');
          const a = await app.alarms.add(body, actor);
          if (site) { app.setSite(a.id, site); app.saveConfig(); }
          return app.send(res, 201, { ...a, site: site || MAIN_SITE });
        }
        if (id && !parts[3] && M === 'DELETE') { await app.alarms.remove(id, (await app.readBody(req)).code, actor); app.intrusions?.forgetAlarm(id); return app.send(res, 200, { ok: true }); }
        if (id && parts[3] === 'command' && M === 'POST') return app.send(res, 200, await app.alarms.command(id, await app.readBody(req), actor));
        // POST /api/alarms/:id/address { address } : même centrale retrouvée ailleurs par la dernière recherche
        if (id && parts[3] === 'address' && M === 'POST') {
          if (!can('admin')) return refuse('admin');
          const al = app.alarms.get(id), { address } = await app.readBody(req);
          const it = app.movedTarget('alarm', String(address || ''), (x) => app.sameId(x, al.cfg));
          const port = it.address.includes(':') ? Number(it.address.split(':')[1]) : null;
          if ([...app.alarms.alarms.values()].some((x) => x !== al && x.cfg.host === it.ip && (x.cfg.port || null) === port)) throw app.httpError(409, 'Une autre centrale est déjà enregistrée à cette adresse');
          return app.send(res, 200, app.alarms.moveAddress(id, { host: it.ip, port }, actor));
        }
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
