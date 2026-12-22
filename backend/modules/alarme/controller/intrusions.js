'use strict';
// Alarme et vidéo liées (gestionnaire) : GET /api/intrusions (événements, centrales et zones, caméras) · GET /api/intrusions/:id/:n (image)
// · DELETE /api/intrusions/:id · POST /api/intrusions/links/:alarmId { zones: { "<zone>": ["<caméra>", …] } }
const { SUIVANT } = require('../../../core/controller/suivant');

exports.intrusions = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] !== 'intrusions') return SUIVANT;
  if (!can('manage')) return refuse('manage');
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  const view = () => ({
    events: app.intrusions.view(),
    alarms: [...app.alarms.alarms.values()].map((al) => ({ id: al.cfg.id, name: al.cfg.name, site: app.localSites.of(al.cfg), zones: al.zones.map((z) => ({ id: z.id, name: z.name, cameras: al.cfg.zoneCameras?.[String(z.id)] || [] })) })),
    cameras: [...app.cameras.values()].map((c) => ({ id: c.cfg.id, name: c.cfg.name, room: c.cfg.room || '' }))
  });
  try {
    const a = parts[2] ? decodeURIComponent(parts[2]) : null, b = parts[3] ? decodeURIComponent(parts[3]) : null;
    if (!a && M === 'GET') return send(200, view());
    if (a === 'links' && b && M === 'POST') {
      const body = await app.readBody(req);
      app.intrusions.setLinks(b, body.zones, actor); app.saveConfig();
      return send(200, view());
    }
    if (a && b && /^\d+$/.test(b) && M === 'GET') {
      const img = app.intrusions.image(a, Number(b));
      if (!img) return send(404, { error: 'Image introuvable' });
      return app.send(res, 200, img, 'image/jpeg', app.NO_STORE);
    }
    if (a && !b && M === 'DELETE') { app.intrusions.remove(a); app.logEvent('intrusions', 'admin', "Images d'intrusion supprimées", '', actor); return send(200, view()); }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return SUIVANT;
};
