'use strict';
// Scène d'un jumeau numérique (format « yaxaanaal-scene » 1) et paquet importable (« yaxaanaal-jumeau » 1), relus champ par champ :
// ce qui n'est pas prévu ici ne passe pas. Une scène ne contient que des nombres, des libellés et des noms d'éléments du modèle
// aménagé ; elle n'exécute rien et ne désigne ni équipement, ni adresse. Format décrit dans docs/refonte/CONTRATS.md.

const FORMAT = 'yaxaanaal-scene', PACKAGE = 'yaxaanaal-jumeau';
const MAX = { groups: 200, views: 16, marks: 24, states: 32, contacts: 40, sources: 8, axes: 2, bands: 6, conditions: 8, package: 64e6, photos: 24 };
const ROLES = { lamp: 'Lampe', fridge: 'Réfrigérateur', water: 'Fontaine à eau', tv: 'Téléviseur', other: 'Équipement' };
const invalid = (message) => Object.assign(new Error(message), { status: 400 });

const obj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, label) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw invalid(`Scène invalide : ${label}`); return Math.round(v * 1e6) / 1e6; };
const nums = (v, n, min, max, label) => { if (!Array.isArray(v) || v.length !== n) throw invalid(`Scène invalide : ${label}`); return v.map((x) => num(x, min, max, label)); };
const ident = (v, label) => { if (typeof v !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(v)) throw invalid(`Scène invalide : ${label}`); return v; };
const words = (v, max, label) => { const t = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]+/g, ' ').trim().replace(/\s+/g, ' ') : ''; if (!t || t.length > max) throw invalid(`Scène invalide : ${label}`); return t; };
const color = (v, label) => { if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw invalid(`Scène invalide : ${label}`); return v.toLowerCase(); };
const array = (v, max, label) => { if (v === undefined) return []; if (!Array.isArray(v) || v.length > max) throw invalid(`Scène invalide : ${label}`); return v; };
const table = (v, max, label) => array(v, max, label).map((x) => { if (!obj(x)) throw invalid(`Scène invalide : ${label}`); return x; });
const unique = (list, label) => { if (new Set(list.map((x) => x.id)).size !== list.length) throw invalid(`Scène invalide : ${label} en double`); return list; };

// nodes : noms des éléments du modèle aménagé ; scanNodes : nombre d'éléments du scan ; photos : références permises (« p0 »…)
function checkScene(s, { nodes, scanNodes, photos = [] }) {
  if (!obj(s) || s.format !== FORMAT) throw invalid('Scène attendue (format « yaxaanaal-scene »)');
  if (s.version !== 1) throw invalid('Version de scène non prise en charge : la version 1 est attendue');
  if (s.unit !== 'm' || s.axis !== 'Y-up') throw invalid('Scène invalide : mètres (unit « m ») et axe vertical Y (axis « Y-up ») attendus');
  if (!obj(s.frame)) throw invalid('Scène invalide : repère absent');
  const frame = { origin: nums(s.frame.origin, 3, -1e4, 1e4, 'origine du repère'), yaw: num(s.frame.yaw, -7, 7, 'orientation du repère') };

  const groups = unique(table(s.groups, MAX.groups, 'groupes').map((g) => ({ id: ident(g.id, 'nom de groupe'), ...(g.structure === true && { structure: true }), ...(g.wall === true && { wall: true }), ...(g.flat === false && { flat: false }),
    ...(g.with !== undefined && { with: ident(g.with, 'groupe lié') }), ...(g.instead !== undefined && { instead: ident(g.instead, 'groupe lié') }), ...(g.cut !== undefined && { cut: checkCut(g.cut) }) })), 'groupe');
  const known = new Set(groups.map((g) => g.id)), group = (v, label) => { const id = ident(v, label); if (!known.has(id)) throw invalid(`Scène invalide : groupe « ${id} » inconnu`); return id; };
  for (const g of groups) for (const k of ['with', 'instead']) if (g[k]) group(g[k], 'groupe lié');
  const floor = group(s.floor, 'sol');

  const views = unique(table(s.views, MAX.views, 'points de vue').map((v) => ({ id: ident(v.id, 'point de vue'), label: words(v.label, 30, 'nom d’un point de vue'), ...checkView(v),
    ...(v.photo !== undefined && { photo: photoOf(v.photo, photos) }) })), 'point de vue');
  if (!views.length) throw invalid('Scène invalide : au moins un point de vue attendu');
  const seen = new Set(views.map((v) => v.id));
  for (const g of groups) for (const v of g.cut?.views || []) if (!seen.has(v)) throw invalid(`Scène invalide : point de vue « ${v} » inconnu`);

  const marks = unique(table(s.marks, MAX.marks, 'repères').map((m) => {
    if (!Object.hasOwn(ROLES, m.role)) throw invalid('Scène invalide : nature d’un repère');
    if (m.view !== undefined && !seen.has(m.view)) throw invalid('Scène invalide : point de vue d’un repère');
    return { id: ident(m.id, 'repère'), label: words(m.label, 60, 'libellé d’un repère'), role: m.role, at: nums(m.at, 3, -1e3, 1e3, 'position d’un repère'), ...(m.view !== undefined && { view: m.view }) };
  }), 'repère');
  const mark = (v) => { const id = ident(v, 'repère'); if (!marks.some((m) => m.id === id)) throw invalid(`Scène invalide : repère « ${id} » inconnu`); return id; };

  const states = table(s.states, MAX.states, 'éléments allumés').map((x) => { if (typeof x.node !== 'string' || !nodes.has(x.node)) throw invalid('Scène invalide : élément absent du modèle aménagé'); return { node: x.node, group: group(x.group, 'groupe'), mark: mark(x.mark), on: color(x.on, 'teinte'), off: color(x.off, 'teinte') }; });
  const lit = new Set(states.map((x) => x.node));
  for (const n of nodes) if (!known.has(n) && !lit.has(n)) throw invalid(`Scène invalide : l’élément « ${n.slice(0, 40)} » du modèle aménagé n’est dans aucun groupe`);

  const scanWalls = {};
  if (s.scanWalls !== undefined) {
    if (!obj(s.scanWalls)) throw invalid('Scène invalide : murs du scan');
    for (const [g, list] of Object.entries(s.scanWalls)) scanWalls[group(g, 'mur')] = array(list, 200, 'murs du scan').map((n) => { if (!Number.isInteger(n) || n < 0 || n >= scanNodes) throw invalid('Scène invalide : élément du scan inconnu'); return n; });
  }
  return { format: FORMAT, version: 1, unit: 'm', axis: 'Y-up', frame, floor, light: checkLight(s.light, mark), groups, states, scanWalls, views, marks,
    contacts: table(s.contacts, MAX.contacts, 'ombres au sol').map((c) => ({ at: nums(c.at, 2, -1e3, 1e3, 'ombre au sol'), half: nums(c.half, 2, 0, 100, 'ombre au sol'), gain: num(c.gain, 0, 1, 'ombre au sol'), fall: num(c.fall, 0, 1e4, 'ombre au sol'), ...(c.group !== undefined && { group: group(c.group, 'groupe') }) })) };
}
function checkCut(c) {
  if (!obj(c)) throw invalid('Scène invalide : coupe');
  return { ...(c.views !== undefined && { views: array(c.views, MAX.views, 'coupe').map((v) => ident(v, 'coupe')) }),
    ...(c.facing !== undefined && { facing: array(c.facing, MAX.conditions, 'coupe').map((and) => array(and, MAX.conditions, 'coupe').map((x) => nums(x, 3, -2, 2, 'coupe'))) }) };
}
// Vue orthographique : orientation, inclinaison, point visé, largeur et hauteur montrées en mètres
function checkView(v) {
  return { yaw: num(v.yaw, -100, 100, 'orientation d’un point de vue'), pitch: num(v.pitch, 0, 1.5711, 'inclinaison d’un point de vue'), target: nums(v.target, 3, -1e3, 1e3, 'point visé'),
    width: num(v.width, 0.2, 1e3, 'cadrage'), height: num(v.height, 0.2, 1e3, 'cadrage'), ...(v.flat === true && { flat: true }) };
}
const photoOf = (v, photos) => { if (!photos.includes(v)) throw invalid('Scène invalide : photo d’un point de vue absente'); return v; };
function checkLight(l, mark) {
  if (!obj(l)) throw invalid('Scène invalide : éclairage absent');
  const label = 'éclairage';
  return { ambient: num(l.ambient, 0, 4, label), rise: num(l.rise ?? 0, -2, 2, label), spec: num(l.spec ?? 0, 0, 4, label),
    axes: table(l.axes, MAX.axes, label).map((a) => { if (!['x', 'z'].includes(a.axis)) throw invalid('Scène invalide : éclairage'); return { axis: a.axis, at: num(a.at, -1e3, 1e3, label), reach: num(a.reach, 0.01, 1e3, label), gain: num(a.gain, -4, 4, label) }; }),
    sources: table(l.sources, MAX.sources, label).map((x) => ({ at: nums(x.at, 2, -1e3, 1e3, label), ...(x.base !== undefined && { base: num(x.base, 0, 4, label) }), gain: num(x.gain, 0, 10, label), fall: num(x.fall, 0, 1e3, label),
      ...(x.tint !== undefined && { tint: nums(x.tint, 3, 0, 4, label) }), ...(x.mark !== undefined && { mark: mark(x.mark) }), ...(x.floor === true && { floor: true }) })),
    bands: table(l.bands, MAX.bands, label).map((b) => ({ y: nums(b.y, 2, -100, 100, label), gain: nums(b.gain, 2, 0, 4, label), ...(b.zone !== undefined && { zone: nums(b.zone, 4, -1e3, 1e3, label) }) })) };
}

// ---------- Repère du scan (fichiers et base) et repère local de la scène ----------
const mm = (v) => Math.round(v * 1000) / 1000;
function toLocal(frame, [x, y, z]) {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw), a = x - frame.origin[0], b = z - frame.origin[2];
  return [a * c + b * s, y - frame.origin[1], b * c - a * s].map((v) => Math.round(v * 1e6) / 1e6);
}
function toScan(frame, [x, y, z]) {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return [x * c - z * s + frame.origin[0], y + frame.origin[1], x * s + z * c + frame.origin[2]].map(mm);
}

// ---------- Paquet ----------
const base64 = (v, label) => { if (typeof v !== 'string' || !v || v.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(v)) throw invalid(`Paquet invalide : ${label} absent ou illisible`); return Buffer.from(v, 'base64'); };
// → { name, scan: { ref, glb }, furnished|null, scene|null, photos: [{ ref, title, image, thumb }] } ; la scène est contrôlée après le modèle
function openPackage(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw invalid('Paquet vide');
  if (buf.length > MAX.package) throw Object.assign(invalid(`Paquet trop volumineux : ${MAX.package / 1e6} Mo au plus`), { status: 413 });
  let p; try { p = JSON.parse(buf.toString('utf8')); } catch { throw invalid('Paquet illisible : fichier « .yaxjumeau.json » attendu'); }
  if (!obj(p) || p.format !== PACKAGE) throw invalid('Ce fichier n’est pas un paquet de jumeau numérique');
  if (p.version !== 1) throw invalid('Version de paquet non prise en charge : la version 1 est attendue');
  if (!obj(p.scan)) throw invalid('Paquet invalide : scan absent');
  if ((p.furnished === undefined || p.furnished === null) !== (p.scene === undefined || p.scene === null)) throw invalid('Paquet invalide : le modèle aménagé et sa scène vont ensemble');
  const list = p.photos ?? [];
  if (!Array.isArray(list) || list.length > MAX.photos || !list.every(obj)) throw invalid(`Paquet invalide : ${MAX.photos} photos au plus`);
  const photos = list.map((x, i) => { if (typeof x.id !== 'string' || !/^p\d{1,2}$/.test(x.id)) throw invalid('Paquet invalide : référence d’une photo'); return { ref: x.id, title: typeof x.title === 'string' ? x.title : '', image: base64(x.image, `image de la photo ${i + 1}`), thumb: base64(x.thumb, `miniature de la photo ${i + 1}`) }; });
  if (new Set(photos.map((x) => x.ref)).size !== photos.length) throw invalid('Paquet invalide : photo en double');
  return { name: typeof p.twin?.name === 'string' ? p.twin.name : '', scan: { ref: p.scan.ref, glb: base64(p.scan.glb, 'scan') }, furnished: p.furnished ? base64(p.furnished, 'modèle aménagé') : null, scene: p.scene ?? null, photos };
}
const writePackage = ({ name, scan, furnished, scene, photos }) => Buffer.from(JSON.stringify({ format: PACKAGE, version: 1, twin: { name }, scan: { ref: scan.ref, glb: scan.glb.toString('base64') },
  ...(furnished && { furnished: furnished.toString('base64'), scene }), photos: photos.map((p) => ({ id: p.ref, title: p.title, image: p.image.toString('base64'), thumb: p.thumb.toString('base64') })) }));

module.exports = { FORMAT, PACKAGE, MAX, ROLES, checkScene, checkView, toLocal, toScan, openPackage, writePackage };
