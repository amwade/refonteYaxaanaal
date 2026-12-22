'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.zkteco = async (app, ctx) => {
  const { req, res, url, parts } = ctx;
  if (parts[0] === 'iclock') {
    const raw = req.method === 'POST' ? (await app.readRaw(req, 20e6)).toString('utf8') : '';
    const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    const [code, body] = app.access.zk.handle(req.method, url, raw, ip);
    res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', Date: new Date().toUTCString() });
    return res.end(body);
  }
  return SUIVANT;
};
