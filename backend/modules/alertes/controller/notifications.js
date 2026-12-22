'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.notifications = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] === 'notifications') {
      if (!can('admin')) return refuse('admin');
      const a = parts[2], b = parts[3], c = parts[4];
      try {
        if (!a && M === 'GET') return app.send(res, 200, app.notifier.publicView(), 'application/json', app.NO_STORE);
        if (!a && M === 'POST') { app.notifier.setEnabled((await app.readJson(req)).enabled !== false, actor); return app.send(res, 200, app.notifier.publicView()); }
        if (a === 'telegram' && !b && M === 'POST') { await app.notifier.setTelegram((await app.readJson(req)).token, actor); return app.send(res, 200, app.notifier.publicView()); }
        if (a === 'telegram' && b === 'chats' && M === 'POST') return app.send(res, 200, { chats: await app.notifier.telegramChats() }, 'application/json', app.NO_STORE);
        if (a === 'escalation' && !b && M === 'POST') { app.notifier.setEscalationScope((await app.readJson(req)).scope, actor); return app.send(res, 200, app.notifier.publicView()); }
        if (a === 'email' && !b && M === 'POST') { app.notifier.setEmail(await app.readJson(req), actor); return app.send(res, 200, app.notifier.publicView()); }
        if (a === 'recipients' && !b && M === 'POST') { app.notifier.addRecipient(await app.readJson(req), actor); return app.send(res, 201, app.notifier.publicView()); }
        if (a === 'recipients' && b && !c && M === 'POST') { app.notifier.updateRecipient(b, await app.readJson(req), actor); return app.send(res, 200, app.notifier.publicView()); }
        if (a === 'recipients' && b && !c && M === 'DELETE') { app.notifier.removeRecipient(b, actor); app.scheduledReports?.forgetRecipient(b); return app.send(res, 200, app.notifier.publicView()); }
        if (a === 'recipients' && b && c === 'test' && M === 'POST') { await app.notifier.test(b); return app.send(res, 200, app.notifier.publicView()); }
      } catch (e) { return app.send(res, e.status || (e.permanent ? 400 : 502), { error: e.message }); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
