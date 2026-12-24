'use strict';
// Reconnaissance : la passerelle prend une image de chaque caméra choisie, le moteur dit ce qu'il y voit, et la passerelle
// n'en garde que les nouveautés (une personne qui arrive, un véhicule de plus, une plaque lue), avec leur image.
// config.detection = { actif, joursGardes, alertes: { personne, animal, inconnu }, cameras: { id: { personne, animal,
// vehicule, plaque } }, vehicules: [{ id, plaque, libelle, ajoute }] }
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const depot = require('../../../core/repository/stockage');
const { Moteur } = require('../adapter/ia');

const GENRES = ['personne', 'animal', 'vehicule', 'plaque'];
const INTERVALLE_MS = 1500;      // pas plus d'une image par caméra dans ce délai
const PARALLELE = 3;             // images demandées en même temps aux caméras
const ABSENCE_MS = 60000;        // une personne ou un animal revu après ce délai est signalé de nouveau
const VEHICULE_MS = 30000;       // un véhicule signalé au plus toutes les 30 s par caméra
const PLAQUE_MS = 10 * 60000;    // la même plaque au plus toutes les 10 min par caméra
const ALERTE_MS = 10 * 60000;
const MAX_EVENEMENTS = 3000;
const SUR = 0.7;                 // au-dessus : signalé dès la première image ; en dessous : deux images de suite
const NOMS_ALERTE = { personne: 'Personne détectée', animal: 'Animal détecté', inconnu: 'Véhicule à la plaque non enregistrée' };

const normaliser = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Au plus un caractère de différence : deux lectures de la même plaque
function proches(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, ecarts = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++ecarts > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return ecarts + (a.length - i) + (b.length - j) <= 1;
}
function recouvrement(a, b) {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a[2] * a[3] + b[2] * b[3] - w * h);
}

exports.fonctions = (app) => {
  const reglages = () => app.config.detection;
  const dossier = () => path.join(app.DATA_DIR, 'detections');
  const journal = () => path.join(dossier(), 'evenements.jsonl');
  const fichierImage = (id) => path.join(dossier(), 'images', `${id}.jpg`);
  const choix = (id) => reglages().cameras[id];
  const active = (id) => { const c = choix(id); return Boolean(c && GENRES.some((g) => c[g])); };
  const etatDe = (cam) => (cam.ia ||= { vu: {}, presence: {}, maximum: {}, genres: [], pistes: [], lectures: [], annonces: [], alertes: {}, prochaine: 0, derniere: null, forcer: false, erreur: null });

  // ---------- Ce qui est nouveau dans une image ----------
  function nouveautes(cam, r, now) {
    const e = etatDe(cam), c = choix(cam.cfg.id) || {}, out = [];
    if (r.inchangee) { // scène identique : ce qui était là y est toujours
      for (const g of e.genres) e.presence[g] = now;
      for (const p of e.pistes) p.vu = now;
      return out;
    }
    e.forcer = false;
    for (const genre of ['personne', 'animal']) {
      const objets = c[genre] ? r.objets.filter((o) => o.genre === genre) : [];
      if (!objets.length) { e.genres = e.genres.filter((g) => g !== genre); continue; }
      const sur = objets.some((o) => o.score >= SUR) || (e.vu[genre] && now - e.vu[genre] < 30000);
      e.vu[genre] = now;
      if (!sur) { e.forcer = true; continue; }
      if (!e.genres.includes(genre)) e.genres.push(genre);
      const absent = !e.presence[genre] || now - e.presence[genre] > ABSENCE_MS;
      if (absent) e.maximum[genre] = 0;
      e.presence[genre] = now;
      // De nouveau là après une absence, ou plus nombreux qu'au signalement
      if (absent || objets.length > e.maximum[genre]) out.push({ genre, objets });
      e.maximum[genre] = Math.max(e.maximum[genre], objets.length);
    }

    const vehicules = c.vehicule ? r.objets.filter((o) => o.genre === 'vehicule') : [];
    const libres = new Set(e.pistes);
    for (const v of vehicules) {
      let piste = null, mieux = 0.3;
      for (const p of libres) { const x = recouvrement(p.boite, v.boite); if (x >= mieux) { mieux = x; piste = p; } }
      if (piste) { libres.delete(piste); Object.assign(piste, { boite: v.boite, vu: now, fois: piste.fois + 1, manques: 0, objet: v }); }
      else e.pistes.push({ boite: v.boite, vu: now, fois: 1, manques: 0, objet: v, signale: false });
    }
    for (const p of libres) p.manques++;
    e.pistes = e.pistes.filter((p) => p.manques < 3 || now - p.vu < 60000);
    const arrives = e.pistes.filter((p) => !p.signale && !p.manques && (p.fois >= 2 || p.objet.score >= SUR));
    if (e.pistes.some((p) => !p.signale && !p.manques && !arrives.includes(p))) e.forcer = true;
    for (const p of arrives) p.signale = true;
    if (arrives.length && now - (e.dernierVehicule || 0) > VEHICULE_MS) {
      e.dernierVehicule = now;
      out.push({ genre: 'vehicule', objets: arrives.map((p) => p.objet) });
    }

    e.annonces = e.annonces.filter((a) => now - a.at < PLAQUE_MS);
    e.lectures = e.lectures.filter((l) => now - l.at < 30000);
    for (const p of c.plaque ? r.plaques : []) {
      const texte = normaliser(p.texte);
      const deja = e.annonces.find((a) => proches(a.texte, texte));
      if (deja) { deja.at = now; continue; }
      let l = e.lectures.find((x) => proches(x.texte, texte));
      if (!l) e.lectures.push((l = { texte, score: p.score, fois: 0, at: now }));
      else if (p.score > l.score) Object.assign(l, { texte, score: p.score });
      l.fois++; l.at = now;
      if (l.fois < 2 && l.score < 0.9) { e.forcer = true; continue; }
      e.annonces.push({ texte: l.texte, at: now });
      e.lectures.splice(e.lectures.indexOf(l), 1);
      out.push({ genre: 'plaque', objets: [{ nom: 'plaque', score: l.score, boite: p.boite }], plaque: l.texte });
    }
    return out;
  }

  // ---------- Signalement : image gardée, ligne écrite, alerte hors horaires ----------
  function signaler(cam, n, vignette, now) {
    const id = `${now.toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const connu = n.plaque ? reglages().vehicules.find((v) => v.plaque === n.plaque) : null;
    const hors = app.isOffHours(now, app.localSites.of(cam.cfg));
    const ev = { id, ts: now, cam: cam.cfg.id, nom: cam.cfg.name, genre: n.genre, objets: n.objets.map((o) => o.nom), nombre: n.objets.length,
      score: Math.round(Math.max(...n.objets.map((o) => o.score)) * 100) / 100, boites: n.objets.map((o) => o.boite),
      ...(n.plaque && { plaque: n.plaque, vehicule: connu?.libelle ?? null, connu: Boolean(connu) }), hors };
    if (vignette) {
      fs.mkdirSync(path.join(dossier(), 'images'), { recursive: true, mode: 0o700 });
      depot.ecrire(fichierImage(id), Buffer.from(vignette, 'base64'), { mode: 0o600 });
      ev.image = true;
    }
    app.detections.push(ev);
    depot.ajouter(journal(), `${JSON.stringify(ev)}\n`, { mode: 0o600 });
    const sorte = n.genre === 'plaque' ? (connu ? null : 'inconnu') : NOMS_ALERTE[n.genre] ? n.genre : null;
    const e = etatDe(cam);
    if (hors && sorte && reglages().alertes[sorte] && now - (e.alertes[sorte] || 0) > ALERTE_MS) {
      e.alertes[sorte] = now;
      // Ni nom de personne, ni plaque, ni adresse dans le message : l'image et le détail sont dans le back-office
      app.notifier.notifyEvent({ title: `${NOMS_ALERTE[sorte]} hors horaires`, text: `Caméra « ${cam.cfg.name} ». Image dans l’espace client, Sécurité → Vidéosurveillance.`, level: 'warning', module: 'video', siteId: app.localSites.of(cam.cfg) });
    }
    return ev;
  }

  async function analyser(cam) {
    const e = etatDe(cam), debut = Date.now();
    try {
      const image = await app.cameraSnapshot(cam);
      const c = choix(cam.cfg.id);
      const r = await app.moteurIa.analyser(cam.cfg.id, image.buffer, { plaques: Boolean(c?.plaque), forcer: e.forcer });
      const now = Date.now();
      if (e.derniere) app.iaStats.cycle = lisser(app.iaStats.cycle, debut - e.debut);
      e.derniere = now; e.debut = debut; e.erreur = null;
      app.iaStats.images++;
      if (!r.inchangee) app.iaStats.ms = lisser(app.iaStats.ms, r.ms);
      if (active(cam.cfg.id)) for (const n of nouveautes(cam, r, now)) signaler(cam, n, r.vignette, now);
      e.prochaine = debut + INTERVALLE_MS;
    } catch (err) {
      e.erreur = err.message;
      // Mot de passe refusé : la reconnaissance n'insiste pas (la caméra bloquerait le compte)
      if (err.notAuthorized) e.refus = true;
      e.prochaine = Date.now() + 30000;
    }
  }
  const lisser = (avant, v) => (avant ? Math.round(avant * 0.9 + v * 0.1) : Math.round(v));

  const enCours = new Set();
  app.detectionTick = function detectionTick() {
    if (!reglages().actif || !app.moteurIa.installe) return;
    const now = Date.now();
    const dues = [...app.cameras.values()]
      .filter((c) => active(c.cfg.id) && !enCours.has(c) && c.online !== false && !c.client.paused && !c.ia?.refus && c.client.snapshotUrl && (c.ia?.prochaine || 0) <= now)
      .sort((a, b) => (a.ia?.derniere || 0) - (b.ia?.derniere || 0));
    for (const cam of dues.slice(0, PARALLELE - enCours.size)) {
      enCours.add(cam);
      analyser(cam).finally(() => enCours.delete(cam));
    }
  };

  app.purgeDetections = function purgeDetections(tout = false) {
    const limite = Date.now() - reglages().joursGardes * 86400000;
    let gardes = tout ? [] : app.detections.filter((e) => e.ts >= limite);
    gardes = gardes.slice(-MAX_EVENEMENTS);
    if (gardes.length === app.detections.length) return 0;
    const restent = new Set(gardes.map((e) => e.id));
    for (const e of app.detections) if (!restent.has(e.id)) fs.rmSync(fichierImage(e.id), { force: true });
    const retires = app.detections.length - gardes.length;
    app.detections = gardes;
    depot.ecrire(journal(), gardes.map((e) => `${JSON.stringify(e)}\n`).join(''), { mode: 0o600 });
    return retires;
  };

  app.detectionImage = (id) => {
    const e = app.detections.find((x) => x.id === id);
    try { return e?.image ? fs.readFileSync(fichierImage(e.id)) : null; } catch { return null; }
  };

  app.detectionEvents = function detectionEvents({ genre, camera, plaque, avant, limite = 60 }) {
    const cherche = normaliser(plaque);
    const tous = app.detections.filter((e) => (!genre || e.genre === genre) && (!camera || e.cam === camera) && (!cherche || (e.plaque || '').includes(cherche)));
    const page = tous.filter((e) => !avant || e.ts < avant).slice(-limite).reverse()
      .map((e) => ({ ...e, nom: app.cameras.get(e.cam)?.cfg.name || e.nom }));
    return { total: tous.length, events: page, suite: page.length === limite };
  };

  app.detectionEtat = function detectionEtat() {
    const r = reglages();
    return {
      moteur: { installe: app.moteurIa.installe, erreur: app.moteurIa.erreur, images: app.iaStats.images, ms: app.iaStats.ms, cycle: app.iaStats.cycle },
      actif: r.actif, joursGardes: r.joursGardes, alertes: r.alertes, envoi: Boolean(app.config.notifications?.enabled),
      cameras: [...app.cameras.values()].map((c) => ({ id: c.cfg.id, name: c.cfg.name, room: c.cfg.room || '', image: Boolean(c.client.snapshotUrl), online: c.online,
        choix: Object.fromEntries(GENRES.map((g) => [g, Boolean(choix(c.cfg.id)?.[g])])), derniere: c.ia?.derniere || null, erreur: c.ia?.erreur || null })),
      vehicules: r.vehicules
    };
  };

  const erreur = (message, status = 400) => Object.assign(new Error(message), { status });
  app.setDetection = function setDetection(b, actor) {
    const r = reglages();
    if (b.joursGardes !== undefined) {
      const n = Number(b.joursGardes);
      if (!Number.isInteger(n) || n < 1 || n > 90) throw erreur('Durée de conservation : de 1 à 90 jours');
      r.joursGardes = n;
    }
    if (b.actif !== undefined) {
      if (b.actif === true && !app.moteurIa.installe) throw erreur("Le moteur de reconnaissance n'est pas installé sur cette passerelle", 409);
      r.actif = b.actif === true;
    }
    for (const k of Object.keys(r.alertes)) if (typeof b.alertes?.[k] === 'boolean') r.alertes[k] = b.alertes[k];
    for (const [id, c] of Object.entries(b.cameras && typeof b.cameras === 'object' ? b.cameras : {})) {
      const cam = app.cameras.get(id);
      if (!cam) throw erreur('Caméra inconnue', 404);
      r.cameras[id] = Object.fromEntries(GENRES.map((g) => [g, c?.[g] === true]));
      cam.ia = null;
    }
    app.saveConfig();
    app.moteurIa.pannes = 0; app.moteurIa.pauseJusqua = 0;
    app.logEvent('cameras', 'admin', 'Réglages de la reconnaissance modifiés', '', actor);
    app.purgeDetections();
  };

  app.addVehicle = function addVehicle(b, actor) {
    const plaque = normaliser(b.plaque), libelle = String(b.libelle || '').trim().slice(0, 60);
    if (plaque.length < 4 || plaque.length > 10) throw erreur('Plaque : 4 à 10 lettres et chiffres (ex. DK 1234 AB)');
    if (reglages().vehicules.some((v) => v.plaque === plaque)) throw erreur('Cette plaque est déjà enregistrée', 409);
    if (reglages().vehicules.length >= 1000) throw erreur('1 000 véhicules au plus', 409);
    reglages().vehicules.push({ id: crypto.randomBytes(5).toString('hex'), plaque, libelle, ajoute: Date.now() });
    app.saveConfig();
    app.logEvent('cameras', 'admin', `Véhicule autorisé ajouté : ${plaque}`, libelle, actor);
  };
  app.removeVehicle = function removeVehicle(id, actor) {
    const i = reglages().vehicules.findIndex((v) => v.id === id);
    if (i < 0) throw erreur('Véhicule inconnu', 404);
    const [v] = reglages().vehicules.splice(i, 1);
    app.saveConfig();
    app.logEvent('cameras', 'admin', `Véhicule autorisé retiré : ${v.plaque}`, v.libelle, actor);
  };
};

exports.demarrer = (app) => {
  const c = app.config.detection || {};
  app.config.detection = { actif: c.actif === true, joursGardes: c.joursGardes || 15,
    alertes: { personne: true, animal: false, inconnu: true, ...c.alertes }, cameras: c.cameras || {}, vehicules: c.vehicules || [] };
  app.moteurIa = new Moteur({ dossier: path.join(app.RACINE, 'ia'), essai: process.env.YAX_IA_ESSAI || null });
  app.iaStats = { images: 0, ms: 0, cycle: 0 };
  const fichier = path.join(app.DATA_DIR, 'detections', 'evenements.jsonl');
  app.detections = [];
  if (depot.existe(fichier)) app.detections = depot.lireLignes(fichier).filter((e) => e && e.id && e.ts);
  fs.mkdirSync(path.dirname(fichier), { recursive: true, mode: 0o700 });
  app.purgeDetections();
  setInterval(() => app.purgeDetections(), 6 * 3600000).unref();
  setInterval(app.detectionTick, 250).unref();
  process.on('exit', () => app.moteurIa.arreter());
};
