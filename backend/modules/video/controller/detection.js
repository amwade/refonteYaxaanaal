'use strict';
// Routes de la reconnaissance, back-office seulement (images de personnes et plaques : données personnelles).
// GET /api/detection · POST /api/detection { actif, joursGardes, alertes, cameras } (gestionnaire) ·
// GET /api/detection/events?genre=&camera=&plaque=&avant= · GET /api/detection/events/:id/image ·
// DELETE /api/detection/events (administrateur : tout effacer) · POST /api/detection/vehicles { plaque, libelle } ·
// DELETE /api/detection/vehicles/:id (gestionnaire)
const { SUIVANT } = require('../../../core/controller/suivant');

exports.detection = async (app, ctx) => {
  const { req, res, url, parts, actor, M, can, refuse } = ctx;
  if (parts[1] !== 'detection') return SUIVANT;
  const [, , quoi, id, sous] = parts;
  const json = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  if (!can('operate')) return refuse('operate');
  try {
    if (!quoi && M === 'GET') return json(200, app.detectionEtat());
    if (!quoi && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      app.setDetection(await app.readBody(req), actor);
      return json(200, app.detectionEtat());
    }
    if (quoi === 'events' && !id && M === 'GET') {
      const p = url.searchParams;
      return json(200, app.detectionEvents({ genre: p.get('genre'), camera: p.get('camera'), plaque: p.get('plaque'), avant: Number(p.get('avant')) || 0 }));
    }
    if (quoi === 'events' && !id && M === 'DELETE') {
      if (!can('admin')) return refuse('admin');
      const n = app.purgeDetections(true);
      app.logEvent('cameras', 'admin', `${n} détections effacées`, '', actor);
      return json(200, { effacees: n });
    }
    if (quoi === 'events' && id && sous === 'image' && M === 'GET') {
      const img = app.detectionImage(id);
      return img ? app.send(res, 200, img, 'image/jpeg', { 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' }) : json(404, { error: 'Image introuvable' });
    }
    if (quoi === 'vehicles' && (M === 'POST' || M === 'DELETE')) {
      if (!can('manage')) return refuse('manage');
      if (M === 'POST' && !id) app.addVehicle(await app.readBody(req), actor);
      else if (M === 'DELETE' && id) app.removeVehicle(id, actor);
      else return json(404, { error: 'Route inconnue' });
      return json(200, app.detectionEtat().vehicules);
    }
  } catch (e) {
    if (!e.status) console.error(`Reconnaissance : ${e.stack}`);
    return json(e.status || 500, { error: e.status ? e.message : 'Erreur de la passerelle' });
  }
  return json(404, { error: 'Route inconnue' });
};
