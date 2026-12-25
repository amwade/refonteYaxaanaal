'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { scrub: noIp } = require('../../sites/service/console');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.alertes = async (app, ctx) => {
  const { req, res, parts, sess, ip, M, full, deny, can, refuse, actor } = ctx;
  if (parts[1] === 'alerts' && M === 'GET') {
      if (!sess) return deny();
      // Compte limité depuis Internet : alertes sans nom de personne, comme la supervision
      const names = full && !app.internetLimitedModules(sess, ip).length;
      const list = names ? app.alerts(true) : app.alerts(false).map((a) => ({ ...a, title: noIp(a.title), text: noIp(a.text) }));
      return app.send(res, 200, app.notifier.decorate(list, names), 'application/json', app.NO_STORE);
    }
  // Prise en charge, retrait et mise en sommeil d'une alerte (corps : { key, hours })
  if (parts[1] === 'alerts' && ['ack', 'unack', 'snooze'].includes(parts[2]) && !parts[3] && M === 'POST') {
    if (!sess) return deny();
    if (!can(parts[2] === 'snooze' ? 'manage' : 'operate')) return refuse(parts[2] === 'snooze' ? 'manage' : 'operate');
    try {
      const b = await app.readJson(req), key = String(b.key || '');
      // Compte limité à certains sites : seulement les alertes de ces sites
      const scope = app.localScope(sess);
      if (scope) {
        const a = app.alerts(false).find((x) => app.notifier.keyOf(x) === key);
        if (!a || a.siteId === undefined || !scope.has(a.siteId)) return app.send(res, 403, { error: 'Cette alerte appartient à un autre site', restricted: true }, 'application/json', app.NO_STORE);
      }
      const r = parts[2] === 'ack' ? app.notifier.ack(key, actor) : parts[2] === 'snooze' ? app.notifier.snooze(key, b.hours, actor) : app.notifier.unack(key, actor);
      return app.send(res, 200, { ack: r ? { kind: r.kind, at: r.at, until: r.until || null } : null }, 'application/json', app.NO_STORE);
    } catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
  }
  return SUIVANT;
};

// Les ajouts enregistrés avant le 24 déc. 2026 commençaient par le fabricant : il n'est plus affiché
const FABRICANT = /^(?:chemin RTSP|Hikvision|HIKVISION|Dahua|ZKTeco)\b[^·]*·\s*/;
const sansFabricant = (e) => (e.kind === 'added' && FABRICANT.test(e.detail || '') ? { ...e, detail: e.detail.replace(FABRICANT, '') } : e);

exports.journal = async (app, ctx) => {
  const { res, url, parts, sess, ip, M, full, deny, can } = ctx;
  // Dernière lecture du journal par ce compte : GET /api/events/read · POST /api/events/read (lu jusqu'à maintenant)
  if (parts[1] === 'events' && parts[2] === 'read' && !parts[3] && (M === 'GET' || M === 'POST')) {
    if (!sess) return deny();
    return app.send(res, 200, { at: M === 'POST' ? app.eventReads.mark(sess.username) : app.eventReads.at(sess.username) }, 'application/json', app.NO_STORE);
  }
  if (parts[1] === 'events' && M === 'GET') {
      if (!sess) return deny();
      const mine = app.internetEvents(sess, ip, can('admin') ? app.events : app.events.filter((e) => e.kind !== 'login' && e.kind !== 'account'));
      if (full) return app.send(res, 200, mine.slice(-Math.min(Number(url.searchParams.get('limit')) || 50, 500)).reverse().map(sansFabricant), 'application/json', app.NO_STORE);
      return app.send(res, 200, app.internetEvents(sess, ip, app.events.filter((e) => !app.PRIVATE_KINDS.has(e.kind))).slice(-50).reverse().map(sansFabricant).map(({ by, detail, ...e }) => ({ ...e, detail: noIp(detail) })), 'application/json', app.NO_STORE);
    }
  return SUIVANT;
};
