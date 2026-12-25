'use strict';
// Comptes limités à certains sites de cette passerelle.
// Un compte (gestionnaire ou opérateur) peut n'avoir que `local:<site>` dans sa liste de sites : il ne voit et ne commande que
// les appareils, chiffres, alertes et journaux de ces sites. 'local' = tous les sites de la passerelle ; un administrateur n'est
// jamais limité. Règle de fond : tout ce qui n'est pas listé ici est refusé à un compte limité (403), jamais ouvert par défaut.
const httpError = (status, message) => Object.assign(new Error(message), { status });
const MESSAGE = 'Votre compte est limité à certains sites : ce contenu appartient à un autre site ou n\'est pas ouvert à ce compte';

exports.fonctions = (app) => {
// null = aucune limite ; sinon l'ensemble des sites permis. Un compte réduit aux autres sites (console) est bloqué plus tôt par remoteOnly.
app.localScope = function localScope(sess) {
  if (!sess || !Array.isArray(sess.sites) || sess.sites.includes('local')) return null;
  const ids = sess.sites.filter((s) => String(s).startsWith('local:')).map((s) => s.slice(6)).filter((id) => app.localSites.has(id));
  return ids.length ? new Set(ids) : null;
};
const first = (scope) => app.localSites.list().find((s) => scope.has(s.id))?.id;
const siteOfItem = (id) => (app.cfgOfId(id) ? app.siteOfId(id) : null);
const inScope = (scope, id) => scope.has(id);

// Filtres des réponses de lecture : chaque fonction reçoit le corps JSON et rend celui que le compte peut voir
const idOk = (scope) => (x) => { const s = siteOfItem(x?.id); return s != null && inScope(scope, s); };
const filters = (scope) => ({
  devices: (b) => (Array.isArray(b) ? b.filter(idOk(scope)) : b),
  cameras: (b) => (Array.isArray(b) ? b.filter(idOk(scope)) : b),
  alarms: (b) => (Array.isArray(b) ? b.filter(idOk(scope)) : b),
  sensors: (b) => (Array.isArray(b) ? b.filter(idOk(scope)) : b),
  meters: (b) => (Array.isArray(b) ? b.filter(idOk(scope)) : b),
  access: (b) => (b && typeof b === 'object' ? { ...b, terminals: (b.terminals || []).filter(idOk(scope)), detected: [], adms: undefined, counts: null } : b),
  'access/events': (b) => (Array.isArray(b) ? b.filter((e) => { const s = siteOfItem(e.terminalId || e.terminal || e.deviceId); return s != null && inScope(scope, s); }) : b),
  alerts: (b) => (Array.isArray(b) ? b.filter((a) => a.siteId !== undefined && inScope(scope, a.siteId)) : b),
  events: (b) => (Array.isArray(b) ? b.filter((e) => { const s = siteOfItem(e.deviceId); return s != null && inScope(scope, s); }) : b),
  'local-sites': (b) => (b && Array.isArray(b.sites) ? { ...b, sites: b.sites.filter((s) => inScope(scope, s.id)), items: (b.items || []).filter((x) => inScope(scope, x.site)) } : b),
  config: (b) => {
    if (!b || typeof b !== 'object') return b;
    const sites = (b.sites || []).filter((s) => inScope(scope, s.id));
    if (inScope(scope, 'principal')) return { ...b, sites };
    // Premier site hors de la liste : ses réglages (nom, tarif, horaires) ne sortent pas, ceux du premier site permis les remplacent
    const id = first(scope), cal = app.localSites.calendar(id);
    return { ...b, sites, siteName: app.localSites.name(id), tariffPerKwh: app.localSites.tariff(id), manualTariff: null, tariffPlan: app.localSites.plan(id) || null,
      tariffInfo: app.localSites.tariffInfo(id), objectiveKwh: null, calendar: cal.publicView(), today: cal.today(), occupancy: undefined };
  }
});

// Routes qui lisent un site d'après ?site= : absent, un compte limité reçoit son premier site permis (jamais l'ensemble de la passerelle)
const SITE_QUERY = new Set(['calendar', 'energy', 'savings', 'power', 'recharges', 'site-logo', 'solar']);
const LISTS = new Set(['devices', 'cameras', 'alarms', 'sensors', 'meters']);
// Routes qui portent l'identifiant d'un appareil dans parts[2]
const ITEMS = { devices: true, cameras: true, alarms: true, sensors: true, meters: true };

// Garde appelée par le routeur après la session ; renvoie vrai si la réponse (403 ou 400) est déjà partie.
app.siteGuard = async function siteGuard({ req, res, url, parts, M, sess }) {
  const scope = app.localScope(sess);
  if (!scope) return false;
  const block = (msg = MESSAGE, code = 403) => { app.send(res, code, { error: msg, restricted: true }, 'application/json', app.NO_STORE); return true; };
  let id = null;
  try { id = parts[2] ? decodeURIComponent(parts[2]) : null; if (parts[3]) decodeURIComponent(parts[3]); } catch { return block('Adresse invalide', 400); }
  const root = parts[1];
  // twins : le contrôleur vérifie le site de chaque plan (app.interiorAccess) ; le corps, un modèle 3D, ne se lit pas ici
  if (root === 'auth' || root === 'video' || root === 'photo' || root === 'twins' || root === 'config' && M === 'GET') {
    if (root === 'config') res.yaxFilter = filters(scope).config;
    return false;
  }

  // ----- Listes et fiches -----
  if (ITEMS[root]) {
    if (!id) {
      if (M === 'GET' && LISTS.has(root)) { res.yaxFilter = filters(scope)[root]; return false; }
      return block(); // ajout, recherche : réservés aux administrateurs, jamais limités
    }
    if (['discover'].includes(id)) return block();
    const s = siteOfItem(id);
    if (s == null || !inScope(scope, s)) return block(); // inconnu ou d'un autre site : même réponse, on n'apprend pas quels identifiants existent
  } else if (root === 'access') {
    if (!id && M === 'GET') { res.yaxFilter = filters(scope).access; return false; }
    if (id === 'events' && M === 'GET') { res.yaxFilter = filters(scope)['access/events']; return false; }
    // Commande d'un terminal : son site ; personnes, pointage, exports : la base est commune à tous les sites, donc fermée
    if (id === 'terminals' && parts[3] && ['open', 'hold'].includes(parts[4])) {
      const s = siteOfItem(decodeURIComponent(parts[3]));
      if (s == null || !inScope(scope, s)) return block();
    } else return block();
  } else if (root === 'alerts' || root === 'events') {
    if (M === 'GET') res.yaxFilter = filters(scope)[root];
    else if (root === 'alerts' && M === 'POST' && ['ack', 'unack', 'snooze'].includes(id) && !parts[3]) { /* l'alerte est contrôlée par la route */ }
    else if (root === 'events' && M === 'POST' && id === 'read' && !parts[3]) { /* heure de lecture du compte lui-même, rien d'un autre site */ } else return block();
  } else if (root === 'local-sites') {
    if (M === 'GET' && !id) res.yaxFilter = filters(scope)['local-sites'];
    else if (id && parts[3] === 'attach' && M === 'POST') {
      if (!inScope(scope, id)) return block();
      res.yaxFilter = filters(scope)['local-sites']; // la réponse d'une écriture reprend la vue : filtrée comme la lecture
    }
    else return block();
  } else if (SITE_QUERY.has(root) || root === 'settings') {
    if (root === 'solar' && (M !== 'GET' || id)) return block(); // production solaire : lecture seule
    // ?site= obligatoire dans la liste permise
    const given = url.searchParams.get('site');
    if ((root === 'power' && id === 'restart') || (root === 'savings' && id === 'report' && parts[3] === 'send')) return block(); // plusieurs équipements ou tous les sites d'un coup // plusieurs équipements d'un coup : pas de contrôle par site possible
    if (root !== 'settings') {
      if (!given) url.searchParams.set('site', first(scope));
      else if (!inScope(scope, given)) return block();
    } else res.yaxFilter = filters(scope).config; // la réponse de POST /api/settings est la configuration entière
  } else if (root === 'export.xlsx' || root === 'export.csv' || root === 'export.pdf') {
    // Équipements de la demande : tous dans les sites permis ; sans choix, ceux des sites permis seulement
    const asked = (url.searchParams.get('devices') || url.searchParams.get('device') || '').split(',').filter(Boolean);
    const mine = [...app.devices.values()].map((d) => d.cfg.id).filter((x) => inScope(scope, app.siteOfId(x)));
    if (asked.some((x) => !mine.includes(x)) || !mine.length) return block();
    url.searchParams.delete('device');
    url.searchParams.set('devices', (asked.length ? asked : mine).join(','));
  } else if (root === 'sites') {
    // Console : les autres sites permis au compte ; la ligne « ce site » (état de toute la passerelle) n'est jamais montrée, ni commandée
    if (M === 'GET' && !id) res.yaxFilter = (b) => (b && typeof b === 'object' ? { ...b, local: undefined } : b);
    else if (id === 'local' || (M !== 'GET' && !(parts[3] === 'switch' && M === 'POST'))) return block();
    else if (M === 'GET' && id === 'local') return block();
  } else if (root === 'export' || root === 'tariff-grid' || root === 'plannings') {
    // Informations générales de la passerelle ou calcul sans donnée d'un autre site
  } else return block();

  // ----- Corps : lu une fois pour toute écriture, quel que soit son type (les contrôleurs le lisent sans le regarder) ; un site cité doit être permis -----
  if (M !== 'GET' && root !== 'site-logo') {
    let b = {};
    try { req.yaxRaw = await app.readRaw(req, 1e5); const t = req.yaxRaw.toString('utf8'); b = t ? JSON.parse(t) : {}; } catch (e) { return block('Requête invalide', e.status || 400); }
    if (b && typeof b === 'object' && !Array.isArray(b)) {
      if ('site' in b) {
        if (b.site !== null && typeof b.site !== 'string') return block('Site invalide', 400);
        if (!inScope(scope, b.site || 'principal')) return block();
      }
      if (root === 'settings') {
        if (!b.site && !inScope(scope, 'principal')) return block('Choisissez le site à régler (votre compte n\'a pas le premier site)', 400);
        if ('currency' in b || 'power' in b) return block('La monnaie et les seuils du courant valent pour toute la passerelle : réservés à un compte sans limite de site');
      }
      if (root === 'local-sites' && Array.isArray(b.ids) && b.ids.some((x) => { const s = siteOfItem(x); return s == null || !inScope(scope, s); })) return block();
    } else if (root === 'settings' || root === 'local-sites') return block('Requête invalide', 400);
  }
  // Les contrôleurs relisent l'adresse de la requête : on y reporte les paramètres posés ici (?site=, devices=)
  req.url = `${url.pathname}${url.search}`;
  return false;
};
// Un site retiré sort de la liste des comptes (liste vide : le compte ne voit plus que la page Sites, jamais tous les sites)
app.dropLocalSite = (id) => app.auth.dropSite(`local:${id}`);
};
exports.MESSAGE = MESSAGE;
exports.httpError = httpError;
