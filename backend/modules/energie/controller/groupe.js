'use strict';
// Groupe électrogène : GET /api/generator (libre : état seulement ; session du back-office : vue complète) ·
// gestionnaire : POST settings · POST serviced (entretien fait) · POST refill { levelL } (niveau de carburant saisi)
const { SUIVANT } = require('../../../core/controller/suivant');

exports.groupe = async (app, ctx) => {
  const { req, res, parts, actor, M, full, can, refuse } = ctx;
  if (parts[1] !== 'generator') return SUIVANT;
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  try {
    if (!parts[2] && M === 'GET') return send(200, app.generator.view(Boolean(full)));
    if (parts[2] === 'settings' && !parts[3] && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      app.generator.setSettings(await app.readBody(req), actor);
      return send(200, app.generator.view(true));
    }
    if (parts[2] === 'serviced' && !parts[3] && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      return send(200, app.generator.serviced(actor));
    }
    if (parts[2] === 'refill' && !parts[3] && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      return send(200, app.generator.refill((await app.readBody(req)).levelL, actor));
    }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return SUIVANT;
};
