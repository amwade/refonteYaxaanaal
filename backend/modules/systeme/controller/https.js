'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const https = require('https');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.https = async (app, ctx) => {
  const { req, res, parts, secure, actor, M, can, refuse } = ctx;
  if (parts[1] === 'https' && !parts[2]) {
      if (!can('admin')) return refuse('admin');
      const view = () => ({ ...(app.tls?.state ? app.tls.publicView(app.httpsPort, app.config.https?.force === true) : { enabled: false, port: app.httpsPort }),
        listening: app.httpsReady(), error: app.httpsError, secure, frontLogin: app.config.security?.frontLogin === true });
      if (M === 'GET') return app.send(res, 200, view(), 'application/json', app.NO_STORE);
      if (M === 'POST') {
        const b = await app.readJson(req).catch(() => ({})), changed = [];
        if ('force' in b && Boolean(b.force) !== (app.config.https?.force === true)) {
          if (b.force && !app.httpsReady()) return app.send(res, 409, { error: "HTTPS n'est pas en service sur la passerelle" });
          if (b.force && !secure) return app.send(res, 409, { error: "Ouvrez d'abord l’espace client en HTTPS (adresse en https://…) : si ce poste accepte le certificat, la redirection pourra être activée" });
          app.config.https = { ...(app.config.https || {}), force: Boolean(b.force) };
          changed.push(b.force ? 'HTTPS obligatoire sur le réseau local' : 'HTTP de nouveau permis sur le réseau local');
        }
        if ('frontLogin' in b && Boolean(b.frontLogin) !== (app.config.security?.frontLogin === true)) {
          app.config.security = { ...(app.config.security || {}), frontLogin: Boolean(b.frontLogin) };
          changed.push(b.frontLogin ? 'connexion exigée pour la supervision' : 'supervision libre sur le réseau local');
        }
        if (changed.length) { app.saveConfig(); app.logEvent('site', 'site', 'Accès à distance modifié', changed.join(', '), actor); }
        return app.send(res, 200, view());
      }
    }
  return SUIVANT;
};
