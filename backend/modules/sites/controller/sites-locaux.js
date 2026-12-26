'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.sitesLocaux = async (app, ctx) => {
  const { req, res, parts, actor, M, can, refuse } = ctx;
  if (parts[1] === 'local-sites') {
      const id = parts[2] ? decodeURIComponent(parts[2]) : null, sub = parts[3];
      if (!can('manage')) return refuse('manage');
      try {
        const view = () => ({ sites: app.localSites.publicView(), items: app.siteItems() });
        if (!id && M === 'GET') return app.send(res, 200, view(), 'application/json', app.NO_STORE);
        if (!id && M === 'POST') {
          if (!can('admin')) return refuse('admin');
          const b = await app.readJson(req);
          const name = app.cleanSiteName(b.name);
          if (app.siteNameTaken(name)) throw app.httpError(409, 'Un site porte déjà ce nom');
          const blds = new Set((Array.isArray(b.buildings) ? b.buildings : []).map((x) => String(x).trim().toLocaleLowerCase('fr')).filter(Boolean));
          const st = app.localSites.add({ name, hours: b.hours === 'always' ? 'always' : 'same', tariffPerKwh: b.tariffPerKwh });
          const moved = app.siteItems().filter((x) => x.building && blds.has(x.building.toLocaleLowerCase('fr')));
          for (const x of moved) app.setSite(x.id, st.id);
          app.saveConfig();
          app.logEvent('site', 'site', `Site ${st.name} ajouté`, [b.hours === 'always' ? 'toujours occupé' : 'horaires du site principal copiés',
            moved.length && `${moved.length} appareil${moved.length > 1 ? 's' : ''} rattaché${moved.length > 1 ? 's' : ''}`].filter(Boolean).join(' · '), actor);
          return app.send(res, 201, { ...view(), added: st.id, moved: moved.length });
        }
        if (id && !sub && M === 'DELETE') {
          if (!can('admin')) return refuse('admin');
          if (app.twins.count(id)) throw app.httpError(409, 'Ce site a encore des jumeaux numériques : supprimez-les d’abord (Domotique, la pièce, « Jumeau numérique », « Gérer la pièce »)');
          const st = app.localSites.remove(id, app.siteItems().filter((x) => x.site === id).length);
          app.forgetInternetSite(id);
          app.notifier.forgetLocalSite(id, actor);
          app.dropLocalSite(id);
          app.recharges?.forget(id);
          app.scenes?.forget(id);
          app.saveConfig();
          app.logEvent('site', 'site', `Site ${st.name} retiré`, '', actor);
          return app.send(res, 200, view());
        }
        if (id && sub === 'attach' && !parts[4] && M === 'POST') {
          if (!app.localSites.has(id)) throw app.httpError(404, 'Site inconnu');
          const site = app.localSites.check(id), ids = [...new Set((await app.readJson(req)).ids || [])].map(String);
          const known = new Map(app.siteItems().map((x) => [x.id, x]));
          const moved = ids.filter((x) => known.has(x) && known.get(x).site !== id);
          if (ids.some((x) => !known.has(x))) throw app.httpError(400, 'Appareil inconnu');
          for (const x of moved) app.setSite(x, site);
          if (moved.length) {
            app.saveConfig();
            app.logEvent('site', 'site', `Appareils rattachés au site ${app.localSites.name(id)}`, moved.map((x) => known.get(x).name).join(', ').slice(0, 300), actor);
          }
          return app.send(res, 200, { ...view(), moved: moved.length });
        }
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
