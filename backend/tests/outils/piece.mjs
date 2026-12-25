// Petite pièce de synthèse pour les essais du jumeau numérique : aucun logement réel, aucune photo réelle.
// Sol en L (6 sommets, 10 m²) découpé en éventail depuis un angle d'où les triangles sortent du contour, murs, porte, canapé.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { writeGlb } = require('../../modules/jumeau/service/glb');

// Damier de 16 pixels, fabriqué pour l'essai
export const DAMIER = Buffer.from('/9j/4AAQSkZJRgABAQAASABIAAD/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwAJCQkJCQkQCQkQFhAQEBYeFhYWFh4mHh4eHh4mLiYmJiYmJi4uLi4uLi4uNzc3Nzc3QEBAQEBISEhISEhISEhI/9sAQwELDAwSERIfEREfSzMqM0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tL/90ABAAB/9oADAMBAAIRAxEAPwCb/kB/9NvO/wCA42/n60f8gP8A6bed/wABxt/P1o/5Af8A0287/gONv5+tH/ID/wCm3nf8Bxt/P1rzztP/2Q==', 'base64');
// Bloc Exif avec une orientation, un nom d'appareil et une position GPS fictive : ce que le nettoyage doit retirer
export function avecExif(jpeg, orientation = 1) {
  const tiff = Buffer.alloc(120);
  tiff.write('MM', 0, 'latin1'); tiff.writeUInt16BE(42, 2); tiff.writeUInt32BE(8, 4); tiff.writeUInt16BE(3, 8);
  const champ = (at, tag, type, n, v) => { tiff.writeUInt16BE(tag, at); tiff.writeUInt16BE(type, at + 2); tiff.writeUInt32BE(n, at + 4); if (type === 3) tiff.writeUInt16BE(v, at + 8); else tiff.writeUInt32BE(v, at + 8); };
  champ(10, 0x0110, 2, 16, 60); champ(22, 0x0112, 3, 1, orientation); champ(34, 0x8825, 4, 1, 80);
  tiff.write('TelephoneEssai\0', 60, 'latin1'); tiff.writeUInt16BE(1, 80); champ(82, 0x0001, 2, 2, 0x4e000000); tiff.write('GPSFICTIF', 100, 'latin1');
  const corps = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]), tete = Buffer.alloc(4);
  tete.writeUInt16BE(0xffe1, 0); tete.writeUInt16BE(corps.length + 2, 2);
  const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0, 17]), Buffer.from('COMMENTAIREGPS1', 'latin1')]);
  return Buffer.concat([jpeg.subarray(0, 2), tete, corps, com, jpeg.subarray(2), Buffer.from('SECONDEIMAGECACHEE', 'latin1')]);
}

const SOL = [[2, 0], [2, 3], [4, 3], [4, 4], [0, 4], [0, 0]]; // L : 2 × 4 + 2 × 1 = 10 m²
export const SURFACE = 10;
// L'éventail part du sommet 2 (4, 3) : ses triangles passent par le coin manquant
const EVENTAIL = [2, 3, 4, 2, 4, 5, 2, 5, 0, 2, 0, 1];

// options : solBon (sol déjà bien découpé), decale (position du modèle), echelle, modifier(json) avant l'écriture
export function piece({ solBon = false, decale = 0, echelle = 1, image = avecExif(DAMIER), modifier } = {}) {
  const morceaux = [], json = { asset: { version: '2.0', generator: 'essai', extras: { auteur: 'EXTRASECRET' } }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], images: [], textures: [], samplers: [{ magFilter: 9728 }], buffers: [] };
  let at = 0;
  const bloc = (b, target) => { const pad = (4 - (at % 4)) % 4; morceaux.push(Buffer.alloc(pad), b); at += pad; json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length, ...(target && { target }) }); at += b.length; return json.bufferViews.length - 1; };
  const reels = (v, type, n) => { json.accessors.push({ bufferView: bloc(Buffer.from(new Float32Array(v).buffer), 34962), componentType: 5126, count: v.length / n, type, ...(type === 'VEC3' && { min: [0, 1, 2].map((k) => Math.min(...v.filter((_, i) => i % 3 === k))), max: [0, 1, 2].map((k) => Math.max(...v.filter((_, i) => i % 3 === k))) }) }); return json.accessors.length - 1; };
  const entiers = (v) => { json.accessors.push({ bufferView: bloc(Buffer.from(new Uint16Array(v).buffer), 34963), componentType: 5123, count: v.length, type: 'SCALAR' }); return json.accessors.length - 1; };
  const matiere = (nom, couleur, texture) => { json.materials.push({ name: nom, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [...couleur, 1], metallicFactor: 0, roughnessFactor: 0.9, ...(texture !== undefined && { baseColorTexture: { index: texture } }) } }); return json.materials.length - 1; };
  const ajouter = (nom, attributes, indices, material) => { json.meshes.push({ name: nom, primitives: [{ attributes, indices, material, mode: 4 }] }); json.nodes.push({ name: nom, mesh: json.meshes.length - 1, extras: { note: 'EXTRASECRET' } }); json.scenes[0].nodes.push(json.nodes.length - 1); };
  json.images.push({ name: 'IMG_ESSAI', mimeType: 'image/jpeg', bufferView: bloc(image) }); json.textures.push({ source: 0, sampler: 0 });
  const p = (x) => (x + decale) * echelle;
  const planche = matiere('sol', [1, 1, 1], 0), platre = matiere('mur', [0.93, 0.91, 0.87]), bois = matiere('porte', [0.55, 0.38, 0.24]), tissu = matiere('canape', [0.35, 0.45, 0.55]);
  ajouter('floor', { POSITION: reels(SOL.flatMap(([x, z]) => [p(x), 0, z * echelle]), 'VEC3', 3), NORMAL: reels(SOL.flatMap(() => [0, 1, 0]), 'VEC3', 3), TEXCOORD_0: reels(SOL.flatMap(([x, z]) => [x / 2, z / 2]), 'VEC2', 2) },
    entiers(solBon ? [5, 4, 1, 5, 1, 0, 4, 3, 2, 4, 2, 1] : EVENTAIL), planche);
  const boite = (nom, [x0, y0, z0], [x1, y1, z1], m) => {
    const v = [], n = [], idx = [];
    for (const [axe, sens] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const u = (axe + 1) % 3, w = (axe + 2) % 3, lo = [x0, y0, z0], hi = [x1, y1, z1], b = v.length / 3;
      for (const [a, c] of sens > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]]) { const q = []; q[axe] = sens > 0 ? hi[axe] : lo[axe]; q[u] = a ? hi[u] : lo[u]; q[w] = c ? hi[w] : lo[w]; v.push(p(q[0]), q[1] * echelle, q[2] * echelle); const nn = [0, 0, 0]; nn[axe] = sens; n.push(...nn); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    ajouter(nom, { POSITION: reels(v, 'VEC3', 3), NORMAL: reels(n, 'VEC3', 3) }, entiers(idx), m);
  };
  boite('wall', [-0.1, 0, 0], [0, 2.5, 4], platre); boite('wall_0', [0, 0, 4], [4, 2.5, 4.1], platre); boite('wall_1', [0, 0, -0.1], [2, 2.5, 0], platre); boite('wall_2', [4, 0, 3], [4.1, 2.5, 4], platre);
  boite('wall_3', [2, 0, 0], [2.1, 2.5, 3], platre); boite('door', [0.6, 0, -0.12], [1.4, 2.05, 0.02], bois); boite('sofa', [0.05, 0, 1], [0.9, 0.8, 2.8], tissu); boite('table', [1.2, 0, 1.5], [1.7, 0.45, 2.3], bois); boite('television', [1.95, 0.9, 1.4], [2, 1.5, 2.4], tissu);
  const fin = Buffer.concat(morceaux);
  json.buffers.push({ byteLength: fin.length });
  modifier?.(json);
  return writeGlb(json, fin);
}
// Copie enregistrée des repères d'une maquette : numéros de démonstration, jamais des identifiants
export const reperes = (scan, devices) => ({ scan, unit: 'm', axis: 'Y-up', devices });

// ---------- Paquet complet de synthèse : scan, rendu aménagé, scène, deux photos. Trois repères : un réfrigérateur, une lampe, un téléviseur. ----------
const NOMS = { floor: 'sol', wall: 'mur-1', wall_0: 'mur-2', wall_1: 'mur-3', wall_2: 'mur-4', wall_3: 'mur-5', door: 'porte', sofa: 'canape', table: 'table', television: 'globe' };
export const CADRE = { origin: [2, 0, 2], yaw: 0.785398163 };
export const scene = (options = {}) => ({
  format: 'yaxaanaal-scene', version: 1, unit: 'm', axis: 'Y-up', frame: CADRE, floor: 'sol',
  light: { ambient: 0.8, axes: [{ axis: 'x', at: 2, reach: 4, gain: 0.2 }], sources: [{ at: [0, 0], gain: 0.2, fall: 0.3, tint: [1, 0.85, 0.7], mark: 'lampe', floor: true }], bands: [] },
  groups: [{ id: 'sol', structure: true }, ...['mur-1', 'mur-2', 'mur-3', 'mur-4', 'mur-5'].map((id) => ({ id, structure: true, wall: true, cut: { facing: [[[0.1, 0.1, 0]]], views: ['coin'] } })), { id: 'porte', structure: true }, { id: 'canape' }, { id: 'table' }, { id: 'lampe' }],
  states: [{ node: 'globe', group: 'lampe', mark: 'lampe', on: '#fff1af', off: '#827e78' }], scanWalls: { 'mur-1': [1], 'mur-2': [2] },
  contacts: [{ at: [0, 0], half: [0.4, 0.9], gain: 0.4, fall: 90, group: 'canape' }],
  views: [{ id: 'ensemble', label: 'Ensemble', yaw: 0.6, pitch: 0.9, target: [0, 0.5, 0], width: 7, height: 6, photo: 'p0' }, { id: 'coin', label: 'Coin repas', yaw: -1.2, pitch: 0.5, target: [0, 1, 0], width: 4, height: 3 }, { id: 'plan', label: 'Plan', yaw: 0, pitch: 1.5708, target: [0, 0, 0], width: 7, height: 6, flat: true }],
  marks: [{ id: 'frigo', label: 'Réfrigérateur', role: 'fridge', at: [0.5, 1, 0.2], view: 'coin' }, { id: 'lampe', label: 'Lampe', role: 'lamp', at: [0, 2, 0], view: 'ensemble' }, { id: 'tv', label: 'Téléviseur', role: 'tv', at: [-0.4, 1, 0.3] }],
  ...options });
export const amenage = (options = {}) => piece({ solBon: true, ...options, modifier: (j) => { for (const x of [...j.nodes, ...j.meshes]) x.name = NOMS[x.name] ?? x.name; options.modifier?.(j); } });
export const paquet = ({ nom = 'Pièce d’essai', scan = piece(), ref = '260101-0900', rendu = amenage(), sc = scene(), photos = 2, change = (p) => p } = {}) => Buffer.from(JSON.stringify(change({
  format: 'yaxaanaal-jumeau', version: 1, twin: { name: nom }, scan: { ref, glb: scan.toString('base64') }, ...(rendu && { furnished: rendu.toString('base64'), scene: sc }),
  photos: Array.from({ length: photos }, (_, i) => ({ id: `p${i}`, title: `Vue ${i + 1}`, image: avecExif(DAMIER, i + 1).toString('base64'), thumb: avecExif(DAMIER, i + 1).toString('base64') })) })));
