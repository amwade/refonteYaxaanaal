'use strict';
// Caméras : suivi, image fixe et vidéo en continu
const path = require('path');
const { CameraClient } = require('../adapter/camera');
const { VideoBridge, sourceUrl } = require('../adapter/go2rtc');

exports.fonctions = (app) => {
app.registerCamera = function registerCamera(cfg) {
  app.cameras.set(cfg.id, { cfg, client: new CameraClient(cfg, cfg.via ? app.boitiers.route(cfg.via) : null), online: null, lastError: null, lastSeen: null, seenOnce: false, snap: null, pending: null,
    relayState: new Map() }); // jeton de sortie → { active, at } (ONVIF ne permet pas de relire l'état)
};
;

// Sorties relais d'une caméra ONVIF ajoutée avant leur prise en charge : recherche unique, puis enregistrement
app.detectCameraRelays = async function detectCameraRelays(cam, force = false) {
  if (!cam.cfg.onvifPort || cam.client.paused || cam.relayProbe || (!force && Array.isArray(cam.cfg.relays))) return;
  cam.relayProbe = true;
  try {
    cam.cfg.relays = await cam.client.relayOutputs();
    app.saveConfig();
  } catch (e) {
    if (!e.network && !e.notAuthorized && !e.paused && !/délai|injoignable|refusée|ECONN|EHOST/.test(e.message)) { cam.cfg.relays = []; app.saveConfig(); }
    if (force) throw e;
  } finally { cam.relayProbe = false; }
};
app.markCameraOnline = function markCameraOnline(cam) {
  if (cam.online === false && cam.seenOnce) app.logEvent(cam.cfg.id, 'online', `Caméra ${cam.cfg.name} de nouveau joignable`);
  cam.online = true; cam.lastError = null; cam.lastSeen = Date.now(); cam.seenOnce = true;
};
;

app.pollCamera = async function pollCamera(cam) {
  try {
    await cam.client.ping();
    app.markCameraOnline(cam);
    app.detectCameraRelays(cam).catch(() => {});
    app.detectCameraControls(cam).catch(() => {});
  } catch (e) {
    if (cam.online === true) app.logEvent(cam.cfg.id, 'offline', `Caméra ${cam.cfg.name} injoignable`, e.message);
    cam.online = false; cam.lastError = e.message;
  }
};
// Image fixe : une seule requête à la fois vers la caméra, et réutilisée pendant 1 s (plusieurs écrans ouverts)
app.cameraSnapshot = function cameraSnapshot(cam) {
  if (cam.snap && Date.now() - cam.snap.ts < 1000) return Promise.resolve(cam.snap);
  if (!cam.pending) {
    cam.pending = cam.client.snapshot()
      .then((img) => { cam.snap = { ...img, ts: Date.now() }; app.markCameraOnline(cam); return cam.snap; })
      .finally(() => { cam.pending = null; });
  }
  return cam.pending;
};
app.syncVideo = async function syncVideo() {
  const streams = {};
  // Caméra d'un boîtier : go2rtc la joint par un port local que le boîtier relaie
  const source = async (cam, s) => {
    let uri = s.uri;
    if (cam.cfg.via) {
      const u = new URL(uri);
      u.port = String(await app.boitiers.forward(cam.cfg.via, u.hostname, Number(u.port) || 554));
      u.hostname = '127.0.0.1';
      uri = u.toString();
    }
    return sourceUrl(uri, cam.cfg.username, cam.cfg.password);
  };
  for (const cam of [...app.cameras.values()]) {
    const [main, sub] = cam.cfg.streams || [];
    try {
      if (main) streams[cam.cfg.id] = await source(cam, main);
      if (sub) streams[`${cam.cfg.id}_sub`] = await source(cam, sub);
    } catch (e) { console.error(`Vidéo de la caméra ${cam.cfg.name} : ${e.message}`); }
  }
  return app.video.sync(streams);
};
app.syncVideoSoon = function syncVideoSoon(ms = 3000) {
  clearTimeout(app.videoSyncTimer);
  app.videoSyncTimer = setTimeout(() => { app.videoSyncTimer = null; app.syncVideo(); }, ms);
};
;
// Refus du mot de passe à l'ajout d'une caméra depuis 30 min (lus dans le journal, donc gardés après un redémarrage) :
// signalés dans la recherche, et l'ajout groupé essaie ces caméras en dernier
app.recentCameraRefusals = function recentCameraRefusals() {
  const since = Date.now() - 30 * 60000, out = new Map();
  for (const e of app.events) {
    if (e.ts < since || e.kind !== 'admin' || !/mot de passe refusé/i.test(e.detail || '')) continue;
    const m = /^Ajout de la caméra (\S+) impossible$/.exec(e.text);
    if (m) out.set(m[1], e.ts);
  }
  return out;
};
};

exports.demarrer = (app) => {
;
app.config.cameras.forEach(app.registerCamera);
;
app.pollCameras = () => Promise.all([...app.cameras.values()].map(app.pollCamera));
app.pollCameras();
setInterval(app.pollCameras, 30000);
;

// Vidéo en continu (go2rtc, facultatif : sans lui, seules les images fixes s'affichent)
app.videoCfg = app.config.video || {};
app.video = new VideoBridge({
  binPath: path.resolve(app.RACINE, app.videoCfg.go2rtc || `bin/go2rtc${process.platform === 'win32' ? '.exe' : ''}`),
  workDir: app.DATA_DIR, apiPort: app.videoCfg.apiPort || 1984, webrtcPort: app.videoCfg.webrtcPort || 8555
});
// Deux flux par caméra pour go2rtc : « <id> » (principal) et « <id>_sub » (secondaire, plus léger)
// Erreur go2rtc signalant un refus des identifiants par la caméra (RTSP 401)
app.LIVE_AUTH_ERROR = /\b401\b|unauthori[sz]ed|wrong user|user\/pass|password|authenticat/i;
app.liveName = (cam, which) => (which === 'sub' && cam.cfg.streams?.length > 1 ? `${cam.cfg.id}_sub` : cam.cfg.id);
;
app.syncVideo();
// Ajout groupé de caméras : go2rtc n'est relancé qu'une fois, quelques secondes après le dernier ajout
app.videoSyncTimer = null;
;
// Nom donné d'office : « Caméra 11 » pour 10.10.10.11 (jamais l'adresse entière, le nom est montré sur la supervision)
app.defaultCameraName = (host) => { const m = /^\d+\.\d+\.\d+\.(\d+)$/.exec(host); return m ? `Caméra ${m[1]}` : 'Caméra'; };
};
