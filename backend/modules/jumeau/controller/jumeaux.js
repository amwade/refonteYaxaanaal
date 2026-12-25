'use strict';
// Jumeaux numériques des pièces. Session et habilitation « Plans et photos » exigées pour chaque ressource, lecture comprise ;
// écriture : gestionnaire habilité. Les autres comptes habilités ne reçoivent que la version publiée. Toute écriture rend la fiche (GET :id).
//   GET  /api/twins?site=                    → { items, access } ; access : { <site>: null | grant | site | internet }
//   POST /api/twins?site=&name=&building=&rooms=<JSON>&scan=   corps : un scan GLB seul → 201 ; &check=1 : bilan, rien n'est écrit
//     Déjà sur ce site → 200 { already: true, restored: <fichiers absents remis en place> } ; dans un bilan : existing.lost
//   POST /api/twins/package?site=&check=1    corps : un paquet « .yaxjumeau.json » → bilan et géométrie pour l'aperçu, rien n'est écrit
//   POST /api/twins/package?site=&name=&building=&rooms=&twin= corps : le paquet → { already, restored, report, twin } (201 créé, 200 déjà là)
//   GET|POST|DELETE :id                      fiche · { name, building, rooms, scan } · suppression
//   POST :id/undo                            annule le dernier import, tant qu'il n'est pas publié
//   POST :id/publish { v | null } · :id/version { v } (version en travail) · :id/archive { archived } · DELETE :id/versions/:v
//   POST :id/model?scan=                     corps : nouveau scan GLB, en brouillon (positions à contrôler)
//   GET  :id/model?v=&source=1 · :id/furnished?v= · :id/package   scan affiché ou reçu · rendu aménagé · paquet complet (gestionnaire)
//   POST :id/floor { correct }
//   POST :id/photos { title, image, thumb } (JPEG en base64) · GET :id/photos/:p[/thumb] · DELETE :id/photos/:p
//   POST :id/marks { version, label, xyz, deviceId? } · POST :id/marks/:m { version, rev, xyz | reset | confirm, label, deviceId, sensors } · DELETE :id/marks/:m
//   GET  :id/marks/export · POST :id/marks/import { version, data, links? } (sans links : contrôle seul)
//   POST :id/views { version, name, view } · DELETE :id/views/:v
const { SUIVANT } = require('../../../core/controller/suivant');
const { FORBIDDEN, LIMITS, MAX } = require('../service/jumeaux');
const { publicFloor } = require('../service/glb');

const REASONS = { internet: "Plans et photos non autorisés depuis Internet : connectez-vous depuis le réseau local ou demandez l'accès à un administrateur" };

exports.jumeaux = async (app, ctx) => {
  const { req, res, url, parts, sess, ip, actor, M, full, deny, can, refuse } = ctx;
  if (parts[1] !== 'twins') return SUIVANT;
  if (!sess) return deny();
  const twins = app.twins, id = parts[2], what = parts[3], sub = parts[4], extra = parts[5];
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  const file = (data, type, name) => app.send(res, 200, data, type, { ...app.NO_STORE, 'X-Content-Type-Options': 'nosniff', 'Content-Length': data.length, ...(name && { 'Content-Disposition': `attachment; filename="${name}"` }) });
  const json = async (limit) => {
    const b = await app.readJson(req, limit);
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw app.httpError(400, 'Requête invalide');
    return b;
  };
  // Taille annoncée contrôlée avant de lire : la page reçoit une réponse claire au lieu d'une connexion coupée
  const tooBig = (limit) => { const n = Number(req.headers['content-length']); if (!(n >= 0)) throw app.httpError(411, 'Taille du fichier non annoncée'); if (n > limit) { res.setHeader('Connection', 'close'); throw app.httpError(413, `Fichier trop volumineux : ${Math.round(limit / 1e6)} Mo au plus`); } };
  const raw = async (limit) => { tooBig(limit); return app.readRaw(req, limit); };
  const open = (site) => { const why = app.interiorAccess(sess, ip, site); if (why) throw app.httpError(403, REASONS[why] || FORBIDDEN); };
  // Écriture : jamais depuis la vue de la supervision, qui reste en lecture seule
  const manage = full && can('manage'), q = (k) => url.searchParams.get(k) ?? undefined;
  const rooms = () => { try { return JSON.parse(q('rooms') || '[]'); } catch { throw app.httpError(400, 'Pièces invalides'); } };
  const answer = async () => {
    if (M !== 'GET' && !manage) return can('manage') ? send(403, { error: 'La supervision est en lecture seule' }) : refuse('manage');

    if (!id) {
      if (M === 'GET') {
        const asked = q('site'), access = {};
        for (const s of app.localSites.list()) { const why = app.interiorAccess(sess, ip, s.id); if (why !== 'site') access[s.id] = why; }
        return send(200, { items: twins.items.filter((t) => access[t.site] === null && (!asked || t.site === asked) && (manage || twins.open(t))).map((t) => twins.summary(t, manage)), access });
      }
      if (M === 'POST') {
        const site = app.localSites.check(q('site')) || 'principal';
        open(site);
        const buf = await raw(LIMITS.bytes);
        if (q('check') === '1') return send(200, await twins.reportScan(buf, site));
        const b = { site, name: q('name'), building: q('building'), rooms: rooms(), scan: q('scan') };
        const r = await twins.run(() => twins.add(buf, b, actor));
        return send(r.already ? 200 : 201, { ...twins.view(r.twin, true), already: r.already, restored: r.restored });
      }
      return SUIVANT;
    }
    if (id === 'package' && !what && M === 'POST') {
      const site = app.localSites.check(q('site')) || 'principal';
      open(site);
      const p = twins.readPackage(await raw(MAX.package));
      if (q('check') === '1') return send(200, { ...await twins.report(p, site), model: twins.drawing(p.model.info, publicFloor(p.model.floor)) });
      const b = { site, twin: q('twin'), name: q('name'), building: q('building'), rooms: rooms() };
      const r = await twins.run(() => twins.importPackage(p, b, actor));
      return send(r.already ? 200 : 201, { already: r.already, restored: r.restored, report: r.report, twin: twins.view(r.twin, true) });
    }

    const visible = () => { const t = twins.get(id); open(t.site); if (!manage && !twins.open(t)) throw app.httpError(403, FORBIDDEN); return t; };
    const t = visible(); // avant toute autre réponse : le modèle, chaque photo, chaque miniature et chaque export passent ici
    // Écriture : la fiche est relue à son tour dans la file, l'habilitation aussi
    const write = async (work) => { const x = await twins.run(() => work(visible())); return send(200, x ? twins.view(x, manage) : { ok: true, removed: true }); };
    if (!what) {
      if (M === 'GET') return send(200, twins.view(t, manage));
      if (M === 'POST') { const b = await json(); return write((x) => twins.update(x, b, actor)); }
      if (M === 'DELETE') return write((x) => twins.remove(x, actor));
    }
    if (what === 'undo' && !sub && M === 'POST') return write((x) => twins.undoImport(x, actor));
    if (what === 'publish' && !sub && M === 'POST') { const { v } = await json(); if (v !== null && !Number.isInteger(v)) throw app.httpError(400, 'Version manquante'); return write((x) => twins.publish(x, v, actor)); }
    if (what === 'archive' && !sub && M === 'POST') { const { archived } = await json(); return write((x) => twins.archive(x, archived, actor)); }
    if (what === 'version' && !sub && M === 'POST') { const { v } = await json(); return write((x) => twins.use(x, v, actor)); }
    if (what === 'versions' && sub && !extra && M === 'DELETE') return write((x) => twins.dropVersion(x, sub, actor));
    if (what === 'floor' && !sub && M === 'POST') { const { correct } = await json(); return write((x) => twins.setFloor(x, correct, actor)); }
    if ((what === 'model' || what === 'furnished') && !sub && M === 'GET') {
      const source = what === 'model' && q('source') === '1';
      if (source && !manage) return refuse('manage');
      const f = await twins.modelFile(t, manage ? q('v') || t.current : t.published, source ? 'source' : what === 'furnished' ? 'furnished' : 'scan');
      return file(f.data, 'model/gltf-binary', source && f.name);
    }
    if (what === 'model' && !sub && M === 'POST') { const buf = await raw(LIMITS.bytes); return write((x) => twins.replace(x, buf, q('scan'), actor)); }
    if (what === 'package' && !sub && M === 'GET') {
      if (!manage) return refuse('manage');
      const f = await twins.exportPackage(t);
      return file(f.data, 'application/json; charset=utf-8', f.name);
    }
    if (what === 'photos') {
      if (!sub && M === 'POST') { tooBig(9e6); const b = await json(9e6); return write((x) => twins.addPhoto(x, b, actor)); }
      if (sub && M === 'GET' && (!extra || extra === 'thumb')) return file(await twins.photoFile(t, sub, Boolean(extra)), 'image/jpeg');
      if (sub && !extra && M === 'DELETE') return write((x) => twins.dropPhoto(x, sub, actor));
    }
    if (what === 'marks') {
      if (sub === 'export' && M === 'GET') {
        if (!manage) return refuse('manage');
        const f = twins.exportMarks(t);
        return file(Buffer.from(JSON.stringify(f, null, 2)), 'application/json; charset=utf-8', `reperes-${f.scan.replace(/[^\w-]+/g, '-')}.json`);
      }
      if (sub === 'import' && M === 'POST') { const b = await json(); const r = await twins.run(() => twins.importMarks(visible(), b, actor)); return send(200, { ...r, twin: twins.view(twins.get(id), true) }); }
      if (!sub && M === 'POST') { const b = await json(); return write((x) => twins.addMark(x, b, actor)); }
      if (sub && !extra && M === 'POST') {
        const b = await json();
        return write((x) => {
          const m = twins.mark(x, decodeURIComponent(sub)), dev = b.deviceId && app.devices.get(b.deviceId);
          // Un réfrigérateur associé est protégé contre les arrêts (protection.js) ; ce qui l'en empêche se dit avant d'associer
          const guard = m.role === 'fridge' && dev && app.hasRelay(dev), why = guard && !app.isGuarded(dev) && app.guardConflict(dev);
          if (why) throw app.httpError(409, why);
          twins.setMark(x, m.id, b, actor);
          if (guard) app.guardDevice(dev, actor);
          return x;
        });
      }
      if (sub && !extra && M === 'DELETE') return write((x) => twins.dropMark(x, decodeURIComponent(sub), actor));
    }
    if (what === 'views') {
      if (!sub && M === 'POST') { const b = await json(); return write((x) => twins.addView(x, b, actor)); }
      if (sub && !extra && M === 'DELETE') return write((x) => twins.dropView(x, sub, actor));
    }
    return SUIVANT;
  };
  // « await » : une écriture refusée dans la file doit arriver ici, avec son vrai code
  try { return await answer(); } catch (e) { return e instanceof URIError ? send(400, { error: 'Adresse invalide' }) : send(e.status || 500, { error: e.status ? e.message : 'Erreur interne de la passerelle', ...e.extra }); }
};
