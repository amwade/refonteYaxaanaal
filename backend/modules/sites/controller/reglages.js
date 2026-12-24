'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { SUIVANT } = require('../../../core/controller/suivant');

exports.config = async (app, ctx) => {
  const { res, parts, M, full } = ctx;
  if (parts[1] === 'config' && M === 'GET') {
    const cfg = app.siteConfig();
    // ID client, adresse, téléphone et logo ne servent qu'au back-office (en-tête des rapports) : jamais dans la vue réduite
    if (!full) cfg.sites = cfg.sites.map(({ clientId, address, phone, hasLogo, ...rest }) => rest);
    return app.send(res, 200, cfg);
  }
  return SUIVANT;
};

exports.reglages = async (app, ctx) => {
  const { req, res, url, parts, actor, M, can, refuse } = ctx;
  if (parts[1] === 'settings' && M === 'POST') {
      if (!can('manage')) return refuse('manage');
      try {
        const b = await app.readJson(req);
        // Interface par défaut de tous les postes : administrateur ; refusée avant toute écriture, même mêlée à d'autres réglages
        if (b && typeof b === 'object' && 'ui' in b && !can('admin')) return refuse('admin');
        app.applySiteSettings(b, actor);
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
      return app.send(res, 200, app.siteConfig());
    }
  // Logo du site (en-tête des rapports) : image JPEG ou PNG de 500 Ko au plus, envoyée telle quelle
  if (parts[1] === 'site-logo' && !parts[2]) {
    if (!can('manage')) return refuse('manage');
    const site = url.searchParams.get('site') || '';
    try {
      if (site && !app.localSites.has(site)) throw app.httpError(400, 'Site inconnu');
      if (M === 'GET') {
        const logo = app.localSites.identity(site || 'principal').logo;
        if (!logo) return app.send(res, 404, { error: 'Aucun logo' });
        return app.send(res, 200, Buffer.from(logo.data, 'base64'), logo.type === 'jpeg' ? 'image/jpeg' : 'image/png', app.NO_STORE);
      }
      if (M === 'POST') { app.setSiteLogo(site, await app.readRaw(req, 500 * 1024 + 1), actor); return app.send(res, 200, { ok: true }); }
      if (M === 'DELETE') { app.setSiteLogo(site, null, actor); return app.send(res, 200, { ok: true }); }
    } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
  }
  return SUIVANT;
};
