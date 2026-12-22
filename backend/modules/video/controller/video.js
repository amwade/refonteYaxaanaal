'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.etatVideo = async (app, ctx) => {
  const { res, parts, M } = ctx;
  if (parts[1] === 'video' && M === 'GET') return app.send(res, 200, app.video.status());
  return SUIVANT;
};
