'use strict';
// Modules raccordés par Internet et enregistrement des modules
const net = require('net');
const crypto = require('crypto');
const { ShellyClient } = require('../adapter/shelly');
const { DimmerClient } = require('../adapter/variateur');
const { LinkHub } = require('../adapter/liens');
const { makeCode: makeLinkCode } = require('../adapter/raccordement');

exports.fonctions = (app) => {
 // id → dernier refus inscrit au journal (un par 10 min)
// Adresse à écrire dans le module : nom sous lequel l'administrateur joint la passerelle, port HTTPS. Montrée à lui seul,
// une fois (l'en-tête Host vient de son propre navigateur).
app.linkHost = function linkHost(req) {
  const h = String(req.headers.host || 'localhost');
  return h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.replace(/:\d+$/, '');
};
;
app.linkUrl = function linkUrl(req, token) {
  return `wss://${app.linkHost(req)}${app.httpsPort === 443 ? '' : `:${app.httpsPort}`}/m/${token}`;
};
;
// Adresse joignable seulement sur un réseau local (localhost, adresse privée, nom .local ou sans point) : un module raccordé
// ainsi perd la plateforme dès qu'elle quitte ce réseau (vu le 11 déc. 2026 : passerelle sur un Mac qui a changé de réseau).
app.localOnlyHost = function localOnlyHost(name) {
  const h = String(name).replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (net.isIPv6(h)) return h === '::1' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h);
  return h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || !h.includes('.');
};
;
// Code de raccordement collé dans l'outil du PC portable (tools/raccordement.js) : adresse + empreinte de l'autorité locale
// (null avec un certificat fourni), pour que l'outil vérifie qu'il parle à cette passerelle avant d'écrire dans le module
app.linkInfo = function linkInfo(req, token, name) {
  const url = app.linkUrl(req, token), der = app.tls?.caDer();
  const fp = der ? crypto.createHash('sha256').update(der).digest('base64url') : null;
  return { linkUrl: url, linkCode: makeLinkCode({ url, fp, name }), linkCa: Boolean(fp), linkLocal: app.localOnlyHost(app.linkHost(req)) };
};
// Accès au module d'un équipement : réseau local, boîtier de site ou liaison par Internet ; un variateur a ses propres méthodes
app.deviceClient = function deviceClient(cfg) {
  const client = app.isLink(cfg.host) ? app.liens.client(app.linkIdOf(cfg.host)) : new ShellyClient({ host: cfg.host, password: cfg.password, via: cfg.via });
  return cfg.comp === 'light' ? new DimmerClient(client) : client;
};
app.registerDevice = function registerDevice(cfg) {
  const client = app.deviceClient(cfg);
  app.devices.set(cfg.id, { cfg, client, info: null, status: null, online: false, lastError: null, lastSeen: null });
};
};

exports.demarrer = (app) => {
// ---------- Appareils ----------
// Module raccordé par Internet (lib/liens.js) : adresse « lien:<id> » à la place de l'IP ; tous ses canaux la partagent,
// comme les canaux d'un module du réseau local partagent son adresse.
app.isLink = (host) => typeof host === 'string' && host.startsWith('lien:');
app.linkIdOf = (host) => host.slice(5);
// Un module physique : son adresse, sur le réseau de la passerelle ou sur celui d'un boîtier
app.hostKey = (cfg) => (cfg.via ? `${cfg.via}|${cfg.host}` : cfg.host);
app.linkGroup = (id) => [...app.devices.values()].filter((d) => d.cfg.host === `lien:${id}`);
app.linkNames = (id) => app.linkGroup(id).map((d) => d.cfg.name).join(', ') || 'Module par Internet';
app.linkRefusedLog = new Map();
;
// YAX_TRACE_LIENS=1 (banc, essai sur un vrai module) : connexions TLS, erreurs TLS et liaisons des modules dans la console
// du banc, pour mesurer les délais de reconnexion ; jamais le jeton.
app.TRACE_LIENS = process.env.YAX_TRACE_LIENS === '1';
app.traceLien = (...a) => { if (app.TRACE_LIENS) console.log(new Date().toLocaleTimeString('fr-FR'), 'liaison :', ...a); };
app.liens = new LinkHub({
  links: () => app.config.links, save: () => app.saveConfig(),
  onUp: (id, { first }) => {
    app.traceLien(id, first ? 'ouverte (première fois)' : 'ouverte');
    const group = app.linkGroup(id);
    if (first) {
      for (const d of group) d.info = null;
      if (group[0]) app.logEvent(group[0].cfg.id, 'admin', `${app.linkNames(id)} : module raccordé par Internet`, 'Première connexion du module avec cette adresse de raccordement');
    }
    for (const d of group) app.pollDevice(d).catch(() => {});
    // Compteur général ou source de production solaire raccordés par Internet
    for (const [meters, meter] of [[app.meters, app.meterOfLink(id)], [app.solar, app.solarOfLink(id)]]) {
      if (!meter) continue;
      if (first) {
        meters.forgetInfo(meter.id);
        app.logEvent(meter.id, 'admin', `${meter.name} : module raccordé par Internet`, 'Première connexion du module avec cette adresse de raccordement');
      }
      meters.poll(meter.id).catch(() => {});
    }
  },
  onDown: (id, code) => { app.traceLien(id, 'fermée, code', code); for (const d of app.linkGroup(id)) app.pollDevice(d).catch(() => {}); const m = app.meterOfLink(id); if (m) app.meters.poll(m.id).catch(() => {}); const s = app.solarOfLink(id); if (s) app.solar.poll(s.id).catch(() => {}); },
  onRefused: (id) => {
    const group = app.linkGroup(id), last = app.linkRefusedLog.get(id) || 0;
    if (!group[0] || Date.now() - last < 10 * 60000) return;
    app.linkRefusedLog.set(id, Date.now());
    app.logEvent(group[0].cfg.id, 'admin', `${app.linkNames(id)} : connexion d'un autre module refusée`,
      "Un autre module a présenté l'adresse de raccordement. Si elle a été divulguée, créez-en une nouvelle (Modifier).");
  }
});
;
app.config.devices.forEach(app.registerDevice);
};
