'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const http = require('http');
const https = require('https');
const { discoverSecurity } = require('../../recherche/adapter/decouverte-appareils');
const { MAIN: MAIN_SITE } = require('../../sites/service/sites-locaux');
const { SUIVANT } = require('../../../core/controller/suivant');
const { toSvg } = require('../../comptes/service/qr');

// Page ouverte par le QR code, sans session : GET /api/photo (le lien vaut-il encore ?) · POST /api/photo { photo }.
// Le jeton passe dans un en-tête (jamais dans l'adresse, qui finit dans les journaux) et est vérifié avant de lire la photo.
exports.photoMobile = async (app, { req, res, parts, M }) => {
  if (parts[1] !== 'photo' || parts.length !== 2) return SUIVANT;
  const send = (code, body) => app.send(res, code, body, 'application/json', { 'Cache-Control': 'no-store' });
  const token = String(req.headers['x-yax-lien'] || ''), link = app.photoLinks.peek(token);
  if (!link) return send(404, { error: "Ce lien n'est plus valable. Demandez un nouveau QR code sur l'ordinateur." });
  if (M === 'GET') return send(200, { expiresAt: link.expiresAt });
  if (M !== 'POST') return send(405, { error: 'Méthode non prise en charge' });
  try {
    const { photo } = await app.readJson(req, 400000);
    if (!app.photoLinks.peek(token)) return send(404, { error: "Ce lien a déjà servi." });
    const u = app.access.setFace(link.userId, photo);
    app.photoLinks.drop(token);
    app.logEvent('acces', 'user', `Photo ajoutée depuis un téléphone : ${u.name}`, `matricule ${u.id}`, link.by);
    return send(200, { ok: true });
  } catch (e) { return send(e.status || 500, { error: e.message }); }
};

exports.acces = async (app, ctx) => {
  const { req, res, url, parts, secure, sess, ip, actor, M, full, can } = ctx;
  // Compte limité depuis Internet (lib/acces-internet.js) : l'état des terminaux, ni passages, ni personnes, ni chiffres
  const limited = (t) => Boolean(t) && app.internetLimited(sess, ip, 'acces', app.localSites.of(t.cfg));
  if (parts[1] === 'access') {
      // Réponses lisibles par la seule page de la passerelle (pas d'en-tête CORS ouvert : données personnelles)
      const sendA = (code, body, type, extra = {}) => app.send(res, code, body, type, { ...(sess ? app.NO_STORE : {}), ...extra });
      const [a, b, c, d] = parts.slice(2).map(decodeURIComponent);
      const need = (cap = 'operate') => { if (!sess) throw app.httpError(401, 'Connexion à l’espace client requise'); if (!can(cap)) throw app.httpError(403, app.auth.capError(cap)); };
      try {
        if (!a && M === 'GET') {
          const st = app.access.status(full);
          if (!app.internetLimitedAny(sess, ip, 'acces')) return sendA(200, st);
          const { detected, adms, ...rest } = st;
          return sendA(200, { ...rest, counts: null, restricted: true, terminals: st.terminals.map((x) => (limited(app.access.terminals.get(x.id)) ? app.stateTerminal(app.access.terminals.get(x.id)) : x)) });
        }
        if (a === 'events' && M === 'GET') {
          return sendA(200, app.access.events({ limit: url.searchParams.get('limit'), terminal: url.searchParams.get('terminal'),
            user: url.searchParams.get('user'), refused: url.searchParams.get('refused') === '1', names: full }).filter((e) => !limited(app.access.terminals.get(e.terminal))));
        }
        // Pointage du jour en chiffres seulement (supervision sans session) : ni nom, ni matricule, ni heure individuelle
        if (a === 'attendance-today' && M === 'GET') {
          if (app.internetLimitedAny(sess, ip, 'acces')) throw app.httpError(403, 'Contenu non autorisé depuis Internet');
          return sendA(200, app.attendance.today());
        }
        need();
        if (a === 'export.xlsx' && M === 'POST') {
          need('manage');
          const days = Math.min(Math.max(Number((await app.readJson(req)).days) || 30, 1), 366);
          return sendA(200, app.accessReport(days, 'xlsx').buffer, app.XLSX_MIME, { 'Content-Disposition': `attachment; filename="yaxaanaal-acces-${days}j-${app.stamp()}.xlsx"` });
        }
        if (a === 'export.pdf' && M === 'POST') {
          need('manage');
          const days = Math.min(Math.max(Number((await app.readJson(req)).days) || 30, 1), 366);
          return sendA(200, app.accessReport(days, 'pdf').buffer, 'application/pdf', { 'Content-Disposition': `attachment; filename="yaxaanaal-acces-${days}j-${app.stamp()}.pdf"` });
        }
        // Pointage (gestionnaire) : GET attendance?date= | month?ym= | settings · POST settings | fix | export.xlsx
        if (a === 'attendance') {
          need('manage');
          if (!b && M === 'GET') return sendA(200, app.attendance.day(url.searchParams.get('date') || ''));
          if (b === 'month' && M === 'GET') return sendA(200, app.attendance.month(url.searchParams.get('ym') || ''));
          if (b === 'settings' && M === 'GET') return sendA(200, app.attendance.settings());
          if (b === 'settings' && M === 'POST') {
            const body = await app.readJson(req);
            const s = app.attendance.setSettings(body);
            app.logEvent('acces', 'user', 'Horaires de pointage modifiés', body.service ? `service ${String(body.service).slice(0, 60)}` : `tolérance ${s.tolerance} min`, actor);
            return sendA(200, s);
          }
          if (b === 'fix' && M === 'POST') {
            const body = await app.readJson(req), u = app.access.getUser(String(body.userId || ''));
            const line = app.attendance.fix(u, body, actor);
            app.logEvent('acces', 'user', `Pointage corrigé : ${u.name}`, `${body.date} · ${line.reasonLabel || 'correction retirée'}`, actor);
            return sendA(200, line);
          }
          if (b === 'export.xlsx' && M === 'POST') {
            const { ym } = await app.readJson(req);
            return sendA(200, app.attendance.workbook(String(ym || '')), app.XLSX_MIME, { 'Content-Disposition': `attachment; filename="yaxaanaal-pointage-${String(ym).replace(/[^\d-]/g, '')}.xlsx"` });
          }
        }
        if (a === 'users') {
          need('manage'); // base des personnes : gestionnaire de site
          if (!b && M === 'GET') return sendA(200, app.access.users());
          if (!b && M === 'POST') return sendA(201, app.access.createUser(await app.readJson(req, 400000), actor));
          if (b && !c && M === 'POST') return sendA(200, app.access.updateUser(b, await app.readJson(req), actor));
          if (b && !c && M === 'DELETE') { app.access.removeUser(b, actor); return sendA(200, { ok: true }); }
          if (b && c === 'face') {
            if (d === 'link' && M === 'POST') {
              app.access.getUser(b);
              const { token, expiresAt } = app.photoLinks.create(b, actor);
              const link = `${secure ? 'https' : 'http'}://${req.headers.host}/photo#${token}`;
              const local = /^(localhost|127\.|\[::1\])/.test(String(req.headers.host || ''));
              return sendA(201, { url: link, qr: toSvg(link, { title: 'QR code à scanner avec le téléphone' }), expiresAt, local });
            }
            if (M === 'GET') {
              const img = app.access.faceOf(b);
              return img ? sendA(200, img, 'image/jpeg', { 'X-Content-Type-Options': 'nosniff' }) : sendA(404, { error: 'Aucune photo' });
            }
            if (M === 'DELETE') return sendA(200, app.access.clearFace(b));
            if (M === 'POST') {
              const body = await app.readJson(req, 400000);
              return sendA(200, body.terminal ? await app.access.captureFace(b, body.terminal) : { user: app.access.setFace(b, body.photo) });
            }
          }
          if (b && c === 'fingers') {
            if (M === 'POST') { const body = await app.readJson(req); return sendA(200, await app.access.enrollFinger(b, body.terminal, body.finger)); }
            if (M === 'DELETE' && d !== undefined) return sendA(200, app.access.clearFinger(b, d));
          }
        }
        if (a === 'terminals' && M !== 'GET') {
          // ouvrir, maintenir : tout compte · importer, resynchroniser : gestionnaire · ajouter, retirer, adresse : administrateur
          need(!c ? 'admin' : c === 'address' ? 'admin' : c === 'import' || c === 'sync' ? 'manage' : 'operate');
          // POST /api/access/terminals/discover { networks? } : terminaux du réseau (SADP, DHDiscover ; autres réseaux : pages, port 4370)
          if (b === 'discover' && !c && M === 'POST') {
            if (app.HOSTED) return sendA(409, { error: "La recherche des terminaux n'est pas disponible sur un serveur en ligne (contrôle d'accès : saisissez l'adresse)" });
            const sweep = app.scanNetworks(await app.readJson(req), actor);
            const isKnown = (ip, port, id) => app.knownAmong([...app.access.terminals.values()].map((x) => x.cfg).filter((c) => !c.via), ip, port, id);
            return sendA(200, app.scanReply(await app.runDeviceScan(app.scanKey('access', sweep), () => discoverSecurity('access', { isKnown, sweep }).then((x) => (app.lastScan.access = x)))));
          }
          if (!b && M === 'POST') {
            const body = await app.readJson(req), site = app.localSites.check(body.site);
            body.via = app.checkVia(body.via, "Contrôle d'accès");
            if (app.HOSTED && body.brand === 'zkteco') return sendA(409, { error: "Contrôle d'accès : les terminaux qui appellent la passerelle ne sont pas encore pris en charge sur un serveur en ligne" });
            const t = await app.access.addTerminal(body, actor);
            if (site) { app.setSite(t.id, site); app.saveConfig(); }
            return sendA(201, { ...t, site: site || MAIN_SITE });
          }
          if (b && !c && M === 'DELETE') { app.access.removeTerminal(b, actor); return sendA(200, { ok: true }); }
          if (b && c === 'open' && M === 'POST') { await app.access.openDoor(b, Number((await app.readJson(req)).door) || 1, actor); return sendA(200, { ok: true }); }
          if (b && c === 'hold' && M === 'POST') { const j = await app.readJson(req); await app.access.holdDoor(b, j.door, j.on, actor); return sendA(200, { ok: true }); }
          if (b && c === 'import' && M === 'POST') return sendA(200, await app.access.importUsers(b, actor));
          if (b && c === 'address' && M === 'POST') {
            const { address } = await app.readJson(req);
            // Sans adresse : ZKTeco qui appelle depuis une nouvelle adresse (confirmée) ; avec : Hikvision ou Dahua retrouvé
            // ailleurs par la dernière recherche
            if (!address) { app.access.adoptAddress(b, actor); return sendA(200, { ok: true }); }
            const t = app.access.term(b);
            const it = app.movedTarget('access', String(address), (x) => app.sameId(x, t.cfg));
            const port = it.address.includes(':') ? Number(it.address.split(':')[1]) : null;
            if ([...app.access.terminals.values()].some((x) => x !== t && x.cfg.host === it.ip && (x.cfg.port || null) === port)) throw app.httpError(409, 'Un autre terminal est déjà enregistré à cette adresse');
            return sendA(200, app.access.moveAddress(b, { host: it.ip, port }, actor));
          }
          if (b && c === 'sync' && M === 'POST') { const t = app.access.term(b); t.dirty = true; t.retryAt.clear(); t.userErr.clear(); return sendA(200, { ok: true }); }
        }
      } catch (e) { return sendA(e.status || 500, { error: e.message }); }
      return sendA(404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
