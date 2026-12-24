'use strict';
// Routes HTTP des compteurs généraux : droits, lecture de la requête, réponse.
const { MAIN: MAIN_SITE } = require('../../sites/service/sites-locaux');
const { SUIVANT } = require('../../../core/controller/suivant');
const { checkPhases, phasesOf, readStatus } = require('../service/compteurs');
const { parseStep } = require('../service/compteur-export');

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
  const password = body.password ? String(body.password) : '';
  await checkMeasure(app, app.meterClient({ host, password, via }), phases);
  return { host, password, ...(via ? { via } : {}) };
}

// Repris par la production solaire (controller/solaire.js) : même module, mêmes vérifications
exports.readTarget = readTarget;
exports.checkMeasure = checkMeasure;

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
      } else Object.assign(cfg, await readTarget(app, b, null, phases));
      app.meters.add(cfg);
      app.logEvent(cfg.id, 'admin', `${name} : compteur général ajouté`, [phases === 1 && 'monophasé', link ? 'par Internet' : cfg.via ? `boîtier « ${app.boxName(cfg.via)} »` : cfg.host].filter(Boolean).join(' · '), actor);
      await app.meters.poll(cfg.id);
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
      const moved = !app.isLink(cfg.host) && b.host && (b.host !== cfg.host || b.password || (b.via || '') !== (cfg.via || ''));
      const target = moved ? await readTarget(app, { host: b.host, password: b.password || cfg.password, via: b.via }, id, phases) : null;
      // Nombre de phases seul : essayé sur le module en place. Un compteur par Internet jamais raccordé n'a encore rien à montrer : le choix
      // est gardé, le premier relevé dira si la mesure manque
      if (rephased && !target && !(app.isLink(cfg.host) && app.liens.state(app.linkIdOf(cfg.host))?.state === 'waiting')) await checkMeasure(app, app.meters.get(id).client, phases);
      cfg.name = name;
      if (rephased) cfg.phases = phases;
      if (target) { delete cfg.via; Object.assign(cfg, target); app.meters.reconnect(id); }
      app.saveConfig();
      app.logEvent(id, 'admin', `${name} : compteur modifié`, [target && 'adresse', rephased && (phases === 1 ? 'monophasé' : 'triphasé')].filter(Boolean).join(', ') || 'nom', actor);
      if (rephased) app.meters.get(id).retry = null; // la mesure vient de répondre
      if (target || rephased) await app.meters.poll(id);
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
