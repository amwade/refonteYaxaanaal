'use strict';
// Routes HTTP de la production solaire. GET libre (vue réduite) ; ajout, réglages et retrait : administrateur.
const { MAIN: MAIN_SITE } = require('../../sites/service/sites-locaux');
const { SUIVANT } = require('../../../core/controller/suivant');
const { checkPhases, phasesOf } = require('../service/compteurs');
const { checkPeak, NAME } = require('../service/solaire');
const { readTarget, checkMeasure } = require('./compteurs');

exports.solaire = async (app, ctx) => {
  const { req, res, url, parts, sess, actor, M, full, deny, can, refuse } = ctx;
  if (parts[1] !== 'solar') return SUIVANT;
  const send = (status, body) => app.send(res, status, body, 'application/json', app.NO_STORE);
  const site = parts[2] ? decodeURIComponent(parts[2]) : null, action = parts[3];
  if (!site && M === 'GET') {
    const s = url.searchParams.get('site') || MAIN_SITE;
    return app.localSites.has(s) ? send(200, app.solarView(s, full)) : send(400, { error: 'Site inconnu' });
  }
  if (!sess) return deny();
  if (!can('admin')) return refuse('admin');
  try {
    if (!site && M === 'POST') {
      const b = await app.readBody(req), where = app.localSites.check(b.site), key = where || MAIN_SITE;
      const taken = app.solarOfSite(key);
      if (taken) return send(409, { error: `Ce site a déjà une production solaire : ${taken.name}` });
      const name = String(b.name || '').trim().slice(0, 80) || NAME;
      const phases = checkPhases(b.phases), peakKwp = checkPeak(b.peakKwp);
      const cfg = { id: app.solar.newId(name), name, ...(where ? { site: where } : {}), phases, ...(peakKwp === null ? {} : { peakKwp }), addedAt: Date.now() };
      let link = null;
      if (b.internet === true) {
        if (!app.httpsReady()) return send(409, { error: 'HTTPS indisponible : la liaison par Internet passe uniquement par HTTPS (Administration → Passerelles et intégrations → Accès à distance et HTTPS)' });
        if (app.config.links.length >= 1000) return send(409, { error: 'Trop de modules raccordés par Internet sur cette passerelle (1 000 au plus)' });
        link = app.liens.create();
        cfg.host = `lien:${link.id}`;
      } else Object.assign(cfg, await readTarget(app, b, null, phases));
      if (app.solarOfSite(key)) return send(409, { error: 'Ce site a déjà une production solaire' }); // ajoutée pendant l'essai de connexion
      app.solar.add(cfg);
      app.logEvent(cfg.id, 'admin', `${name} : production solaire ajoutée`, [phases === 1 ? 'monophasé' : 'triphasé', link ? 'par Internet' : cfg.via ? `boîtier « ${app.boxName(cfg.via)} »` : cfg.host].join(' · '), actor);
      await app.solar.poll(cfg.id);
      return send(201, { ...app.solarView(key, true), ...(link ? app.linkInfo(req, link.token, name) : {}) });
    }
    const cfg = site && app.localSites.has(site) ? app.solarOfSite(site) : null;
    if (!cfg) return send(404, { error: site && !app.localSites.has(site) ? 'Site inconnu' : "Ce site n'a pas de production solaire" });
    if (action === 'settings' && !parts[4] && M === 'POST') {
      const b = await app.readBody(req);
      const name = 'name' in b ? String(b.name || '').trim().slice(0, 80) : cfg.name;
      if (!name) return send(400, { error: 'Nom requis' });
      const peakKwp = 'peakKwp' in b ? checkPeak(b.peakKwp) : cfg.peakKwp ?? null;
      const phases = 'phases' in b ? checkPhases(b.phases) : phasesOf(cfg), rephased = phases !== phasesOf(cfg);
      if (app.isLink(cfg.host) && b.host) return send(409, { error: 'Ce module est raccordé par Internet : il n\'a pas d\'adresse à modifier' });
      // Adresse, mot de passe ou boîtier : la mesure est essayée avant de rien changer. Un mot de passe laissé vide garde l'ancien
      const host = b.host || cfg.host, via = 'via' in b ? b.via || '' : cfg.via || '';
      const moved = !app.isLink(cfg.host) && (host !== cfg.host || Boolean(b.password) || via !== (cfg.via || ''));
      const target = moved ? await readTarget(app, { host, password: b.password || cfg.password, via }, cfg.id, phases) : null;
      const waiting = app.isLink(cfg.host) && app.liens.state(app.linkIdOf(cfg.host))?.state === 'waiting';
      if (rephased && !target && !waiting) await checkMeasure(app, app.solar.get(cfg.id).client, phases);
      cfg.name = name;
      cfg.phases = phases;
      if (peakKwp === null) delete cfg.peakKwp; else cfg.peakKwp = peakKwp;
      if (target) { delete cfg.via; Object.assign(cfg, target); app.solar.reconnect(cfg.id); }
      app.saveConfig();
      app.logEvent(cfg.id, 'admin', `${name} : production solaire modifiée`, [target && 'adresse', rephased && (phases === 1 ? 'monophasé' : 'triphasé')].filter(Boolean).join(', '), actor);
      if (rephased) app.solar.get(cfg.id).retry = null; // la mesure vient de répondre
      if (target || rephased) await app.solar.poll(cfg.id);
      return send(200, app.solarView(site, true));
    }
    if (!action && M === 'DELETE') {
      if (app.isLink(cfg.host)) app.liens.remove(app.linkIdOf(cfg.host));
      app.solar.remove(cfg.id);
      app.logEvent(cfg.id, 'admin', `${cfg.name} : production solaire retirée`, 'Ses mesures sont effacées', actor);
      return send(200, { ok: true });
    }
  } catch (e) { return send(e.status || 500, { error: e.message }); }
  return send(404, { error: 'Route inconnue' });
};
