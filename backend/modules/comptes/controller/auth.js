'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { ROLES } = require('../service/auth');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.auth = async (app, ctx) => {
  const { req, res, parts, ip, where, secure, sess, actor, M, deny, can, refuse } = ctx;
  if (parts[1] === 'auth') {
      const a = parts[2], b = parts[3] ? decodeURIComponent(parts[3]) : null, c = parts[4];
      // Session d'activation (double authentification exigée des administrateurs, pas encore activée) : me, logout, touch, 2fa/start|enable
      const pend = sess || app.auth.session(req, ip, { pending: true });
      const cookieRes = (r) => { if (pend) app.auth.close(pend, secure); return app.send(res, 200, { user: r.user }, 'application/json', { 'Set-Cookie': r.cookie, ...app.NO_STORE }); };
      try {
        if (a === 'me' && M === 'GET') {
          const acc = pend ? app.auth.find(pend.username) : null;
          return app.send(res, 200, { configured: app.auth.configured, local: ip === 'local', firstRun: app.firstRunAccess(ip), reset: app.auth.configured && app.auth.mailReady(),
            lan: app.isLan(ip), secure, frontLogin: app.frontNeedsLogin(ip), lockedUntil: app.auth.lockOf(ip),
            user: acc ? { ...app.auth.publicAccount(acc), mustEnroll: pend.mustEnroll, can: { operate: can('operate'), manage: can('manage'), admin: can('admin') } } : null,
            until: app.auth.until(pend) }, 'application/json', app.NO_STORE);
        }
        if (a === 'login' && M === 'POST') {
          const r = await app.auth.login(await app.readJson(req), ip, where, secure);
          return r.need2fa ? app.send(res, 200, { need2fa: true, ticket: r.ticket }, 'application/json', app.NO_STORE) : cookieRes(r);
        }
        if (a === 'login2' && M === 'POST') return cookieRes(await app.auth.login2(await app.readJson(req), ip, where, secure));
        if (a === 'setup' && M === 'POST') {
          const body = await app.readJson(req), mode = app.firstRunAccess(ip);
          if (app.auth.configured) throw app.httpError(409, 'Un compte existe déjà : connectez-vous');
          if (mode === 'code') app.setupCode.check(body.code, ip, where);
          const r = await app.auth.setup(body, ip, Boolean(mode), mode === 'code' ? `${where} · code de mise en service` : where, secure);
          app.setupCode.clear();
          return cookieRes(r);
        }
        if (a === 'forgot' && M === 'POST') {
          const r = app.auth.forgot((await app.readJson(req)).login, ip, where);
          if (r) app.sendResetCode(r);
          return app.send(res, 200, { ok: true }, 'application/json', app.NO_STORE);
        }
        if (a === 'reset' && M === 'POST') {
          const r = await app.auth.resetWithCode(await app.readJson(req), ip, where);
          return app.send(res, 200, { ok: true, totp: r.totp }, 'application/json', app.NO_STORE);
        }
        if (a === 'logout' && M === 'POST') return app.send(res, 200, { ok: true }, 'application/json', { 'Set-Cookie': app.auth.close(pend, secure), ...app.NO_STORE });
        if (!pend) return deny();
        if (a === 'touch' && M === 'POST') return app.send(res, 200, { until: app.auth.until(pend) }, 'application/json', app.NO_STORE);
        if (a === '2fa' && b === 'start' && !c && M === 'POST') return app.send(res, 200, await app.auth.startEnroll(pend, await app.readJson(req), pend.mustEnroll), 'application/json', app.NO_STORE);
        if (a === '2fa' && b === 'enable' && !c && M === 'POST') return app.send(res, 200, app.auth.enableTotp(pend, await app.readJson(req), `${pend.name} · ${where}`), 'application/json', app.NO_STORE);
        if (!sess) return app.send(res, 403, { error: 'Activez la double authentification pour continuer : elle est exigée des administrateurs', enroll2fa: true }, 'application/json', app.NO_STORE);
        if (a === '2fa' && b === 'disable' && !c && M === 'POST') { await app.auth.disableTotp(sess, await app.readJson(req), actor); return app.send(res, 200, { ok: true }, 'application/json', app.NO_STORE); }
        if (a === '2fa' && b === 'codes' && !c && M === 'POST') return app.send(res, 200, await app.auth.renewBackupCodes(sess, await app.readJson(req), actor), 'application/json', app.NO_STORE);
        if (a === 'name' && !b && M === 'POST') return app.send(res, 200, await app.auth.setOwnName(sess, await app.readJson(req), actor), 'application/json', app.NO_STORE);
        if (a === 'email' && !b && M === 'POST') return app.send(res, 200, await app.auth.setOwnEmail(sess, await app.readJson(req), actor), 'application/json', app.NO_STORE);
        if (a === 'password' && M === 'POST') { await app.auth.changeOwn(sess, await app.readJson(req), actor); return app.send(res, 200, { ok: true }); }
        const by = { username: sess.username, name: sess.name, token: sess.token, actor };
        if (['accounts', 'policy', 'support'].includes(a)) {
          if (!can('admin')) return refuse('admin');
          // L'accès support ne crée, ne modifie ni ne supprime aucun compte : il ne peut pas se prolonger lui-même
          if (sess.support && M !== 'GET') return app.send(res, 403, { error: "L'accès support ne gère pas les comptes" }, 'application/json', app.NO_STORE);
        }
        if (a === 'policy' && !b && M === 'POST') return app.send(res, 200, app.auth.setPolicy(await app.readJson(req), by), 'application/json', app.NO_STORE);
        if (a === 'support' && !b && M === 'POST') return app.send(res, 201, await app.auth.openSupport(await app.readJson(req), by), 'application/json', app.NO_STORE);
        if (a === 'support' && !b && M === 'DELETE') { app.auth.closeSupport(by); return app.send(res, 200, { ok: true }, 'application/json', app.NO_STORE); }
        if (a === 'accounts') {
          if (!b && M === 'GET') return app.send(res, 200, { accounts: app.auth.list(), roles: Object.entries(ROLES).map(([id, r]) => ({ id, label: r.label, text: r.text })), sites: app.sites.names(),
            policy: app.auth.policy(), mail: app.auth.mailReady() }, 'application/json', app.NO_STORE);
          if (b && c === 'email' && M === 'POST') return app.send(res, 200, app.auth.setEmail(b, (await app.readJson(req)).email, by));
          if (b && c === '2fa' && M === 'DELETE') return app.send(res, 200, app.auth.resetTotp(b, by));
          if (b && c === 'sites' && M === 'POST') return app.send(res, 200, app.auth.setSites(b, (await app.readJson(req)).sites, by));
          if (b && c === 'interiors' && M === 'POST') return app.send(res, 200, app.auth.setInteriors(b, (await app.readJson(req)).sites, by));
          if (b && c === 'internet' && M === 'POST') return app.send(res, 200, app.auth.setInternet(b, await app.readJson(req), by));
          if (b && c === 'role' && M === 'POST') return app.send(res, 200, app.auth.setRole(b, (await app.readJson(req)).role, by));
          if (!b && M === 'POST') return app.send(res, 201, await app.auth.create(await app.readJson(req), by));
          if (b && !c && M === 'DELETE') { app.auth.remove(b, by); app.forgetGuardAccount(b); return app.send(res, 200, { ok: true }); }
          if (b && c === 'password' && M === 'POST') { await app.auth.resetPassword(b, (await app.readJson(req)).password, by); return app.send(res, 200, { ok: true }); }
        }
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
