'use strict';
// Routes HTTP des boîtiers de site. GET /api/boxes (gestionnaire) · administrateur : POST '' { name } → code (rendu une fois) ·
// POST :id/code (nouveau code, l'ancien cesse de marcher) · DELETE :id (boîtier sans caméra).
const crypto = require('crypto');
const { SUIVANT } = require('../../../core/controller/suivant');
const { makeBoxCode } = require('../adapter/boitiers');
const { parseNetworks } = require('../../recherche/adapter/decouverte-cameras');

exports.boitiers = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] !== 'boxes') return SUIVANT;
  const id = parts[2];
  const code = (token, name) => {
    const der = app.tls?.caDer();
    return { code: makeBoxCode({ url: app.linkUrl(req, token).replace('/m/', '/b/'), fp: der ? crypto.createHash('sha256').update(der).digest('base64url') : null, name }),
      local: app.localOnlyHost(app.linkHost(req)) };
  };
  if (!id && M === 'GET') {
    if (!can('manage')) return refuse('manage');
    return app.send(res, 200, app.config.boxes.map(app.publicBox), 'application/json', app.NO_STORE);
  }
  if (!can('admin')) return refuse('admin');
  if (!id && M === 'POST') {
    if (!app.httpsReady()) return app.send(res, 409, { error: 'Un boîtier se raccorde en HTTPS : le HTTPS de la passerelle doit être actif' });
    const name = String((await app.readBody(req)).name || '').trim().slice(0, 60);
    if (!name) return app.send(res, 400, { error: 'Donnez un nom au boîtier (par exemple le nom du site)' });
    if (app.config.boxes.some((b) => b.name.toLowerCase() === name.toLowerCase())) return app.send(res, 409, { error: 'Un boîtier porte déjà ce nom' });
    if (app.config.boxes.length >= 50) return app.send(res, 409, { error: '50 boîtiers au plus' });
    const { box, token } = app.boitiers.create(name);
    app.logEvent(box.id, 'admin', `Boîtier de site « ${name} » ajouté`, '', actor);
    return app.send(res, 201, { box: app.publicBox(box), ...code(token, name) }, 'application/json', app.NO_STORE);
  }
  const box = id && app.boitiers.record(id);
  if (!box) return app.send(res, 404, { error: 'Boîtier inconnu' });
  // POST :id/scan { kind: modules|cameras|alarm|access, networks? } : appareils trouvés par le boîtier sur son réseau et sur les
  // autres réseaux privés (VLAN routés) retenus pour lui
  if (parts[3] === 'scan' && !parts[4] && M === 'POST') {
    const body = await app.readBody(req), kind = String(body.kind || '');
    if (!['modules', 'cameras', 'alarm', 'access'].includes(kind)) return app.send(res, 400, { error: 'Recherche inconnue' });
    try { app.checkVia(id, 'Recherche'); } catch (e) { return app.send(res, e.status || 409, { error: e.message }); }
    if (typeof body.networks === 'string') {
      let list;
      try { list = parseNetworks(body.networks).map((x) => x.text); } catch (e) { return app.send(res, 400, { error: e.message }); }
      if (list.join(' ') !== (box.networks || []).join(' ')) {
        box.networks = list;
        app.saveConfig();
        app.logEvent('site', 'site', `Boîtier « ${box.name} » : autres réseaux modifiés`, list.length ? list.join(', ') : 'aucun autre réseau', actor);
      }
    }
    try { return app.send(res, 200, await app.boxScan(id, kind, (box.networks || []).join(' ')), 'application/json', app.NO_STORE); }
    catch (e) {
      return app.send(res, 502, { error: e.code === 'ETIMEDOUT' ? `Le boîtier « ${box.name} » n'a pas répondu à la recherche : mettez son programme à jour, puis réessayez` : `Recherche impossible : ${e.message}` });
    }
  }
  if (parts[3] === 'code' && !parts[4] && M === 'POST') {
    const token = app.boitiers.renew(id);
    app.logEvent(id, 'admin', `Boîtier de site « ${box.name} » : nouveau code de raccordement`, '', actor);
    return app.send(res, 200, { box: app.publicBox(box), ...code(token, box.name) }, 'application/json', app.NO_STORE);
  }
  if (!parts[3] && M === 'DELETE') {
    const { cameras, alarms, terminals, meters, modules } = app.publicBox(box);
    const n = cameras + alarms + terminals + meters + modules;
    if (n) return app.send(res, 409, { error: `Retirez d'abord ${n > 1 ? `les ${n} appareils` : "l'appareil"} de ce boîtier` });
    app.boitiers.remove(id);
    app.logEvent(id, 'admin', `Boîtier de site « ${box.name} » retiré`, '', actor);
    return app.send(res, 200, { ok: true });
  }
  return app.send(res, 404, { error: 'Route inconnue' });
};
