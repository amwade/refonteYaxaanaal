'use strict';
// Jumeaux numériques des pièces : modèle 3D, scène, photos et repères des équipements. Ce sont des vues de l'intérieur d'un lieu :
// rien n'en sort sans une habilitation donnée au compte pour ce site (app.interiorAccess), à la lecture comme à l'écriture.
//   data/jumeaux.json (dépôt) : pièces, versions, scènes, photos, repères et leurs associations, vues enregistrées.
//   data/jumeaux/<id>/ (fichiers privés 0600, ou objets S3 ; hors sauvegarde) : v<N>/source.glb (reçu, jamais modifié), v<N>/scan.glb
//   (copie sans métadonnées, seule servie), v<N>/sol.glb (sol redécoupé, sur demande), v<N>/amenage.glb (rendu aménagé, sans
//   métadonnées), photos/<id>.jpg et <id>-mini.jpg.
// « current » : version sur laquelle travaille le gestionnaire. « published » : version que voient les autres comptes habilités (0 : aucune).
const crypto = require('crypto');
const path = require('path');
const depot = require('../../../core/repository/stockage');
const { MAIN } = require('../../sites/service/sites-locaux');
const { LIMITS, openGlb, checkGlb, deriveGlb, readFloor, fixFloor, publicFloor } = require('./glb');
const { cleanImage } = require('./images');
const { ROLES, MAX: SCENE, checkScene, checkView, toLocal, toScan, openPackage, writePackage } = require('./scene');

const MAX = { twins: 60, versions: 5, photos: 24, marks: 200, sensors: 4, views: 8, photo: 6e6, thumb: 4e5, side: 4096, thumbSide: 640, package: SCENE.package };
const MARGIN = 0.5; // un repère peut dépasser un peu du scan (applique au dos d'un mur), pas flotter dehors
const FORBIDDEN = 'Jumeau numérique inconnu ou non ouvert à votre compte';
const NO_DISK = 'Enregistrement impossible : stockage de la passerelle plein, en lecture seule ou injoignable';
const httpError = (status, message, extra) => Object.assign(new Error(message), { status, ...(extra && { extra }) });
const text = (v, max, label, { required = true } = {}) => {
  if (v !== undefined && v !== null && typeof v !== 'string') throw httpError(400, `${label} : texte attendu`);
  const t = String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().replace(/\s+/g, ' ');
  if ((required && !t) || t.length > max) throw httpError(400, `${label} : ${required ? 'à remplir, ' : ''}${max} caractères au plus`);
  return t;
};
const nf = (n) => n.toLocaleString('fr-FR');
const mm = (v) => Math.round(v * 1000) / 1000;
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const newId = (n = 9) => crypto.randomBytes(n).toString('base64url');
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
// Référence du scan, reprise du nom du fichier (« 260101-0900 »), sinon le nom lui-même
const scanRef = (v) => { const t = text(v, 200, 'Référence du scan', { required: false }).replace(/\.glb$/i, ''); return (t.match(/\d{6}-\d{4}/)?.[0] || t).slice(0, 60) || 'scan'; };

function checkPoint(v, label = 'Position') {
  if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) throw httpError(400, `${label} invalide : trois nombres en mètres attendus`);
  return v.map(mm);
}
const within = (xyz, b, margin = MARGIN) => xyz.every((x, k) => x >= b.min[k] - margin && x <= b.max[k] + margin);

// Un GLB abîmé peut tromper n'importe quelle lecture : toute erreur imprévue est un fichier refusé, jamais une panne
function guarded(read, message) { try { return read(); } catch (e) { if (e.status) throw e; throw httpError(400, message); } }
const readModel = (buf) => guarded(() => { const g = openGlb(buf), info = checkGlb(g); return { g, info, floor: readFloor(g, info.parts) }; }, 'Modèle illisible : exportez de nouveau le scan en GLB');
function readFurnished(p, scanNodes) {
  return guarded(() => {
    const g = openGlb(p.furnished), info = checkGlb(g), names = new Set();
    g.json.nodes.forEach((n, i) => { if (g.reached.has(i) && n.mesh !== undefined) names.add(String(n.name ?? '')); });
    return { clean: deriveGlb(g), triangles: info.triangles, scene: checkScene(p.scene, { nodes: names, scanNodes, photos: p.photos.map((x) => x.ref) }) };
  }, 'Modèle aménagé illisible');
}
function readPhoto(b, label = 'Photo') {
  const one = (raw, max, side, what) => {
    if (raw.length > max) throw httpError(413, `${what} trop lourde : ${nf(max / 1e6)} Mo au plus`);
    const c = cleanImage(raw, { keepOrientation: true });
    if (c.mime !== 'image/jpeg') throw httpError(400, `${what} : image JPEG attendue`);
    if (c.width > side || c.height > side) throw httpError(400, `${what} : ${side} pixels de côté au plus`);
    return c;
  };
  return { full: one(b.image, MAX.photo, MAX.side, label), mini: one(b.thumb, MAX.thumb, MAX.thumbSide, `${label}, miniature`), title: text(b.title, 80, 'Titre de la photo', { required: false }) };
}

class Twins {
  // device(id) → { kind: device|sensor, name, site, building, room } ou null ; sites : LocalSites ; store : lireObjet, ecrireObjet, supprimerObjets
  constructor({ file, dir, sites, device, logEvent, store = depot, now = Date.now }) {
    Object.assign(this, { file, dir, sites, device, logEvent, store, now });
    this.items = []; this.queue = Promise.resolve();
    try { const s = JSON.parse(depot.lire(file, 'utf8')); if (Array.isArray(s.items)) this.items = s.items.filter((x) => x?.id && Array.isArray(x.versions) && Array.isArray(x.marks)); } catch { /* aucun jumeau encore */ }
    this.saved = JSON.stringify(this.items);
  }
  // Écriture refusée (disque plein) : la mémoire revient au dernier état enregistré, l'écran ne montre jamais ce qui n'est pas gardé
  save() {
    const next = JSON.stringify(this.items);
    try { depot.ecrire(this.file, `{"items":${next}}`, { mode: 0o600 }); this.saved = next; }
    catch { this.items = JSON.parse(this.saved); throw httpError(500, NO_DISK); }
  }
  // Une écriture à la fois : deux imports ou deux gestes simultanés ne se mélangent pas
  run(work) { const next = this.queue.then(work); this.queue = next.catch(() => {}); return next; }
  log(what, detail, by) { this.logEvent('jumeaux', 'admin', what, detail, by); }
  find(id) { return this.items.find((x) => x.id === id) || null; }
  get(id) { const x = this.find(id); if (!x) throw httpError(403, FORBIDDEN); return x; }
  count(site) { return this.items.filter((x) => x.site === site).length; }
  version(t, v = t.current) { const x = t.versions.find((y) => y.v === Number(v)); if (!x) throw httpError(404, 'Version inconnue'); return x; }
  at(t, ...rest) { return path.join(this.dir, t.id, ...rest); }

  // ---------- Fichiers ----------
  async put(file, data, mode = 0o600) { try { await this.store.ecrireObjet(file, data, { mode }); } catch { throw httpError(500, NO_DISK); } }
  async read(file) { try { return await this.store.lireObjet(file); } catch { throw httpError(410, 'Fichier absent de cette passerelle : importez de nouveau la pièce (les modèles et photos ne font pas partie des sauvegardes)'); } }
  async drop(target) { try { await this.store.supprimerObjets(target); } catch { /* fichier ouvert ou stockage coupé : la fiche, elle, est retirée */ } }

  // ---------- Pièces et versions ----------
  place(b) {
    const rooms = Array.isArray(b.rooms) ? b.rooms : [];
    if (rooms.length > 12) throw httpError(400, '12 pièces au plus pour un même jumeau numérique');
    return { building: text(b.building, 60, 'Bâtiment', { required: false }), rooms: [...new Set(rooms.map((r) => text(r, 60, 'Pièce')))] };
  }
  create(b) {
    const site = this.sites.check(b.site) || MAIN, name = text(b.name, 60, 'Nom'), where = this.place(b);
    if (this.items.length >= MAX.twins) throw httpError(409, `${MAX.twins} jumeaux numériques au plus sur cette passerelle`);
    return { id: newId(), site, name, ...where, createdAt: this.now(), seq: 0, current: 0, published: 0, archived: null, versions: [], photos: [], marks: [], views: [] };
  }
  // pack : { digest, furnished: { clean, triangles, scene } } quand la version vient d'un paquet
  async addVersion(t, buf, model, scan, pack = null) {
    if (t.versions.length >= MAX.versions) throw httpError(409, `${MAX.versions} versions au plus : supprimez-en une ancienne d'abord`);
    const { g, info, floor } = model, digest = sha(buf), v = t.seq + 1, before = t.versions.find((x) => x.v === t.current), f = pack?.furnished;
    const { parts, ...stats } = info;
    try {
      await this.put(this.at(t, `v${v}`, 'source.glb'), buf, 0o400); await this.put(this.at(t, `v${v}`, 'scan.glb'), deriveGlb(g));
      if (f) await this.put(this.at(t, `v${v}`, 'amenage.glb'), f.clean);
    } catch (e) { await this.drop(this.at(t, `v${v}`)); throw e; }
    t.seq = v; t.current = v;
    t.versions.push({ v, scan: scanRef(scan), addedAt: this.now(), bytes: buf.length, sha256: digest, ...stats, parts, floor: publicFloor(floor), floorFixed: false,
      pack: pack?.digest || null, furnished: f ? { bytes: f.clean.length, triangles: f.triangles } : null, scene: f?.scene || null });
    const added = [];
    for (const m of f?.scene.marks || []) {
      const known = t.marks.find((x) => x.id === m.id);
      if (known) Object.assign(known, { label: m.label, role: m.role }); else { t.marks.push({ id: m.id, label: m.label, role: m.role, deviceId: null, sensors: [], at: {}, rev: 1 }); added.push(m.id); }
    }
    // Même scan, scène refaite : les repères déjà posés à la main restent justes
    if (before?.sha256 === digest) for (const m of t.marks) if (m.at[before.v]) m.at[v] = m.at[before.v];
    return { v, marks: added };
  }
  // → { twin, already, restored } : le même scan n'entre qu'une fois sur un site ; s'il y est, ses fichiers absents sont remis en place
  async add(buf, b, by) {
    const model = readModel(buf), known = this.sameScan(buf, this.sites.check(b.site) || MAIN);
    if (known) return { twin: known, already: true, restored: await this.refillScan(known, buf, model, true, by) };
    const t = this.create(b);
    const { v } = await this.addVersion(t, buf, model, b.scan);
    t.lastImport = { v, at: this.now(), created: true, before: { current: 0, published: 0 }, photos: [], marks: [] };
    this.items.push(t);
    try { this.save(); } catch (e) { await this.drop(this.at(t)); throw e; }
    this.log(`Jumeau numérique ajouté : ${t.name}`, this.where(t), by);
    return { twin: t, already: false, restored: 0 };
  }
  sameScan(buf, site) { const digest = sha(buf); return this.items.find((t) => t.site === site && t.versions.some((v) => v.sha256 === digest)) || null; }
  refillScan(t, scan, model, write, by) { const digest = sha(scan); return this.refill(t, t.versions.filter((v) => v.sha256 === digest), { scan, model }, write, by); }
  where(t) { return [this.sites.multi && this.sites.name(t.site), t.building, t.rooms.join(', '), `scan ${this.version(t).scan}`].filter(Boolean).join(' · '); }
  // Nouveau scan de la même pièce : brouillon, la version publiée ne change pas ; les positions sont à contrôler avant de resservir
  async replace(t, buf, scan, by) {
    const digest = sha(buf), same = t.versions.find((v) => v.sha256 === digest);
    if (same) throw httpError(409, `Ce fichier est déjà la version ${same.v}`);
    const before = { current: t.current, published: t.published }, { v } = await this.addVersion(t, buf, readModel(buf), scan);
    t.lastImport = { v, at: this.now(), created: false, before, photos: [], marks: [] };
    try { this.save(); } catch (e) { await this.drop(this.at(t, `v${v}`)); throw e; }
    const old = t.marks.filter((m) => this.position(t, m)?.from === 'old').length;
    this.log(`Nouveau scan : ${t.name}`, `version ${v}, scan ${this.version(t).scan}${old ? ` · ${plural(old, 'position', 'positions')} à contrôler` : ''}`, by);
    return t;
  }
  update(t, b, by) {
    const next = {};
    if (b.name !== undefined) next.name = text(b.name, 60, 'Nom');
    if (b.building !== undefined || b.rooms !== undefined) Object.assign(next, this.place({ building: b.building ?? t.building, rooms: b.rooms ?? t.rooms }));
    if (b.scan !== undefined) this.version(t).scan = scanRef(text(b.scan, 60, 'Référence du scan'));
    Object.assign(t, next); this.save();
    this.log(`Jumeau numérique modifié : ${t.name}`, this.where(t), by);
    return t;
  }
  use(t, v, by) {
    const x = this.version(t, v);
    if (x.v === t.current) return t;
    t.current = x.v; this.save();
    this.log(`Version ${x.v} reprise en travail : ${t.name}`, `scan ${x.scan}`, by);
    return t;
  }
  // Publier une version plus ancienne, c'est revenir en arrière. null : plus rien de publié.
  publish(t, v, by) {
    if (v === null) {
      if (!t.published) return t;
      t.published = 0; this.save();
      this.log(`Publication retirée : ${t.name}`, 'visible des seuls gestionnaires habilités', by);
      return t;
    }
    if (t.archived) throw httpError(409, 'Jumeau numérique archivé : sortez-le des archives avant de le publier');
    const x = this.version(t, v);
    if (x.v === t.published && x.v === t.current) return t;
    t.published = x.v; t.current = x.v; this.save();
    this.log(`Version ${x.v} publiée : ${t.name}`, `scan ${x.scan}`, by);
    return t;
  }
  archive(t, on, by) {
    if (typeof on !== 'boolean') throw httpError(400, 'Choix manquant (archived : true ou false)');
    if (on === Boolean(t.archived)) return t;
    t.archived = on ? this.now() : null; this.save();
    this.log(on ? `Jumeau numérique archivé : ${t.name}` : `Jumeau numérique sorti des archives : ${t.name}`, on ? 'fichiers gardés, plus affiché' : '', by);
    return t;
  }
  async dropVersion(t, v, by) {
    const x = this.version(t, v);
    if (x.v === t.published) throw httpError(409, 'Version publiée : publiez-en une autre avant de la supprimer');
    if (x.v === t.current) throw httpError(409, 'Version affichée : choisissez-en une autre avant de la supprimer');
    this.forget(t, x.v); delete t.lastImport; this.save();
    await this.drop(this.at(t, `v${x.v}`));
    this.log(`Version supprimée : ${t.name}`, `version ${x.v}, scan ${x.scan}`, by);
    return t;
  }
  forget(t, v) { t.versions = t.versions.filter((y) => y.v !== v); t.views = t.views.filter((y) => y.v !== v); for (const m of t.marks) delete m.at[v]; }
  async remove(t, by) {
    this.items = this.items.filter((x) => x !== t); this.save();
    await this.drop(this.at(t));
    this.log(`Jumeau numérique supprimé : ${t.name}`, `${plural(t.versions.length, 'version', 'versions')}, ${plural(t.photos.length, 'photo', 'photos')} et les repères`, by);
  }
  // Fichiers d'une pièce déjà connue qui manquent ici (configuration restaurée sur un autre poste : les sauvegardes n'ont ni modèles ni photos).
  // c : { scan, model, furnished, photos } relu du fichier d'origine. write faux : compte seulement. → nombre de fichiers remis ou à remettre.
  async refill(t, versions, c, write, by) {
    const todo = [], need = async (file, data, mode) => { try { await this.store.lireObjet(file); } catch { todo.push([file, data, mode]); } };
    const same = c.photos ? t.photos.map((p) => [p, c.photos.find((x) => x.sha === p.sha)]).filter(([, x]) => x) : [], before = JSON.stringify(versions);
    for (const v of versions) {
      const file = (name) => this.at(t, `v${v.v}`, name);
      // Un paquet exporté porte la copie nettoyée du scan : elle devient alors le scan d'origine de cette version
      await need(file('source.glb'), () => { Object.assign(v, { sha256: sha(c.scan), bytes: c.scan.length }); return c.scan; }, 0o400);
      await need(file('scan.glb'), () => deriveGlb(c.model.g));
      if (v.furnished && c.furnished) await need(file('amenage.glb'), () => c.furnished.clean);
      if (v.floorFixed) await need(file('sol.glb'), () => this.fixedFloor(c.scan));
    }
    for (const [p, x] of same) { await need(this.at(t, 'photos', `${p.id}.jpg`), () => x.full.data); await need(this.at(t, 'photos', `${p.id}-mini.jpg`), () => x.mini.data); }
    if (!write || !todo.length) return todo.length;
    for (const [file, data, mode] of todo) await this.put(file, data(), mode);
    if (JSON.stringify(versions) !== before) this.save();
    this.log(`Fichiers remis en place : ${t.name}`, plural(todo.length, 'fichier', 'fichiers'), by);
    return todo.length;
  }
  // Copie au sol redécoupé, relue avant de servir : même contour, plus aucun recouvrement
  fixedFloor(source) {
    const { g, floor } = readModel(source), fixed = fixFloor(g, floor), check = readModel(fixed);
    if (!check.floor || check.floor.overlap || Math.abs(check.floor.area - floor.area) > floor.area * 1e-3) throw httpError(409, "La correction n'aboutit pas sur ce scan : le sol d'origine est gardé");
    return fixed;
  }
  // Correction du sol : demandée par le gestionnaire pour ce scan, faite dans une copie, toujours réversible
  async setFloor(t, correct, by) {
    const v = this.version(t);
    if (typeof correct !== 'boolean') throw httpError(400, 'Choix manquant (correct : true ou false)');
    if (correct === v.floorFixed) return t;
    if (correct) {
      const source = await this.read(this.at(t, `v${v.v}`, 'source.glb'));
      if (sha(source) !== v.sha256) throw httpError(409, "Le scan d'origine a changé sur le disque : importez-le de nouveau");
      await this.put(this.at(t, `v${v.v}`, 'sol.glb'), this.fixedFloor(source));
    }
    v.floorFixed = correct; this.save();
    this.log(correct ? `Sol redécoupé dans une copie : ${t.name}` : `Sol du scan d'origine rétabli : ${t.name}`, `version ${v.v}, scan ${v.scan}`, by);
    return t;
  }
  // what : scan (copie servie), source (fichier reçu), furnished (rendu aménagé)
  async modelFile(t, v, what = 'scan') {
    const x = this.version(t, v);
    if (what === 'furnished' && !x.furnished) throw httpError(404, 'Cette version n’a pas de rendu aménagé');
    return { data: await this.read(this.at(t, `v${x.v}`, what === 'source' ? 'source.glb' : what === 'furnished' ? 'amenage.glb' : x.floorFixed ? 'sol.glb' : 'scan.glb')), name: `scan-${x.scan.replace(/[^\w-]+/g, '-')}.glb` };
  }

  // ---------- Paquets : pièce complète (scan, rendu aménagé, scène, photos) ----------
  // Tout est lu et contrôlé avant la première écriture ; la même pièce n'entre qu'une fois sur un site.
  readPackage(buf) {
    const p = openPackage(buf), model = readModel(p.scan.glb), furnished = p.furnished ? readFurnished(p, model.g.json.nodes.length) : null;
    const photos = p.photos.map((x) => { const r = readPhoto(x); return { ref: x.ref, ...r, sha: sha(r.full.data) }; });
    // Empreinte du contenu nettoyé, sans la position des repères ni le numéro des photos : un paquet exporté d'ici est reconnu à son retour
    const { marks = [], views = [], ...scene } = furnished?.scene || {}, contenu = [sha(deriveGlb(model.g)), furnished && sha(furnished.clean), scene, marks.map(({ at: _at, ...m }) => m), views.map(({ photo: _photo, ...v }) => v), photos.map((x) => x.sha).sort()];
    return { ...p, model, furnished, photos, digest: sha(JSON.stringify(contenu)) };
  }
  refillPackage(t, p, write, by) { return this.refill(t, t.versions.filter((v) => v.pack === p.digest), { scan: p.scan.glb, model: p.model, furnished: p.furnished, photos: p.photos }, write, by); }
  same(p, site) { return this.items.find((t) => t.site === site && t.versions.some((v) => v.pack === p.digest)) || null; }
  // Ce qu'il faut pour dessiner le scan : le même objet pour une version et pour un fichier pas encore importé
  drawing({ bounds, named, parts }, floor) { return { bounds, named, parts, floor }; }
  // Aperçu d'un scan seul, avant import ; existing : pièce du site qui l'a déjà, lost : ses fichiers absents de cette passerelle, que l'import remettrait
  async reportScan(buf, site) {
    const model = readModel(buf), { info } = model, known = this.sameScan(buf, site);
    return { name: '', scan: '', bytes: buf.length, triangles: info.triangles, furnished: false, size: info.bounds.max.map((x, k) => mm(x - info.bounds.min[k])), views: [], marks: [], photos: 0,
      existing: known ? { id: known.id, name: known.name, archived: Boolean(known.archived), lost: await this.refillScan(known, buf, model, false) } : null, model: this.drawing(info, publicFloor(model.floor)) };
  }
  async report(p, site) {
    const known = this.same(p, site), { info } = p.model;
    return { name: text(p.name, 60, 'Nom', { required: false }) || 'Pièce', scan: scanRef(p.scan.ref), bytes: p.scan.glb.length + (p.furnished?.clean.length || 0), triangles: info.triangles, furnished: Boolean(p.furnished),
      size: info.bounds.max.map((x, k) => mm(x - info.bounds.min[k])), views: (p.furnished?.scene.views || []).map((v) => v.label), marks: (p.furnished?.scene.marks || []).map(({ id, label, role }) => ({ id, label, role, kind: ROLES[role] })),
      photos: p.photos.length, existing: known && { id: known.id, name: known.name, archived: Boolean(known.archived), lost: await this.refillPackage(known, p, false) } };
  }
  async importPackage(p, b, by) {
    const site = this.sites.check(b.site) || MAIN, known = this.same(p, site), report = await this.report(p, site);
    if (known) return { already: true, restored: await this.refillPackage(known, p, true, by), twin: known, report };
    const target = b.twin ? this.get(b.twin) : null;
    if (target && target.site !== site) throw httpError(400, 'Cette pièce appartient à un autre site');
    if (target?.archived) throw httpError(409, 'Jumeau numérique archivé : sortez-le des archives avant de lui donner une version');
    const t = target || this.create({ site, name: b.name || report.name, building: b.building, rooms: b.rooms });
    const fresh = p.photos.filter((x) => !t.photos.some((y) => y.sha === x.sha));
    if (t.photos.length + fresh.length > MAX.photos) throw httpError(409, `${MAX.photos} photos au plus : retirez-en de cette pièce avant d'importer ce paquet`);
    const before = { current: t.current, published: t.published }, added = await this.addVersion(t, p.scan.glb, p.model, p.scan.ref, { digest: p.digest, furnished: p.furnished }), photos = [];
    try {
      for (const x of fresh) { photos.push(x.id = newId()); await this.writePhoto(t, x); }
      const v = this.version(t);
      for (const view of v.scene?.views || []) if (view.photo) { const ref = p.photos.find((x) => x.ref === view.photo); view.photo = t.photos.find((y) => y.sha === ref.sha).id; }
      t.lastImport = { v: added.v, at: this.now(), created: !target, before, photos, marks: added.marks };
      if (!target) this.items.push(t);
      this.save();
    } catch (e) {
      if (!target) await this.drop(this.at(t)); else { await this.drop(this.at(t, `v${added.v}`)); for (const id of photos) await this.dropFiles(t, id); }
      this.items = JSON.parse(this.saved);
      throw e;
    }
    this.log(target ? `Nouvelle version importée : ${t.name}` : `Jumeau numérique importé : ${t.name}`, `${this.where(t)} · ${plural(fresh.length, 'photo', 'photos')}, ${plural(added.marks.length, 'repère à associer', 'repères à associer')}`, by);
    return { already: false, restored: 0, twin: t, report };
  }
  // Retour à l'état d'avant l'import, tant que cette version n'est pas publiée
  async undoImport(t, by) {
    const x = t.lastImport;
    if (!x || !t.versions.some((v) => v.v === x.v)) throw httpError(409, 'Aucun import à annuler');
    if (t.published === x.v) throw httpError(409, x.created ? 'Import déjà publié : retirez la publication ou supprimez la pièce' : 'Import déjà publié : publiez une autre version d’abord');
    if (x.created) { await this.remove(t, by); return null; }
    this.forget(t, x.v); t.current = x.before.current;
    t.photos = t.photos.filter((p) => !x.photos.includes(p.id)); t.marks = t.marks.filter((m) => !x.marks.includes(m.id) || m.deviceId);
    delete t.lastImport; this.save();
    await this.drop(this.at(t, `v${x.v}`)); for (const id of x.photos) await this.dropFiles(t, id);
    this.log(`Import annulé : ${t.name}`, `version ${x.v} retirée`, by);
    return t;
  }
  // Paquet de la version affichée, à garder ou à importer ailleurs. Aucun équipement ni capteur dedans : seulement les repères.
  async exportPackage(t) {
    const v = this.version(t), scan = await this.read(this.at(t, `v${v.v}`, 'scan.glb')), refs = new Map(t.photos.map((p, i) => [p.id, `p${i}`]));
    const scene = v.scene && { ...v.scene, views: v.scene.views.map(({ photo, ...x }) => ({ ...x, ...(refs.has(photo) && { photo: refs.get(photo) }) })),
      marks: v.scene.marks.map((m) => { const own = t.marks.find((x) => x.id === m.id)?.at[v.v]; return own ? { ...m, at: toLocal(v.scene.frame, own) } : m; }) };
    const photos = [];
    for (const p of t.photos) photos.push({ ref: refs.get(p.id), title: p.title, image: await this.read(this.at(t, 'photos', `${p.id}.jpg`)), thumb: await this.read(this.at(t, 'photos', `${p.id}-mini.jpg`)) });
    return { data: writePackage({ name: t.name, scan: { ref: v.scan, glb: scan }, furnished: v.furnished && await this.read(this.at(t, `v${v.v}`, 'amenage.glb')), scene, photos }), name: `piece-${v.scan.replace(/[^\w-]+/g, '-')}.yaxjumeau.json` };
  }

  // ---------- Photos ----------
  async writePhoto(t, x) {
    await this.put(this.at(t, 'photos', `${x.id}.jpg`), x.full.data); await this.put(this.at(t, 'photos', `${x.id}-mini.jpg`), x.mini.data);
    t.photos.push({ id: x.id, title: x.title, addedAt: this.now(), width: x.full.width, height: x.full.height, sha: x.sha });
  }
  async dropFiles(t, id) { for (const f of [`${id}.jpg`, `${id}-mini.jpg`]) await this.drop(this.at(t, 'photos', f)); }
  async addPhoto(t, b, by) {
    if (t.photos.length >= MAX.photos) throw httpError(409, `${MAX.photos} photos au plus par pièce`);
    const raw = (v, label) => { const x = typeof v === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(v) ? Buffer.from(v, 'base64') : null; if (!x?.length) throw httpError(400, `${label} manquante ou illisible`); return x; };
    const image = raw(b.image, 'Photo'), r = readPhoto({ title: b.title, image, thumb: raw(b.thumb, 'Miniature') }), x = { id: newId(), sha: sha(r.full.data), ...r };
    if (t.photos.some((p) => p.sha === x.sha)) throw httpError(409, 'Cette photo est déjà là');
    try { await this.writePhoto(t, x); this.save(); } catch (e) { await this.dropFiles(t, x.id); this.items = JSON.parse(this.saved); throw e; }
    this.log(`Photo ajoutée : ${t.name}`, x.title, by);
    return t;
  }
  photo(t, id) { const p = t.photos.find((x) => x.id === id); if (!p) throw httpError(404, 'Photo inconnue'); return p; }
  photoFile(t, id, thumb) { const p = this.photo(t, id); return this.read(this.at(t, 'photos', `${p.id}${thumb ? '-mini' : ''}.jpg`)); }
  async dropPhoto(t, id, by) {
    const p = this.photo(t, id);
    t.photos = t.photos.filter((x) => x !== p);
    for (const v of t.versions) for (const x of v.scene?.views || []) if (x.photo === p.id) delete x.photo;
    this.save(); await this.dropFiles(t, p.id);
    this.log(`Photo retirée : ${t.name}`, p.title, by);
    return t;
  }

  // ---------- Repères et associations ----------
  // Un repère a un nom local à la pièce (« frigo »), jamais celui d'un module. Le module est choisi à la main parmi ceux de la pièce.
  covers(t, d) { return (!t.building || !d.building || d.building === t.building) && (!t.rooms.length || !d.room || t.rooms.includes(d.room)); }
  linkable(t, id, kinds) {
    const d = typeof id === 'string' ? this.device(id) : null;
    if (!d || d.site !== t.site || !kinds.includes(d.kind)) throw httpError(409, kinds.includes('device') ? "Équipement inconnu ou d'un autre site" : "Capteur inconnu ou d'un autre site");
    if (!this.covers(t, d)) throw httpError(409, `${d.name} est rangé dans une autre pièce : changez son emplacement ou les pièces de ce jumeau numérique`);
    return d;
  }
  // Un équipement n'est représenté qu'une fois : sinon sa puissance compterait deux fois
  taken(t, id, except) {
    for (const x of this.items) {
      if (x.archived && x !== t) continue;
      const m = x.marks.find((y) => (x !== t || y !== except) && (y.deviceId === id || y.sensors.includes(id)));
      if (m) throw httpError(409, `${this.device(id).name} est déjà associé à « ${m.label} »${x === t ? '' : `, dans « ${x.name} »`}`);
    }
  }
  // Position dans une version : posée à la main, sinon celle de la scène, sinon la dernière connue dans un autre scan (à contrôler)
  position(t, m, v = this.version(t)) {
    if (m.at[v.v]) return { xyz: m.at[v.v], from: 'hand' };
    const s = v.scene?.marks.find((x) => x.id === m.id);
    if (s) return { xyz: toScan(v.scene.frame, s.at), from: 'scene' };
    for (const x of [...t.versions].sort((a, b) => b.v - a.v)) { if (x === v) continue; const p = m.at[x.v] || (() => { const y = x.scene?.marks.find((z) => z.id === m.id); return y && toScan(x.scene.frame, y.at); })(); if (p) return { xyz: p, from: 'old' }; }
    return null;
  }
  checkVersion(t, v) { if (Number(v) !== t.current) throw httpError(409, 'La version affichée a changé entre-temps : rechargez la page', { conflict: true }); return this.version(t); }
  mark(t, id) { const m = t.marks.find((x) => x.id === id); if (!m) throw httpError(404, 'Repère inconnu'); return m; }
  inScene(t, m) { return t.versions.some((v) => v.scene?.marks.some((x) => x.id === m.id)); }
  checkRev(m, rev) { if (Number(rev) !== m.rev) throw httpError(409, `« ${m.label} » a été modifié entre-temps par un autre poste : sa position et son association à jour sont affichées`, { conflict: true }); }
  spot(xyz, v) { const p = checkPoint(xyz); if (!within(p, v.bounds)) throw httpError(400, 'Position en dehors du modèle'); return p; }
  addMark(t, b, by) {
    const v = this.checkVersion(t, b.version), xyz = this.spot(b.xyz, v), d = b.deviceId ? this.linkable(t, b.deviceId, ['device', 'sensor']) : null;
    if (d) this.taken(t, b.deviceId);
    if (t.marks.length >= MAX.marks) throw httpError(409, `${MAX.marks} repères au plus par pièce`);
    const label = text(b.label ?? d?.name, 60, 'Libellé du repère');
    let n = 1; while (t.marks.some((m) => m.id === `r${n}`)) n++;
    t.marks.push({ id: `r${n}`, label, role: 'other', deviceId: b.deviceId || null, ...(d && { name: d.name }), sensors: [], at: { [v.v]: xyz }, rev: 1 });
    this.save(); this.log(`Repère ajouté : ${t.name}`, label, by);
    return t;
  }
  // { rev, version, xyz | reset | confirm, label, deviceId, sensors } : tout est contrôlé avant la première écriture
  setMark(t, id, b, by) {
    const m = this.mark(t, id), v = this.checkVersion(t, b.version), done = [], next = {};
    this.checkRev(m, b.rev);
    if (b.xyz !== undefined) { next.xyz = this.spot(b.xyz, v); done.push('déplacé'); }
    else if (b.reset) { if (!v.scene?.marks.some((x) => x.id === m.id)) throw httpError(409, 'Ce repère n’a pas de position d’origine dans cette version'); next.xyz = null; done.push('remis à sa position d’origine'); }
    else if (b.confirm) { const p = this.position(t, m, v); if (p?.from !== 'old') throw httpError(400, 'Position déjà contrôlée'); if (!within(p.xyz, v.bounds)) throw httpError(409, `« ${m.label} » se trouve hors du nouveau modèle : replacez-le`); next.xyz = p.xyz; done.push('position contrôlée'); }
    if (b.label !== undefined) { next.label = text(b.label, 60, 'Libellé du repère'); if (next.label !== m.label) done.push(`renommé « ${next.label} »`); }
    if (b.deviceId !== undefined && b.deviceId !== m.deviceId) {
      if (b.deviceId === null) { next.deviceId = null; done.push(`${this.device(m.deviceId)?.name || m.name || 'équipement'} dissocié`); }
      else { const d = this.linkable(t, b.deviceId, m.role === 'other' ? ['device', 'sensor'] : ['device']); this.taken(t, b.deviceId, m); next.deviceId = b.deviceId; next.name = d.name; done.push(`associé à ${d.name}`); }
    }
    if (b.sensors !== undefined) {
      if (!Array.isArray(b.sensors) || b.sensors.length > MAX.sensors || new Set(b.sensors).size !== b.sensors.length) throw httpError(400, `${MAX.sensors} capteurs au plus par repère`);
      for (const x of b.sensors) if (!m.sensors.includes(x)) { this.linkable(t, x, ['sensor']); this.taken(t, x, m); }
      if (JSON.stringify(b.sensors) !== JSON.stringify(m.sensors)) { next.sensors = [...b.sensors]; done.push(b.sensors.length ? `capteurs : ${b.sensors.map((x) => this.device(x)?.name || 'capteur retiré').join(', ')}` : 'capteurs dissociés'); }
    }
    if (!done.length) return t;
    const { xyz, ...rest } = next;
    if (xyz === null) delete m.at[v.v]; else if (xyz) m.at[v.v] = xyz;
    Object.assign(m, rest); if (m.deviceId === null) delete m.name;
    m.rev += 1; this.save();
    this.log(`Repère « ${m.label} » : ${t.name}`, done.join(' · '), by);
    return t;
  }
  dropMark(t, id, by) {
    const m = this.mark(t, id);
    if (this.inScene(t, m)) throw httpError(409, `« ${m.label} » fait partie de la scène : dissociez son équipement plutôt que de le retirer`);
    t.marks = t.marks.filter((x) => x !== m); this.save();
    this.log(`Repère retiré : ${t.name}`, m.label, by);
    return t;
  }

  // ---------- Export et import des repères ----------
  exportMarks(t) {
    const v = this.version(t), devices = t.marks.map((m) => ({ id: m.id, label: m.label, ...this.position(t, m, v) })).filter((x) => x.xyz && x.from !== 'old').map(({ id, label, xyz }) => ({ id, label, xyz }));
    return { scan: v.scan, unit: 'm', axis: 'Y-up', devices };
  }
  // Les numéros du fichier sont des repères, jamais des équipements : aucune association n'en vient
  readMarks(t, data) {
    const v = this.version(t);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw httpError(400, 'Fichier de repères invalide');
    if (data.unit !== 'm' || data.axis !== 'Y-up') throw httpError(400, 'Fichier de repères invalide : mètres (unit « m ») et axe vertical Y (axis « Y-up ») attendus');
    if (typeof data.scan !== 'string' || data.scan.trim() !== v.scan) throw httpError(409, `Ces repères viennent du scan « ${String(data.scan ?? '').slice(0, 60)} », le modèle affiché est « ${v.scan} » : leurs positions ne se correspondent pas`);
    if (!Array.isArray(data.devices) || !data.devices.length || data.devices.length > MAX.marks) throw httpError(400, `Fichier de repères invalide : 1 à ${MAX.marks} repères attendus`);
    const seen = new Set();
    return data.devices.map((d, i) => {
      const id = ['string', 'number'].includes(typeof d?.id) ? String(d.id).slice(0, 40) : '';
      if (!id || seen.has(id)) throw httpError(400, `Repère ${i + 1} : numéro absent ou en double`);
      seen.add(id);
      const label = text(d.label, 60, `Repère ${id}, libellé`, { required: false }), xyz = checkPoint(d.xyz, `Repère ${id} : position`);
      if (!within(xyz, v.bounds)) throw httpError(400, `Repère ${id} : position en dehors du modèle`);
      return { id, label, xyz };
    });
  }
  // links : { <numéro du fichier>: <repère de la pièce> | '+' (nouveau repère) } ; sans links, contrôle seul
  importMarks(t, b, by) {
    const v = this.checkVersion(t, b.version), marks = this.readMarks(t, b.data);
    if (b.links === undefined) return { marks };
    if (!b.links || typeof b.links !== 'object' || Array.isArray(b.links)) throw httpError(400, 'Choix des repères invalide');
    const chosen = Object.entries(b.links).filter(([, to]) => to), moved = chosen.map(([, to]) => to).filter((to) => to !== '+');
    if (!chosen.length) throw httpError(400, 'Choisissez au moins un repère à importer');
    if (new Set(moved).size !== moved.length) throw httpError(400, 'Un même repère reçoit deux positions');
    const todo = chosen.map(([from, to]) => { const m = marks.find((x) => x.id === from); if (!m) throw httpError(400, `Repère ${from.slice(0, 40)} absent du fichier`); return { ...m, to: to === '+' ? null : this.mark(t, String(to)) }; });
    if (t.marks.length + todo.filter((x) => !x.to).length > MAX.marks) throw httpError(409, `${MAX.marks} repères au plus par pièce`);
    let n = 1;
    for (const x of todo) {
      if (x.to) { x.to.at[v.v] = x.xyz; x.to.rev += 1; continue; }
      while (t.marks.some((m) => m.id === `r${n}`)) n++;
      t.marks.push({ id: `r${n}`, label: x.label || `Repère ${n}`, role: 'other', deviceId: null, sensors: [], at: { [v.v]: x.xyz }, rev: 1 });
    }
    this.save();
    this.log(`Repères importés : ${t.name}`, plural(todo.length, 'position', 'positions'), by);
    return { marks, placed: todo.length };
  }

  // ---------- Points de vue enregistrés ----------
  addView(t, b, by) {
    const name = text(b.name, 30, 'Nom de la vue'), v = this.checkVersion(t, b.version), view = checkView(b.view || {});
    const same = t.views.find((x) => x.v === v.v && x.name.toLowerCase() === name.toLowerCase());
    if (!same && t.views.filter((x) => x.v === v.v).length >= MAX.views) throw httpError(409, `${MAX.views} vues enregistrées au plus`);
    const next = { id: same?.id || `v-${newId(6)}`, v: v.v, name, ...view };
    if (same) t.views[t.views.indexOf(same)] = next; else t.views.push(next);
    this.save(); this.log(`Vue enregistrée : ${t.name}`, name, by);
    return t;
  }
  dropView(t, id, by) {
    const x = t.views.find((y) => y.id === id);
    if (!x) throw httpError(404, 'Vue inconnue');
    t.views = t.views.filter((y) => y !== x); this.save(); this.log(`Vue supprimée : ${t.name}`, x.name, by);
    return t;
  }

  // ---------- Ce que l'écran reçoit ----------
  // État d'un repère : ok ; free (à associer) ; check (nouveau scan, position à contrôler) ; missing, site, room (équipement retiré ou rangé ailleurs)
  stateOf(t, m, p) {
    if (!p || p.from === 'old') return 'check';
    if (!m.deviceId) return 'free';
    const d = this.device(m.deviceId);
    return !d ? 'missing' : d.site !== t.site ? 'site' : !this.covers(t, d) ? 'room' : 'ok';
  }
  open(t) { return Boolean(t.published) && !t.archived; } // visible d'un compte habilité qui n'est pas gestionnaire
  summary(t, manage) {
    const v = this.version(t, manage ? t.current : t.published), cover = v.scene?.views.find((x) => x.photo)?.photo || t.photos[0]?.id || null;
    return { id: t.id, site: t.site, name: t.name, building: t.building, rooms: t.rooms, cover, scan: v.scan, updatedAt: v.addedAt, marks: t.marks.length,
      ...(manage && { photos: t.photos.length, published: t.published, current: t.current, archived: t.archived, toLink: t.marks.filter((m) => !m.deviceId).length }) };
  }
  // manage : faux pour la supervision et l'opérateur, qui ne reçoivent que la version publiée et ce qui s'affiche
  view(t, manage) {
    const v = this.version(t, manage ? t.current : t.published);
    const marks = t.marks.map((m) => {
      const p = this.position(t, m, v), state = this.stateOf(t, m, p), gone = ['missing', 'site'].includes(state), base = { id: m.id, label: m.label, role: m.role, xyz: p?.xyz || null, view: v.scene?.marks.find((x) => x.id === m.id)?.view || null };
      const sensors = m.sensors.filter((x) => { const d = this.device(x); return d && d.site === t.site; });
      if (!manage) return state === 'check' ? null : { ...base, state: gone || state === 'room' ? 'gone' : state, deviceId: state === 'ok' ? m.deviceId : null, sensors: state === 'ok' || state === 'free' ? sensors : [] };
      return { ...base, state, deviceId: m.deviceId, ...(gone && { name: m.name || '' }), sensors, rev: m.rev, moved: p?.from === 'hand' && Boolean(v.scene?.marks.some((x) => x.id === m.id)), own: !this.inScene(t, m) };
    }).filter(Boolean);
    const { marks: _marks, ...scene } = v.scene || {};
    return { ...this.summary(t, manage), model: { v: v.v, scan: v.scan, ...this.drawing(v, v.floor && { ...v.floor, fixed: v.floorFixed, overlap: v.floor.overlap && !v.floorFixed }), furnished: Boolean(v.furnished) },
      scene: v.scene ? scene : null, views: t.views.filter((x) => x.v === v.v).map(({ v: _v, ...x }) => x), photos: t.photos.map(({ id, title, width, height }) => ({ id, title, width, height })), marks, manage,
      ...(manage && { versions: t.versions.map((x) => ({ v: x.v, scan: x.scan, addedAt: x.addedAt, bytes: x.bytes + (x.furnished?.bytes || 0), triangles: x.triangles, furnished: Boolean(x.furnished) })), undo: Boolean(t.lastImport && t.lastImport.v !== t.published) }) };
  }
}

exports.Twins = Twins;
exports.MAX = MAX;
exports.LIMITS = LIMITS;
exports.FORBIDDEN = FORBIDDEN;

exports.fonctions = (app) => {
  // Qui peut voir les plans et photos d'un site ? null si permis, sinon la raison : 'grant' (pas d'habilitation), 'site' (site fermé au
  // compte), 'internet' (contenu coupé depuis Internet). Aucun rôle n'y donne droit d'office, ni l'accès support.
  app.interiorAccess = function interiorAccess(sess, ip, site) {
    if (!sess || sess.support || !Array.isArray(sess.interieurs) || !sess.interieurs.includes(site)) return 'grant';
    const scope = app.localScope(sess);
    if (app.remoteOnly(sess) || (scope && !scope.has(site))) return 'site';
    return app.internetLimited(sess, ip, 'interieurs', site) ? 'internet' : null;
  };
};

exports.demarrer = (app) => {
  app.twins = new Twins({ file: path.join(app.DATA_DIR, 'jumeaux.json'), dir: path.join(app.DATA_DIR, 'jumeaux'), sites: app.localSites, logEvent: app.logEvent,
    device: (id) => {
      const d = app.devices.get(id), c = d ? d.cfg : (app.config.sensors || []).find((x) => x.id === id);
      return c ? { kind: d ? 'device' : 'sensor', name: c.name, site: app.siteOfId(id), building: c.building || '', room: c.room || '' } : null;
    } });
};
