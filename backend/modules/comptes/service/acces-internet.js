'use strict';
// Accès aux contenus de la vidéosurveillance, de l'alarme, du contrôle d'accès et des plans des pièces depuis Internet.
// Réglé par les administrateurs : par site, module et rôle (gestionnaire, opérateur), avec une exception possible par compte.
// Un compte limité voit l'état (en ligne, armée, porte) mais ni images, ni zones, ni passages, ni personnes, et ne commande rien.
// Le réseau local, le PC de la passerelle et les administrateurs ne sont jamais limités. Tout est permis tant que rien n'est coupé.
const { scrub: noIp } = require('../../sites/service/console');

const MODULES = { video: 'Vidéosurveillance', alarme: 'Alarme', acces: "Contrôle d'accès", interieurs: 'Plans et photos des pièces' };
const ROLES = { manager: 'Gestionnaire de site', operator: 'Opérateur' };
const CHOICES = ['role', 'allow', 'state'];
const MESSAGE = "Contenu non autorisé depuis Internet : seul l'état est visible. Demandez l'accès à un administrateur ou connectez-vous depuis le réseau local.";
const httpError = (status, message) => Object.assign(new Error(message), { status });

exports.fonctions = (app) => {
// config.internetAccess = { <site>: { <module>: { manager: false, operator: false } } } : seuls les refus sont gardés
const rules = () => app.config.internetAccess || {};
const siteOf = (id) => app.siteOfId(id);

// Ce compte, depuis ce poste, ne voit-il que l'état de ce module sur ce site ?
app.internetLimited = function internetLimited(sess, ip, module, site) {
  if (!sess || sess.role === 'admin' || app.isLan(ip) || !MODULES[module]) return false;
  const own = sess.internet?.[module];
  if (own === 'allow') return false;
  if (own === 'state') return true;
  return rules()[site || 'principal']?.[module]?.[sess.role] === false;
};
app.internetLimitedAny = (sess, ip, module) => app.localSites.list().some((s) => app.internetLimited(sess, ip, module, s.id));
// Modules dont au moins un site est limité pour ce compte (alertes sans nom, journal filtré)
app.internetLimitedModules = (sess, ip) => Object.keys(MODULES).filter((m) => app.internetLimitedAny(sess, ip, m));

// ---------- Vues réduites : l'état seulement ----------
app.stateCamera = function stateCamera(cam) {
  const c = cam.cfg;
  return { id: c.id, name: c.name, room: c.room || '', site: app.localSites.of(c), online: cam.online, lastSeen: cam.lastSeen,
    live: false, hasSnapshot: false, hasSubStream: false, streams: [], relays: [], notes: [], restricted: true };
};
app.stateAlarm = function stateAlarm(al) {
  const c = al.cfg;
  return { id: c.id, name: c.name, room: c.room || '', site: app.localSites.of(c), online: al.online, lastSeen: al.lastSeen,
    lastError: al.lastError && noIp(al.lastError),
    subsystems: app.alarms.publicAlarm(al).subsystems.map((s) => ({ id: s.id, name: s.name, arming: s.arming, label: s.label, alarm: Boolean(s.alarm) })),
    zones: [], devices: [], outputs: [], restricted: true };
};
// Terminal : en ligne ou non, porte ; ni dernier passage, ni synchronisation, ni maintien de la porte
app.stateTerminal = function stateTerminal(t) {
  const c = t.cfg;
  return { id: c.id, name: c.name, location: c.location || '', site: app.localSites.of(c), brand: c.brand, doors: c.doors || 1, online: t.online,
    problem: t.driver.paused ? 'mot de passe refusé' : null, lastEvent: null, holdOpen: null, canHold: false, restricted: true };
};

// ---------- Garde des routes : appelée par le routeur avant les routes des modules ----------
// Renvoie vrai si la réponse (403) est partie. Les listes et fiches en lecture passent : leur contrôleur renvoie la vue réduite.
app.internetGuard = function internetGuard({ res, parts, M, sess, ip }) {
  if (!sess || sess.role === 'admin' || app.isLan(ip)) return false;
  const block = (what) => { app.send(res, 403, { error: `${MESSAGE} (${what})`, restricted: true }, 'application/json', app.NO_STORE); return true; };
  const id = parts[2] ? decodeURIComponent(parts[2]) : null, lim = (m, site) => app.internetLimited(sess, ip, m, site);
  const item = parts[3] || M !== 'GET'; // tout sauf la lecture de la liste ou de la fiche
  if (parts[1] === 'cameras' && id && id !== 'discover' && item) {
    const cam = app.cameras.get(id);
    if (cam && lim('video', app.localSites.of(cam.cfg))) return block('vidéosurveillance');
  }
  // Détections et plaques : toutes les caméras ensemble, donc coupées dès qu'un site l'est
  if (parts[1] === 'detection' && app.internetLimitedAny(sess, ip, 'video')) return block('vidéosurveillance');
  if (parts[1] === 'intrusions' && (app.internetLimitedAny(sess, ip, 'alarme') || app.internetLimitedAny(sess, ip, 'video'))) return block('alarme');
  if (parts[1] === 'alarms' && id && id !== 'discover' && item) {
    const al = app.alarms.alarms.get(id);
    if (al && lim('alarme', app.localSites.of(al.cfg))) return block('alarme');
  }
  if (parts[1] === 'access' && id && id !== 'events') {
    // Commande d'un terminal : le site du terminal ; personnes, pointage, exports : la base est commune, donc coupée dès qu'un site l'est
    const t = id === 'terminals' && parts[3] ? app.access.terminals.get(decodeURIComponent(parts[3])) : null;
    if (t ? lim('acces', app.localSites.of(t.cfg)) : app.internetLimitedAny(sess, ip, 'acces')) return block("contrôle d'accès");
  }
  return false;
};

// ---------- Journal et alertes ----------
// Le journal d'un compte limité ne garde, pour un module coupé, que les passages en ligne et hors ligne de ses appareils.
app.internetEvents = function internetEvents(sess, ip, events) {
  const mods = app.internetLimitedModules(sess, ip);
  if (!mods.length) return events;
  return events.filter((e) => {
    const m = app.moduleOf(e.deviceId);
    if (!mods.includes(m) || e.kind === 'online' || e.kind === 'offline') return true;
    return !app.internetLimited(sess, ip, m, siteOf(e.deviceId));
  });
};

// ---------- Réglages ----------
const matrix = () => {
  const out = {};
  for (const s of app.localSites.list()) {
    out[s.id] = {};
    for (const m of Object.keys(MODULES)) out[s.id][m] = Object.fromEntries(Object.keys(ROLES).map((r) => [r, rules()[s.id]?.[m]?.[r] !== false]));
  }
  return out;
};
app.internetSettings = () => ({
  modules: Object.entries(MODULES).map(([id, label]) => ({ id, label })),
  roles: Object.entries(ROLES).map(([id, label]) => ({ id, label })),
  sites: app.localSites.list().map((s) => ({ id: s.id, name: s.name })),
  rules: matrix(),
  note: MESSAGE
});
app.setInternetRule = function setInternetRule({ site, module, role, allowed }, actor) {
  if (!app.localSites.has(site)) throw httpError(400, 'Site inconnu');
  if (!MODULES[module]) throw httpError(400, 'Module inconnu : vidéosurveillance, alarme, contrôle d\'accès ou plans et photos des pièces');
  if (!ROLES[role]) throw httpError(400, 'Rôle inconnu : gestionnaire de site ou opérateur');
  if (typeof allowed !== 'boolean') throw httpError(400, 'Autorisation manquante (allowed : true ou false)');
  const all = (app.config.internetAccess ||= {}), cur = all[site]?.[module]?.[role] !== false;
  if (cur === allowed) return app.internetSettings();
  if (allowed) {
    delete all[site][module][role];
    if (!Object.keys(all[site][module]).length) delete all[site][module];
    if (!Object.keys(all[site]).length) delete all[site];
  } else ((all[site] ||= {})[module] ||= {})[role] = false;
  if (!Object.keys(all).length) delete app.config.internetAccess;
  app.saveConfig();
  app.logEvent('back-office', 'account', `Accès depuis Internet modifié : ${MODULES[module]}, ${ROLES[role].toLowerCase()}`,
    `${app.localSites.name(site)} : ${allowed ? 'contenu autorisé' : 'état seulement'}`, actor);
  return app.internetSettings();
};
// Site retiré : ses réglages disparaissent avec lui
app.forgetInternetSite = (id) => { if (app.config.internetAccess?.[id]) { delete app.config.internetAccess[id]; if (!Object.keys(app.config.internetAccess).length) delete app.config.internetAccess; app.saveConfig(); } };
};
exports.MODULES = MODULES;
exports.CHOICES = CHOICES;
