'use strict';
// Commandes des caméras : détection de ce que chacune permet, orientation avec arrêt de sécurité, positions enregistrées.
const ARRET_MS = 1500;      // sans nouvel ordre du navigateur dans ce délai, la caméra est arrêtée
const RENVOI_MS = 1000;     // un même mouvement est redit à la caméra au plus une fois par seconde (ONVIF s'arrête seul)
const JOURNAL_MS = 10 * 60000;
const erreur = (status, message) => Object.assign(new Error(message), { status });

exports.fonctions = (app) => {
  app.detectCameraControls = async function detectCameraControls(cam, force = false) {
    if (cam.controlProbe || (!force && (cam.cfg.controls || cam.controlRefused || cam.client.paused))) return;
    cam.controlProbe = true;
    try {
      cam.client.onvif = null;
      cam.ptzService = undefined;
      cam.cfg.controls = await cam.client.detectControls();
      cam.controlRefused = false;
      app.saveConfig();
    } catch (e) {
      // Mot de passe refusé : pas de nouvel essai de lui-même (la caméra bloquerait le compte)
      if (e.notAuthorized) cam.controlRefused = true;
      if (force) throw e;
    } finally { cam.controlProbe = false; }
  };

  const orientable = (cam) => {
    if (!cam.cfg.controls?.driver) throw erreur(409, "Cette caméra n'est pas orientable");
  };
  // Les ordres partent l'un après l'autre : un arrêt ne double jamais le mouvement qu'il suit
  const enFile = (cam, fn) => {
    const p = (cam.ptzFile || Promise.resolve()).catch(() => {}).then(fn);
    cam.ptzFile = p;
    return p;
  };
  const nul = (v) => !v.pan && !v.tilt && !v.zoom;

  app.cameraStop = function cameraStop(cam) {
    clearTimeout(cam.ptzTimer); cam.ptzTimer = null; cam.ptzOrdre = null;
    return enFile(cam, () => cam.client.ptz('stop'));
  };

  app.cameraMove = async function cameraMove(cam, b, actor) {
    orientable(cam);
    const borne = (x) => Math.max(-1, Math.min(1, Math.round((Number(x) || 0) * 100) / 100));
    const c = cam.cfg.controls, v = { pan: c.pan ? borne(b.pan) : 0, tilt: c.pan ? borne(b.tilt) : 0, zoom: c.zoom ? borne(b.zoom) : 0 };
    if (nul(v)) return app.cameraStop(cam);
    clearTimeout(cam.ptzTimer);
    cam.ptzTimer = setTimeout(() => app.cameraStop(cam).catch((e) => console.error(`Caméra ${cam.cfg.name} : arrêt non transmis (${e.message})`)), ARRET_MS);
    const cle = `${v.pan}|${v.tilt}|${v.zoom}`, now = Date.now();
    if (cam.ptzOrdre?.cle === cle && now - cam.ptzOrdre.at < RENVOI_MS) return;
    cam.ptzOrdre = { cle, at: now };
    try { await enFile(cam, () => cam.client.ptz('move', v)); }
    catch (e) { cam.ptzOrdre = null; throw e; }
    if (!cam.ptzNote || now - cam.ptzNote.at > JOURNAL_MS || cam.ptzNote.by !== actor) {
      cam.ptzNote = { at: now, by: actor };
      app.logEvent(cam.cfg.id, 'output', `Caméra ${cam.cfg.name} orientée à la main`, '', actor);
    }
  };

  app.cameraPresets = async function cameraPresets(cam) {
    orientable(cam);
    return cam.client.ptz('presets');
  };
  const position = async (cam, id) => {
    const p = (await app.cameraPresets(cam)).find((x) => x.id === id);
    if (!p) throw erreur(404, 'Position inconnue');
    return p;
  };
  app.cameraGoto = async function cameraGoto(cam, id, actor) {
    const p = await position(cam, id);
    await enFile(cam, () => cam.client.ptz('goto', id));
    app.logEvent(cam.cfg.id, 'output', `Caméra ${cam.cfg.name} envoyée à la position « ${p.name} »`, '', actor);
  };
  app.cameraSavePreset = async function cameraSavePreset(cam, name, actor) {
    orientable(cam);
    const nom = String(name || '').replace(/[<>&]/g, '').trim().slice(0, 40);
    if (!nom) throw erreur(400, 'Donnez un nom à la position');
    await enFile(cam, () => cam.client.ptz('save', nom));
    app.logEvent(cam.cfg.id, 'settings', `${cam.cfg.name} : position « ${nom} » enregistrée`, '', actor);
    return app.cameraPresets(cam);
  };
  app.cameraRemovePreset = async function cameraRemovePreset(cam, id, actor) {
    const p = await position(cam, id);
    await enFile(cam, () => cam.client.ptz('remove', id));
    app.logEvent(cam.cfg.id, 'settings', `${cam.cfg.name} : position « ${p.name} » effacée`, '', actor);
    return app.cameraPresets(cam);
  };
};
