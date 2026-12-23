'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { monthKey } = require('../service/economies');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.courant = async (app, ctx) => {
  const { req, res, url, parts, actor, M, full, can, refuse } = ctx;
  if (parts[1] === 'power') {
      const a = parts[2];
      if (!a && M === 'GET') {
        const site = url.searchParams.get('site'); // ?site= : un site de la passerelle
        if (site && !app.localSites.has(site)) return app.send(res, 400, { error: 'Site inconnu' }, 'application/json', app.NO_STORE);
        const v = app.power.publicView(Date.now(), site || null);
        if (!full) delete v.restart; // réglage : back-office seulement
        return app.send(res, 200, v, 'application/json', app.NO_STORE);
      }
      if (!can('manage')) return refuse('manage');
      if ((a === 'report.pdf' || a === 'report.xlsx') && !parts[3] && M === 'GET') {
        const site = url.searchParams.get('site');
        if (site && !app.localSites.has(site)) return app.send(res, 400, { error: 'Site inconnu' });
        try {
          const now = new Date(), f = app.powerReportFile(url.searchParams.get('month') || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, site || null, a === 'report.pdf' ? 'pdf' : 'xlsx');
          return app.send(res, 200, f.buffer, f.type, { 'Content-Disposition': `attachment; filename="${f.name}"`, ...app.NO_STORE });
        } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
      }
      if (a === 'restart' && !parts[3] && M === 'POST') {
        const b = await app.readJson(req).catch(() => ({}));
        const on = b.on !== false;
        const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => app.devices.has(x));
        if (!ids.length) return app.send(res, 400, { error: 'Aucun équipement choisi' });
        const done = [], failed = [];
        for (const id of ids) { // un module après l'autre (un seul refus de mot de passe par module, jamais de boucle)
          const dev = app.devices.get(id);
          if (Boolean(dev.cfg.restartAfterCut) === on) continue;
          if (!app.hasSwitch(dev)) { failed.push({ name: dev.cfg.name, error: dev.cfg.comp === 'light' ? 'un variateur ne peut pas être redémarré de façon échelonnée' : 'module sans relais' }); continue; }
          try { await app.setRestartAfterCut(dev, on, actor); done.push(dev.cfg.name); } catch (e) { failed.push({ name: dev.cfg.name, error: e.message }); }
        }
        if (done.length) { app.config.devices = app.config.devices.map((d) => app.devices.get(d.id)?.cfg || d); app.saveConfig(); }
        return app.send(res, 200, { done, failed, power: app.power.publicView(Date.now(), url.searchParams.get('site') || null) });
      }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};

exports.energie = async (app, ctx) => {
  const { res, url, parts, M } = ctx;
  // Graphique de consommation : compteur général, équipements suivis ou production solaire (graphique.js)
  if (parts[1] === 'energy' && parts[2] === 'chart' && !parts[3] && M === 'GET') {
      const q = (k) => url.searchParams.get(k) || '';
      try { return app.send(res, 200, app.energyChart({ site: q('site'), period: q('period'), source: q('source') }), 'application/json', app.NO_STORE); }
      catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
    }
  if (parts[1] === 'energy' && parts[2] === 'history' && !parts[3] && M === 'GET') {
      const site = url.searchParams.get('site') || '', period = url.searchParams.get('period') || '30d';
      if (site && !app.localSites.has(site)) return app.send(res, 400, { error: 'Site inconnu' }, 'application/json', app.NO_STORE);
      if (!['1d', '7d', '30d', '12m', 'month'].includes(period)) return app.send(res, 400, { error: 'Période inconnue' }, 'application/json', app.NO_STORE);
      const k = `${period}|${site}`, hit = app.historyCache.get(k);
      if (!hit || Date.now() - hit.at > 60000) app.historyCache.set(k, { at: Date.now(), body: app.economies.history(period, Date.now(), site || null) });
      return app.send(res, 200, app.historyCache.get(k).body, 'application/json', app.NO_STORE);
    }
  if (parts[1] === 'energy' && parts[2] === 'today' && !parts[3] && M === 'GET') {
      const site = url.searchParams.get('site') || ''; // ?site= : équipements d'un site
      if (site && !app.localSites.has(site)) return app.send(res, 400, { error: 'Site inconnu' }, 'application/json', app.NO_STORE);
      const hit = app.energyCache.get(site);
      if (!hit || Date.now() - hit.at > 60000) app.energyCache.set(site, { at: Date.now(), body: app.energyToday(Date.now(), site || null) });
      return app.send(res, 200, app.energyCache.get(site).body, 'application/json', app.NO_STORE);
    }
  return SUIVANT;
};

exports.economies = async (app, ctx) => {
  const { req, res, url, parts, actor, M, can, refuse } = ctx;
  if (parts[1] === 'savings') {
      const a = parts[2], b = parts[3];
      try {
        const site = url.searchParams.get('site') || ''; // ?site= : un site de la passerelle (absent : l'ensemble)
        if (site && !app.localSites.has(site)) throw app.httpError(400, 'Site inconnu');
        if (a === 'summary' && !b && M === 'GET') {
          const hit = app.savingsCache.get(site);
          if (!hit || Date.now() - hit.at > 60000) app.savingsCache.set(site, { at: Date.now(), body: app.economies.summary(Date.now(), site || null) });
          return app.send(res, 200, app.savingsCache.get(site).body, 'application/json', app.NO_STORE);
        }
        if (!can('manage')) return refuse('manage');
        const month = () => app.economies.check(url.searchParams.get('month') || monthKey(Date.now()));
        if (!a && M === 'GET') return app.send(res, 200, { ...app.economies.month(month(), Date.now(), site || null), months: app.economies.months(), report: app.economies.reportStatus() }, 'application/json', app.NO_STORE);
        if (a === 'report.xlsx' && !b && M === 'GET') {
          const ym = month(), now = Date.now();
          return app.send(res, 200, app.economies.workbook(ym, now, app.economies.month(ym, now, site || null)), app.XLSX_MIME, { 'Content-Disposition': `attachment; filename="${app.economies.fileName(ym)}"`, ...app.NO_STORE });
        }
        if (a === 'report.pdf' && !b && M === 'GET') {
          const ym = month(), now = Date.now();
          const pdf = app.economies.pdf(ym, now, app.economies.month(ym, now, site || null));
          return app.send(res, 200, pdf, 'application/pdf', { 'Content-Disposition': `attachment; filename="${app.economies.pdfName(ym)}"`, ...app.NO_STORE });
        }
        if (a === 'report' && b === 'send' && M === 'POST') {
          const ym = app.economies.check((await app.readJson(req)).month);
          const last = await app.economies.send(ym, { by: actor });
          if (last.disabled) return app.send(res, 409, { error: "L'envoi des alertes est désactivé : activez-le dans Alertes → Destinataires" });
          return app.send(res, 200, { last, report: app.economies.reportStatus() });
        }
      } catch (e) { return app.send(res, e.status || 500, { error: e.message }, 'application/json', app.NO_STORE); }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};

exports.exportMesures = async (app, ctx) => {
  const { res, url, parts, M, can, refuse } = ctx;
  if ((parts[1] === 'export.xlsx' || parts[1] === 'export.csv' || parts[1] === 'export.pdf' || (parts[1] === 'export' && parts[2] === 'info')) && M === 'GET') {
      if (!can('manage')) return refuse('manage');
      if (parts[1] === 'export') return app.send(res, 200, app.measuresInfo(), 'application/json', app.NO_STORE);
      let p;
      try { p = app.exportParams(url.searchParams); } catch (e) { return app.send(res, e.status || 400, { error: e.message }, 'application/json', app.NO_STORE); }
      if (parts[1] === 'export.pdf') {
        return app.send(res, 200, app.exportPdf(p), 'application/pdf', { 'Content-Disposition': `attachment; filename="${app.exportName(p, 'pdf')}"`, ...app.NO_STORE });
      }
      if (parts[1] === 'export.csv') {
        return app.send(res, 200, app.exportCsv(p), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="${app.exportName(p, 'csv')}"`, ...app.NO_STORE });
      }
      return app.send(res, 200, app.exportWorkbook(p), app.XLSX_MIME, { 'Content-Disposition': `attachment; filename="${app.exportName(p, 'xlsx')}"`, ...app.NO_STORE });
    }
  return SUIVANT;
};
