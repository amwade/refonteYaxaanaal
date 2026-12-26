'use strict';
// Routes HTTP des compteurs généraux : droits, lecture de la requête, réponse.
const { MAIN: MAIN_SITE } = require('../../sites/service/sites-locaux');
const { SUIVANT } = require('../../../core/controller/suivant');
const { checkPhases, phasesOf, readStatus } = require('../service/compteurs');
const { parseStep } = require('../service/compteur-export');
const { PROTOCOL: LOCAL_KEY, VERSIONS, probe } = require('../adapter/cle-locale');
const { PROTOCOL: ONLINE, CENTRES, OnlineClient } = require('../adapter/service-en-ligne');
const { discoverMeters } = require('../../recherche/adapter/decouverte-compteurs');

// Relevé d'essai : la mesure doit correspondre au nombre de phases choisi, sinon 422 et rien n'est changé
async function checkMeasure(app, client, phases) {
  let status;
  try { status = await client.call('Shelly.GetStatus'); } catch (e) {
    throw app.httpError(502, `Connexion impossible : ${e.message.charAt(0).toLowerCase()}${e.message.slice(1).replace(/\.?$/, '.')}`);
  }
  if (!readStatus(status, phases)) {
    throw app.httpError(422, phases === 1 ? 'Ce module ne donne pas de mesure monophasée : il faut un compteur monophasé, ou un module qui mesure la puissance'
      : 'Ce module ne mesure pas en triphasé : il faut un compteur triphasé réglé sur trois phases');
  }
}

// Adresse, mot de passe et boîtier d'un compteur du réseau, puis essai de la connexion : rien n'est enregistré sans mesure
async function readTarget(app, body, self = null, phases = 3) {
  const host = String(body.host || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!host) throw app.httpError(400, 'Adresse IP requise');
  if (app.isLink(host)) throw app.httpError(400, 'Adresse IP invalide');
  const via = body.via ? String(body.via) : null;
  if (via) app.checkVia(via, 'Compteur');
  else if (app.HOSTED) throw app.httpError(409, "Sur un serveur en ligne, le compteur s'ajoute par Internet ou à travers un boîtier de site");
  const same = (c) => c.host === host && (c.via || null) === via && c.id !== self;
  const used = [...app.devices.values()].map((d) => d.cfg).find(same) || app.meters.list().find(same) || app.solar.list().find(same);
  if (used) throw app.httpError(409, `Ce module est déjà enregistré : ${used.name}`);
  if (body.protocol === LOCAL_KEY) return readLocalKey(app, body, { host, via }, phases);
  const password = body.password ? String(body.password) : '';
  await checkMeasure(app, app.meterClient({ host, password, via }), phases);
  return { host, password, ...(via ? { via } : {}) };
}

// Compteur à clé locale : identifiant et clé vérifiés, puis premier relevé. La clé est gardée comme un mot de passe, jamais rendue.
async function readLocalKey(app, body, { host, via }, phases) {
  if (phases !== 1) throw app.httpError(422, 'Un compteur à clé locale se lit en monophasé seulement : choisissez « Monophasé »');
  const deviceId = String(body.deviceId || '').trim(), key = String(body.password || '').trim(), version = body.version ? String(body.version) : null;
  if (!/^[\w-]{8,40}$/.test(deviceId)) throw app.httpError(400, "Identifiant de l'appareil invalide : 8 à 40 lettres et chiffres");
  if (!/^[\x21-\x7e]{16}$/.test(key)) throw app.httpError(400, 'Clé locale invalide : elle a exactement 16 signes, sans espace');
  if (version && !VERSIONS.includes(version)) throw app.httpError(400, `Version de protocole non prise en charge : ${VERSIONS.join(', ')} seulement`);
  try {
    const found = await probe({ host, key, deviceId, via, version });
    return { protocol: LOCAL_KEY, host, password: key, deviceId, ...found, ...(via ? { via } : {}) };
  } catch (e) {
    throw app.httpError(e.unknown ? 422 : 502, e.unknown || e.auth ? e.message : `Connexion impossible : ${e.message}`);
  }
}
// Compteur lu par le service en ligne de son fabricant : accès vérifiés, puis dernières mesures lues. L'Access Secret est gardé comme un
// mot de passe et l'Access ID avec lui : ni l'un ni l'autre n'est rendu.
async function readOnline(app, body, self, phases) {
  if (phases !== 1) throw app.httpError(422, 'Un compteur lu par le service en ligne de son fabricant se lit en monophasé seulement : choisissez « Monophasé »');
  const t = (k) => String(body[k] || '').trim(), centre = t('centre'), accessId = t('accessId'), password = t('password'), deviceId = t('deviceId');
  if (!Object.hasOwn(CENTRES, centre)) throw app.httpError(400, 'Choisissez le centre de données du projet');
  if (!/^[\w-]{8,64}$/.test(accessId)) throw app.httpError(400, 'Access ID invalide : 8 à 64 lettres et chiffres');
  if (!/^[\x21-\x7e]{16,128}$/.test(password)) throw app.httpError(400, 'Access Secret invalide : 16 signes au moins, sans espace');
  if (!/^[A-Za-z0-9]{8,40}$/.test(deviceId)) throw app.httpError(400, 'Device ID invalide : 8 à 40 lettres et chiffres');
  const host = `en-ligne:${deviceId}`, used = app.meters.list().find((c) => c.host === host && c.id !== self);
  if (used) throw app.httpError(409, `Ce compteur est déjà enregistré : ${used.name}`);
  try { await new OnlineClient({ centre, accessId, secret: password, deviceId }).call('Shelly.GetStatus'); } catch (e) { throw app.httpError(e.unknown ? 422 : 502, e.message); }
  return { protocol: ONLINE, host, centre, accessId, password, deviceId };
}
const keepOnline = (cfg, b) => Object.fromEntries(['centre', 'accessId', 'password', 'deviceId'].map((k) => [k, b[k] || cfg[k]]));
const onlineMoved = (cfg, b) => ['centre', 'accessId', 'deviceId'].some((k) => b[k] && b[k] !== cfg[k]) || Boolean(b.password);
// Premier relevé d'un compteur qu'on vient d'ajouter : la lecture d'une journée d'envois peut durer, elle se finit après la réponse
const firstPoll = (app, id) => Promise.race([app.meters.poll(id), new Promise((r) => { setTimeout(r, 6000).unref(); })]);

// Réglage d'un compteur : son type de connexion ne change pas, un champ laissé vide garde l'ancienne valeur
const keepAccess = (cfg, b) => (cfg.protocol === LOCAL_KEY
  ? { protocol: LOCAL_KEY, deviceId: b.deviceId || cfg.deviceId, version: b.version || (b.deviceId && b.deviceId !== cfg.deviceId ? null : cfg.version), password: b.password || cfg.password }
  : { password: b.password || cfg.password });
const accessMoved = (cfg, b, host, via) => host !== cfg.host || Boolean(b.password) || via !== (cfg.via || '') || Boolean(cfg.protocol === LOCAL_KEY && b.deviceId && b.deviceId !== cfg.deviceId);

// Repris par la production solaire (controller/solaire.js) : même module, mêmes vérifications
exports.readTarget = readTarget;
exports.checkMeasure = checkMeasure;
exports.keepAccess = keepAccess;
exports.accessMoved = accessMoved;

exports.compteurs = async (app, ctx) => {
  const { req, res, url, parts, sess, actor, M, full, deny, can, refuse } = ctx;
  if (parts[1] !== 'meters') return SUIVANT;
  const id = parts[2] ? decodeURIComponent(parts[2]) : null, action = parts[3];
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  if (!id && M === 'GET') return send(200, app.meters.list().map((m) => app.meterView(m.id, full)));
  // Courbe et profil : lecture libre comme la liste (puissances seulement, rien de technique)
  if (id && (action === 'curve' || action === 'profile') && M === 'GET') {
    if (!app.meters.has(id)) return send(404, { error: 'Compteur inconnu' });
    const m = app.meters.get(id), c = app.meters.contract(m), now = Date.now();
    if (action === 'curve') {
      const hours = [24, 168].includes(Number(url.searchParams.get('hours'))) ? Number(url.searchParams.get('hours')) : 24;
      return send(200, { hours, from: now - hours * 3600000, to: now, points: app.meters.curve(m, now - hours * 3600000, now + 1, now),
        subscribedKw: c.subscribedKw, alertPct: c.alertPct, peakStart: c.peakStart, peakEnd: c.peakEnd });
    }
    const days = [7, 30].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
    return send(200, { days, hours: app.meters.profile(m, now - days * 86400000, now + 1, now), subscribedKw: c.subscribedKw, peakStart: c.peakStart, peakEnd: c.peakEnd });
  }
  if (!sess) return deny();
  try {
    // Compteurs à clé locale qui s'annoncent sur le réseau de la passerelle (écoute seule, 15 s)
    if (id === 'discover' && !action && M === 'POST') {
      if (!can('admin')) return refuse('admin');
      if (app.HOSTED) return send(409, { error: "Un serveur en ligne n'est pas sur le réseau du compteur : saisissez son adresse, et choisissez le boîtier du site" });
      const r = await app.runDeviceScan('compteurs', () => discoverMeters());
      const known = (a) => { const c = [...app.meters.list(), ...app.solar.list()].find((m) => m.deviceId === a.deviceId); return c ? { name: c.name, ...(c.host !== a.address && !c.via ? { moved: c.host } : {}) } : null; };
      return send(200, { ...r, items: r.items.map((a) => ({ ...a, known: known(a) })) });
    }
    if (!id && M === 'POST') {
      if (!can('admin')) return refuse('admin');
      const b = await app.readBody(req), site = app.localSites.check(b.site);
      const taken = app.meters.list().find((m) => app.localSites.of(m) === (site || MAIN_SITE));
      if (taken) return send(409, { error: `Ce site a déjà un compteur général : ${taken.name}` });
      const name = String(b.name || '').trim().slice(0, 80) || 'Compteur général';
      const phases = 'phases' in b ? checkPhases(b.phases) : 3;
      const cfg = { id: app.meters.newId(name), name, ...(site ? { site } : {}), phases, addedAt: Date.now() };
      let link = null;
      if (b.internet === true) {
        if (!app.httpsReady()) return send(409, { error: 'HTTPS indisponible : la liaison par Internet passe uniquement par HTTPS (Administration → Passerelles et intégrations → Accès à distance et HTTPS)' });
        if (app.config.links.length >= 1000) return send(409, { error: 'Trop de modules raccordés par Internet sur cette passerelle (1 000 au plus)' });
        link = app.liens.create();
        cfg.host = `lien:${link.id}`;
      } else Object.assign(cfg, await (b.protocol === ONLINE ? readOnline(app, b, null, phases) : readTarget(app, b, null, phases)));
      app.meters.add(cfg);
      app.logEvent(cfg.id, 'admin', `${name} : compteur général ajouté`, [phases === 1 && 'monophasé', link ? 'par Internet' : cfg.protocol === ONLINE ? 'service en ligne du fabricant' : cfg.via ? `boîtier « ${app.boxName(cfg.via)} »` : cfg.host].filter(Boolean).join(' · '), actor);
      await firstPoll(app, cfg.id);
      return send(201, { ...app.meterView(cfg.id, true), ...(link ? app.linkInfo(req, link.token, name) : {}) });
    }
    if (!id || !app.meters.has(id)) return send(404, { error: 'Compteur inconnu' });
    const cfg = app.meters.cfg(id);
    const step = url.searchParams.get('step');
    if ((action === 'export.csv' || action === 'export.xlsx') && !parts[4] && M === 'GET') {
      if (!can('manage')) return refuse('manage');
      const par = (k) => (url.searchParams.has(k) && Number.isFinite(Number(url.searchParams.get(k))) ? Number(url.searchParams.get(k)) : null);
      const to = par('to') ?? Date.now(), from = par('from') ?? to - 30 * 86400000;
      if (!(from < to) || to - from > 400 * 86400000) return send(400, { error: 'Période invalide (400 jours au plus)' });
      const xlsx = action === 'export.xlsx', f = app.meterDataFile(id, { from, to, step: step || xlsx ? parseStep(step || '60') : null }, xlsx ? 'xlsx' : 'csv');
      return app.send(res, 200, f.buffer, f.type, { 'Content-Disposition': `attachment; filename="${f.name}"`, ...app.NO_STORE });
    }
    if ((action === 'report.pdf' || action === 'report.xlsx') && !parts[4] && M === 'GET') {
      if (!can('manage')) return refuse('manage');
      const f = app.meterReportFile(id, url.searchParams.get('month') || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`, action === 'report.pdf' ? 'pdf' : 'xlsx', Date.now(), step ? parseStep(step) : null);
      return app.send(res, 200, f.buffer, f.type, { 'Content-Disposition': `attachment; filename="${f.name}"`, ...app.NO_STORE });
    }
    if (action === 'invoices') {
      if (!can('manage')) return refuse('manage');
      try {
        if (!parts[4] && M === 'GET') return send(200, app.invoices.list(id));
        if (!parts[4] && M === 'POST') {
          const inv = app.invoices.add(id, await app.readBody(req), actor);
          app.logEvent(id, 'settings', `${cfg.name} : facture Senelec du ${inv.from} au ${inv.to} saisie`, '', actor);
          return send(201, app.invoices.list(id));
        }
        if (parts[4] && M === 'DELETE') {
          app.invoices.remove(id, decodeURIComponent(parts[4]));
          app.logEvent(id, 'settings', `${cfg.name} : facture Senelec retirée`, '', actor);
          return send(200, app.invoices.list(id));
        }
      } catch (e) { return send(e.status || 500, { error: e.message }); }
    }
    if (action === 'shed' && !parts[4] && M === 'GET') {
      if (!can('manage')) return refuse('manage');
      return send(200, app.shedder.view(id));
    }
    if (action === 'shed' && !parts[4] && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      await app.shedder.setSettings(id, await app.readBody(req), actor);
      return send(200, app.shedder.view(id));
    }
    if (action === 'contract' && !parts[4] && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      app.meters.setContract(id, await app.readBody(req));
      app.logEvent(id, 'settings', `${cfg.name} : abonnement modifié`, '', actor);
      return send(200, app.meterView(id, true));
    }
    if (!can('admin')) return refuse('admin');
    if (action === 'settings' && !parts[4] && M === 'POST') {
      const b = await app.readBody(req);
      const name = 'name' in b ? String(b.name || '').trim().slice(0, 80) : cfg.name;
      if (!name) return send(400, { error: 'Nom requis' });
      const phases = 'phases' in b ? checkPhases(b.phases) : phasesOf(cfg), rephased = phases !== phasesOf(cfg);
      const online = cfg.protocol === ONLINE, moved = online ? onlineMoved(cfg, b) : !app.isLink(cfg.host) && b.host && accessMoved(cfg, b, b.host, b.via || '');
      const target = !moved ? null : online ? await readOnline(app, keepOnline(cfg, b), id, phases) : await readTarget(app, { host: b.host, via: b.via, ...keepAccess(cfg, b) }, id, phases);
      // Nombre de phases seul : essayé sur le module en place. Un compteur par Internet jamais raccordé n'a encore rien à montrer : le choix
      // est gardé, le premier relevé dira si la mesure manque
      if (rephased && !target && !(app.isLink(cfg.host) && app.liens.state(app.linkIdOf(cfg.host))?.state === 'waiting')) await checkMeasure(app, app.meters.get(id).client, phases);
      cfg.name = name;
      if (rephased) cfg.phases = phases;
      if (target) { delete cfg.via; Object.assign(cfg, target); app.meters.reconnect(id); }
      app.saveConfig();
      app.logEvent(id, 'admin', `${name} : compteur modifié`, [target && (online ? 'accès au service en ligne' : 'adresse'), rephased && (phases === 1 ? 'monophasé' : 'triphasé')].filter(Boolean).join(', ') || 'nom', actor);
      if (rephased) app.meters.get(id).retry = null; // la mesure vient de répondre
      if (target || rephased) await firstPoll(app, id);
      return send(200, app.meterView(id, true));
    }
    if (action === 'link' && !parts[4] && M === 'POST') {
      if (!app.isLink(cfg.host)) return send(409, { error: "Ce compteur n'est pas raccordé par Internet" });
      const token = app.liens.renew(app.linkIdOf(cfg.host));
      app.logEvent(id, 'admin', `${cfg.name} : nouvelle adresse de raccordement`, '', actor);
      return send(200, app.linkInfo(req, token, cfg.name));
    }
    if (!action && M === 'DELETE') {
      if (app.isLink(cfg.host)) app.liens.remove(app.linkIdOf(cfg.host));
      await app.shedder.releaseAll(id, 'compteur retiré');
      app.shedder.forgetMeter(id);
      app.invoices.forgetMeter(id);
      app.scheduledReports?.forgetMeter(id);
      app.meters.remove(id);
      app.logEvent(id, 'admin', `${cfg.name} : compteur général retiré`, 'Ses mesures sont effacées', actor);
      return send(200, { ok: true });
    }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return send(404, { error: 'Route inconnue' });
};
