'use strict';
// Réglages d'image d'une caméra : la passerelle garde les valeurs d'avant son premier changement, pour les rétablir.
const LIBELLES = { brightness: 'luminosité', contrast: 'contraste', saturation: 'saturation', sharpness: 'netteté', irCut: 'jour ou nuit' };
const MODES = { AUTO: 'automatique', ON: 'jour', OFF: 'nuit' };
const erreur = (status, message) => Object.assign(new Error(message), { status });

exports.fonctions = (app) => {
  const enValeurs = (s) => ({ ...Object.fromEntries(s.niveaux.map((n) => [n.key, n.value])), ...(s.irCut ? { irCut: s.irCut.value } : {}) });
  const vue = (cam, s) => ({ niveaux: s.niveaux, irCut: s.irCut, avant: cam.cfg.imageBefore || null });
  const dire = (k, v) => (k === 'irCut' ? MODES[v] || v : String(v));

  app.cameraImage = async function cameraImage(cam, { change, restore, actor }) {
    const s = await cam.client.imageSettings();
    if (!s.niveaux.length && !s.irCut) throw erreur(409, "Cette caméra ne propose aucun réglage d'image");
    if (!change && !restore) return vue(cam, s);

    const actuel = enValeurs(s);
    if (restore && !cam.cfg.imageBefore) throw erreur(409, 'Aucun ancien réglage à rétablir pour cette caméra');
    const voulu = restore ? cam.cfg.imageBefore : change;
    const envoi = {};
    for (const n of s.niveaux) {
      const v = voulu[n.key];
      if (v === undefined) continue;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < n.min || v > n.max) throw erreur(400, `${LIBELLES[n.key]} : entre ${n.min} et ${n.max}`);
      if (v !== n.value) envoi[n.key] = v;
    }
    if (s.irCut && voulu.irCut !== undefined) {
      if (!s.irCut.modes.includes(voulu.irCut)) throw erreur(400, 'jour ou nuit : mode non proposé par la caméra');
      if (voulu.irCut !== s.irCut.value) envoi.irCut = voulu.irCut;
    }
    if (Object.keys(envoi).length) {
      // Gardées avant l'envoi : si la caméra n'applique qu'une partie, on sait encore d'où elle vient
      if (!restore && !cam.cfg.imageBefore) { cam.cfg.imageBefore = actuel; app.saveConfig(); }
      await cam.client.setImage(envoi);
      app.logEvent(cam.cfg.id, 'settings', `${cam.cfg.name} : réglages d'image ${restore ? 'rétablis' : 'modifiés'}`,
        Object.entries(envoi).map(([k, v]) => `${LIBELLES[k]} ${dire(k, actuel[k])} → ${dire(k, v)}`).join(' · '), actor);
    }
    if (restore) { delete cam.cfg.imageBefore; app.saveConfig(); }
    return vue(cam, await cam.client.imageSettings());
  };
};
