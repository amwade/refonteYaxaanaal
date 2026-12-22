'use strict';
// Rapports programmés (gestionnaire) : GET /api/scheduled-reports · POST '' · POST :id (réglages ou { enabled }) · DELETE :id · POST :id/run
const { SUIVANT } = require('../../../core/controller/suivant');
const { KINDS } = require('../service/rapports-programmes');

exports.rapportsProgrammes = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] !== 'scheduled-reports') return SUIVANT;
  if (!can('manage')) return refuse('manage');
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  const view = () => ({
    programs: app.scheduledReports.view(),
    kinds: Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label, weekly: k.weekly, site: Boolean(k.site), meter: Boolean(k.meter) })),
    recipients: app.notifier.cfg.recipients.map((r) => ({ id: r.id, name: r.name || '', channel: r.channel, enabled: r.enabled !== false, sites: r.localSites || [] })),
    sites: app.localSites.list().map((s) => ({ id: s.id, name: s.name })),
    meters: (app.meters.list() || []).map((m) => ({ id: m.id, name: m.name, site: app.localSites.of(m) })),
    notifications: Boolean(app.notifier.cfg.enabled)
  });
  try {
    const id = parts[2] ? decodeURIComponent(parts[2]) : null, a = parts[3];
    if (!id && M === 'GET') return send(200, view());
    if (!id && M === 'POST') { app.scheduledReports.add(await app.readBody(req), actor); return send(201, view()); }
    if (id && !a && M === 'POST') { app.scheduledReports.update(id, await app.readBody(req), actor); return send(200, view()); }
    if (id && !a && M === 'DELETE') { app.scheduledReports.remove(id, actor); return send(200, view()); }
    if (id && a === 'run' && M === 'POST') {
      const p = app.scheduledReports.find(id);
      const last = await app.scheduledReports.run(p, Date.now(), false, actor);
      return send(200, { last, ...view() });
    }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return SUIVANT;
};
