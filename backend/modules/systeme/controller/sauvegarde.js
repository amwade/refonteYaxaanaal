'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { MIN_PHRASE } = require('../service/sauvegarde');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.sauvegarde = async (app, ctx) => {
  const { req, res, parts, ip, where, sess, actor, M, can, refuse } = ctx;
  if (parts[1] === 'backup') {
      const a = parts[2], b = parts[3] ? decodeURIComponent(parts[3]) : null;
      const firstRun = Boolean(app.firstRunAccess(ip)) && !sess;
      const view = () => ({ ...app.backup.publicView(), supervised: app.supervised(), minPhrase: MIN_PHRASE });
      const sendFile = (name, buf) => { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': buf.length, ...app.NO_STORE }); res.end(buf); };
      try {
        if ((a === 'inspect' || a === 'restore') && !b && M === 'POST') {
          if (!firstRun && !can('admin')) return refuse('admin');
          const owner = sess ? `session:${sess.token}` : `premier-demarrage:${ip}`;
          // Poste du réseau local sans compte : code de mise en service (en-tête X-Yax-Code pour le dépôt du fichier, corps pour la restauration)
          const withCode = firstRun && app.firstRunAccess(ip) === 'code';
          if (a === 'inspect') {
            if (withCode) { let code = ''; try { code = decodeURIComponent(String(req.headers['x-yax-code'] || '')); } catch { /* vide : refusé */ } app.setupCode.check(code, ip, where); }
            let phrase = '';
            try { phrase = decodeURIComponent(String(req.headers['x-yax-phrase'] || '')); } catch { /* phrase vide : refusée */ }
            const buf = await app.readRaw(req, 200 * 1048576);
            return app.send(res, 200, await app.backup.inspect(buf, phrase, owner), 'application/json', app.NO_STORE);
          }
          const rb = await app.readJson(req);
          if (withCode) app.setupCode.check(rb.code, ip, where);
          const r = app.backup.restore(rb.token, owner, actor || `premier démarrage · ${where}`);
          res.on('finish', app.relaunch);
          setTimeout(app.relaunch, 3000).unref();
          return app.send(res, 202, { ...r, restarting: true, supervised: app.supervised() }, 'application/json', app.NO_STORE);
        }
        if (!can('admin')) return refuse('admin');
        if (!a && M === 'GET') return app.send(res, 200, view(), 'application/json', app.NO_STORE);
        if (a === 'key' && !b && M === 'POST') {
          const body = await app.readJson(req);
          if (app.backup.key && body.replace !== true) return app.send(res, 409, { error: 'Une phrase de sauvegarde existe déjà : confirmez son remplacement' });
          await app.backup.setPhrase(body.passphrase, actor);
          return app.send(res, 200, view(), 'application/json', app.NO_STORE);
        }
        if (a === 'key' && b === 'check' && M === 'POST') { await app.backup.checkPhrase((await app.readJson(req)).passphrase); return app.send(res, 200, { ok: true }, 'application/json', app.NO_STORE); }
        if (a === 'download' && !b && M === 'POST') { const f = await app.backup.download(actor); return sendFile(f.name, f.buffer); }
        if (a === 'auto' && !b && M === 'POST') { app.backup.setAuto(await app.readJson(req), actor); return app.send(res, 200, view(), 'application/json', app.NO_STORE); }
        if (a === 'run' && !b && M === 'POST') {
          if (!app.backup.key) return app.send(res, 409, { error: "Choisissez d'abord la phrase de sauvegarde" });
          const r = await app.backup.runAuto(actor);
          return app.send(res, 200, { ...view(), result: r }, 'application/json', app.NO_STORE);
        }
        if (a === 'files' && b && M === 'GET') {
          const buf = app.backup.readFile(b);
          app.logEvent('sauvegarde', 'site', 'Sauvegarde téléchargée', `${b} (dossier des sauvegardes automatiques)`, actor);
          return sendFile(b, buf);
        }
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
