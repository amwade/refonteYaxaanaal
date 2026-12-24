'use strict';
// Vues publiques des caméras
const http = require('http');
const { scrub: noIp } = require('../../sites/service/console');

exports.fonctions = (app) => {
// Masque les identifiants éventuellement présents dans une adresse de flux
app.hideSecrets = function hideSecrets(uri, password) {
  if (!uri) return uri;
  let s = String(uri).replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]*@/i, '$1').replace(/([?&](?:password|passwd|pwd|pass)=)[^&]*/gi, '$1••••');
  if (password && password.length >= 4) s = s.split(password).join('••••').split(encodeURIComponent(password)).join('••••');
  return s;
};
;

app.publicCamera = function publicCamera(cam) {
  const { password, snapshotUri, imageBefore, ...cfg } = cam.cfg;
  const streams = (cfg.streams || []).map(({ token, ...s }) => ({ ...s, uri: app.hideSecrets(s.uri, password) }));
  const main = streams[0]?.uri;
  return {
    ...cfg, site: app.localSites.of(cam.cfg), streams,
    ...(cfg.notes && { notes: cfg.notes.map((n) => n.replace('Sur Hikvision, activez ONVIF', 'Activez ONVIF dans la caméra')) }),
    // lien à ouvrir dans VLC ou un enregistreur : l'identifiant y figure, le lecteur demandera le mot de passe
    rtspUrl: main ? main.replace(/^rtsp:\/\//i, `rtsp://${encodeURIComponent(cfg.username || 'admin')}@`) : null,
    // derrière un boîtier, ni le lien du flux ni l'interface de la caméra ne sont joignables d'ici
    ...(cfg.via && { rtspUrl: null, boxName: app.boxName(cfg.via) }),
    webUrl: cfg.via ? null : `http://${cfg.host}${cfg.httpPort && cfg.httpPort !== 80 ? `:${cfg.httpPort}` : ''}`,
    hasSnapshot: Boolean(cam.client.snapshotUrl), protected: Boolean(password),
    live: app.video.running && streams.length > 0, hasSubStream: streams.length > 1,
    online: cam.online, lastSeen: cam.lastSeen, lastError: cam.lastError,
    snapshotPausedUntil: cam.client.paused ? cam.client.blockedUntil : null,
    relays: (cfg.relays || []).map((r, i) => ({ token: r.token, name: r.name || `Sortie ${i + 1}`, mode: r.mode, delay: r.delay,
      active: cam.relayState.get(r.token)?.active ?? null }))
  };
};
;

// Caméra vue du front : ni identifiant, ni lien de flux, ni interface de la caméra, ni adresse IP ou numéro de série
app.frontCamera = function frontCamera(cam) {
  const { username, rtspUrl, webUrl, streams, host, serial, lastError, notes, via, boxName, controls, ...c } = app.publicCamera(cam);
  return { ...c, lastError: lastError && noIp(lastError), notes: (notes || []).map(noIp), streams: streams.map(({ uri, ...x }) => x) };
};
};

