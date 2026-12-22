'use strict';
// Routes HTTP : grille tarifaire (administrateur) et recharges Woyofal (gestionnaire).
const tarifs = require('../service/tarifs');
const { SUIVANT } = require('../../../core/controller/suivant');

const gridView = () => ({ grid: tarifs.current(), builtin: tarifs.builtin(), custom: tarifs.isCustom(), outdated: tarifs.outdated() });

exports.tarifs = async (app, ctx) => {
  const { req, res, parts, M, actor, full, can, refuse } = ctx;
  const fail = (e) => app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE);
  const ok = (body, code = 200) => app.send(res, code, body, 'application/json', app.NO_STORE);
  // Les prix changés valent tout de suite pour tous les sites : les chiffres mis en cache sont refaits
  const refresh = () => { for (const k of ['savingsCache', 'energyCache', 'historyCache', 'rechargesCache']) app[k]?.clear?.(); };

  if (parts[1] === 'tariff-grid' && !parts[2]) {
    if (!can('manage')) return refuse('manage');
    if (M === 'GET') return ok(gridView());
    if (!can('admin')) return refuse('admin');
    if (M === 'POST') {
      try {
        const body = await app.readJson(req), saved = tarifs.checkGrid(body);
        app.config.tariffGrid = saved; tarifs.setGrid(saved); app.saveConfig(); refresh();
        app.logEvent('tarifs', 'settings', 'Grille tarifaire mise à jour', `${saved.categories.length} catégories, applicable à tous les sites`, actor);
        return ok(gridView());
      } catch (e) { return fail(e); }
    }
    if (M === 'DELETE') {
      delete app.config.tariffGrid; tarifs.setGrid(null); app.saveConfig(); refresh();
      app.logEvent('tarifs', 'settings', 'Grille tarifaire remise à celle de la plateforme', `version ${tarifs.builtin().version}`, actor);
      return ok(gridView());
    }
    return app.send(res, 405, { error: 'Méthode non permise' });
  }

  // Résumé du tableau de bord : libre comme /api/savings/summary (la supervision le lit), kWh et dates seulement sans session
  if (parts[1] === 'recharges' && parts[2] === 'summary' && !parts[3] && M === 'GET') {
    const site = new URL(req.url, 'http://localhost').searchParams.get('site') || 'principal', key = `${site}|${full ? 1 : 0}|${JSON.stringify(app.localSites.plan(site) || null)}`;
    try {
      app.rechargesCache = app.rechargesCache || new Map();
      const hit = app.rechargesCache.get(key);
      if (!hit || Date.now() - hit.at > 30000) app.rechargesCache.set(key, { at: Date.now(), body: app.recharges.summary(site, Date.now(), full) });
      return ok(app.rechargesCache.get(key).body);
    } catch (e) { return fail(e); }
  }

  if (parts[1] === 'recharges') {
    if (!can('manage')) return refuse('manage');
    const url = new URL(req.url, 'http://localhost'), site = url.searchParams.get('site') || 'principal';
    try {
      if (!parts[2] && M === 'GET') return ok(app.recharges.view(site));
      if (parts[2] === 'simulate' && M === 'POST') return ok(app.recharges.simulate(site, await app.readJson(req)));
      if (!parts[2] && M === 'POST') {
        const b = await app.readJson(req), e = app.recharges.addRecharge(site, b, actor); app.rechargesCache?.clear();
        const v = app.recharges.view(site), row = v.month.recharges.find((r) => r.id === e.id) || null;
        return ok({ ...v, added: row }, 201);
      }
      if (parts[2] === 'reading' && M === 'POST') { app.recharges.addReading(site, await app.readJson(req), actor); app.rechargesCache?.clear(); return ok(app.recharges.view(site), 201); }
      if (parts[2] && parts[2] !== 'simulate' && parts[2] !== 'reading' && M === 'DELETE') { app.recharges.remove(site, parts[2], actor); app.rechargesCache?.clear(); return ok(app.recharges.view(site)); }
    } catch (e) { return fail(e); }
    return app.send(res, 404, { error: 'Route inconnue' });
  }
  return SUIVANT;
};
