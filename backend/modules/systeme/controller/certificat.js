'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.certificat = async (app, ctx) => {
  const { res, parts } = ctx;
  if (parts[0] === 'certificat') {
    if (parts.length === 1) return app.serveFile(res, 'certificat.html', false);
    if (parts[1] === 'info.json' && parts.length === 2) {
      const v = app.tls?.state ? app.tls.publicView(app.httpsPort, app.config.https?.force === true) : null;
      return app.send(res, 200, v ? { enabled: app.httpsReady(), port: app.httpsPort, mode: v.mode, ca: v.ca, validTo: v.validTo } : { enabled: false }, 'application/json', app.NO_STORE);
    }
    if (parts[1] === 'yaxaanaal-autorite.crt' && parts.length === 2) {
      const der = app.tls?.caDer();
      if (!der) return app.send(res, 404, 'Aucune autorité locale : la passerelle utilise un certificat fourni', 'text/plain; charset=utf-8');
      res.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="yaxaanaal-autorite.crt"', ...app.NO_STORE });
      return res.end(der);
    }
    return app.send(res, 404, 'Introuvable', 'text/plain; charset=utf-8');
  }
  return SUIVANT;
};
