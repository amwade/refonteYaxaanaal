'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { checkPlanning, describePlanning } = require('../service/plannings');
const { MAIN: MAIN_SITE } = require('../../sites/service/sites-locaux');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.calendrier = async (app, ctx) => {
  const { req, res, url, parts, actor, M, can, refuse } = ctx;
  if (parts[1] === 'calendar') {
      const a = parts[2], b = parts[3] ? decodeURIComponent(parts[3]) : null, c = parts[4];
      const siteId = url.searchParams.get('site') || MAIN_SITE; // ?site= : calendrier d'un autre site de la passerelle
      if (!app.localSites.has(siteId)) return app.send(res, 400, { error: 'Site inconnu' });
      const calendar = app.localSites.calendar(siteId), where = app.localSites.multi ? ` · ${app.localSites.name(siteId)}` : '';
      const view = () => ({ ...calendar.publicView(), today: calendar.today(), site: siteId });
      if (!a && M === 'GET') return app.send(res, 200, view(), 'application/json', app.NO_STORE);
      if (!can('manage')) return refuse('manage');
      try {
        const done = (text, detail) => { app.saveConfig(); app.logEvent('site', 'site', text, `${detail}${where}`, actor); return app.send(res, 200, view()); };
        if (a === 'suggest' && !b && M === 'GET') return app.send(res, 200, calendar.suggest(Number(url.searchParams.get('year') || new Date().getFullYear())), 'application/json', app.NO_STORE);
        if (a === 'holidays' && !b && M === 'POST') { const h = calendar.addHoliday(await app.readJson(req)); return done('Jour férié ajouté', `${h.name} · ${h.date}`); }
        if (a === 'holidays' && b === 'senegal' && !c && M === 'POST') {
          const year = Number((await app.readJson(req)).year), added = calendar.addSenegal(year);
          if (!added.length) return app.send(res, 200, { ...view(), added: [] });
          app.saveConfig(); app.logEvent('site', 'site', `Jours fériés du Sénégal ${year} ajoutés`, `${added.length} jour${added.length > 1 ? 's' : ''}, dont ${added.filter((h) => h.estimated).length} à date estimée${where}`, actor);
          return app.send(res, 200, { ...view(), added });
        }
        if (a === 'holidays' && b && !c && M === 'DELETE') { const h = calendar.removeHoliday(b); return done('Jour férié retiré', `${h.name} · ${b}`); }
        if (a === 'periods' && !b && M === 'POST') { const p = calendar.savePeriod(await app.readJson(req)); return done('Période particulière ajoutée', `${p.name} · du ${p.from} au ${p.to}`); }
        if (a === 'periods' && b && !c && M === 'POST') { const p = calendar.savePeriod(await app.readJson(req), b); return done('Période particulière modifiée', `${p.name} · du ${p.from} au ${p.to}`); }
        if (a === 'periods' && b && !c && M === 'DELETE') { const p = calendar.removePeriod(b); return done('Période particulière retirée', `${p.name} · du ${p.from} au ${p.to}`); }
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};

exports.apercuPlanning = async (app, ctx) => {
  const { req, res, parts, M, can, refuse } = ctx;
  if (parts[1] === 'plannings' && parts[2] === 'preview' && !parts[3] && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      try {
        const b = await app.readJson(req), planning = checkPlanning(b.planning);
        const autoOffAt = b.autoOffAt && app.HHMM.test(b.autoOffAt) ? b.autoOffAt : null;
        const site = app.localSites.check(b.site); // site de l'équipement : ses horaires
        const cfg = { id: 'apercu', planning, autoOffAt, ...(site ? { site } : {}) };
        return app.send(res, 200, { text: describePlanning(planning), next: app.plannings.next(cfg, Date.now(), 14, 7) });
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
    }
  return SUIVANT;
};
