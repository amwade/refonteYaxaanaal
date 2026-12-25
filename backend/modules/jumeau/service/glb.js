'use strict';
// Modèle 3D d'une pièce : lecture et contrôle d'un GLB (glTF 2.0 binaire) autonome, sans dépendance, puis copies dérivées.
// Le fichier reçu n'est jamais modifié ni servi à l'écran : la page lit une copie reconstruite champ par champ, sans
// métadonnées, sans extension inconnue et sans octets inutilisés.
const { cleanImage } = require('./images');
const { signedArea, triangleArea, convexHull, simplify, boundaryLoop, isSimple, earClip } = require('./geometrie');

const LIMITS = { bytes: 40e6, json: 8e6, nodes: 4000, meshes: 4000, accessors: 40000, views: 40000, materials: 1000, images: 128, side: 8192, pixels: 80e6,
  vertices: 2e6, triangles: 1.5e6, minSize: 0.5, maxSize: 200, far: 10000, parts: 300, hull: 16, contour: 600 };
const invalid = (message) => Object.assign(new Error(message), { status: 400 });
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isInteger(v) && v >= min && v <= max;
const obj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const finite = (list, n) => Array.isArray(list) && list.length === n && list.every(Number.isFinite);
const list = (v) => (v === undefined ? [] : v);
const mm = (v) => Math.round(v * 1000) / 1000;

const COMPONENT = { 5120: [1, 'readInt8', 127], 5121: [1, 'readUInt8', 255], 5122: [2, 'readInt16LE', 32767], 5123: [2, 'readUInt16LE', 65535], 5125: [4, 'readUInt32LE', 4294967295], 5126: [4, 'readFloatLE', 1] };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TRIANGLES = 4;
// Extensions que le lecteur de la page sait rendre sans programme ni fichier en plus
const extensionOk = (name) => /^KHR_materials_[a-z_]+$/.test(name) || name === 'KHR_texture_transform' || name === 'KHR_mesh_quantization';
const attributeOk = (name) => /^(POSITION|NORMAL|TANGENT|TEXCOORD_[0-7]|COLOR_[0-3])$/.test(name);

// ---------- Ouverture ----------
function openGlb(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 20 || buf.toString('latin1', 0, 4) !== 'glTF') throw invalid('Fichier GLB attendu (glTF 2.0 binaire)');
  if (buf.length > LIMITS.bytes) throw Object.assign(invalid(`Modèle trop volumineux : ${LIMITS.bytes / 1e6} Mo au plus`), { status: 413 });
  if (buf.readUInt32LE(4) !== 2) throw invalid('Version de glTF non prise en charge : la version 2.0 est attendue');
  if (buf.readUInt32LE(8) !== buf.length) throw invalid('Fichier GLB tronqué ou suivi de données étrangères');
  let at = 12, json = null, bin = null;
  while (at + 8 <= buf.length) {
    const size = buf.readUInt32LE(at), type = buf.readUInt32LE(at + 4), end = at + 8 + size;
    if (size % 4 || end > buf.length) throw invalid('Fichier GLB abîmé (bloc hors limites)');
    const body = buf.subarray(at + 8, end);
    if (type === 0x4e4f534a) {
      if (json || at !== 12) throw invalid('Fichier GLB abîmé (description en double)');
      if (size > LIMITS.json) throw invalid('Description du modèle trop volumineuse');
      try { json = JSON.parse(body.toString('utf8')); } catch { throw invalid('Description du modèle illisible'); }
    } else if (type === 0x004e4942 && !bin) bin = body;
    at = end;
  }
  if (at !== buf.length || !obj(json) || !obj(json.asset) || !/^2(\.\d+)?$/.test(String(json.asset.version))) throw invalid('Description glTF 2.0 absente ou invalide');
  if (!bin) throw invalid('Modèle sans géométrie intégrée : exportez un GLB autonome');
  return { json, bin };
}

// Toute adresse dans la description est refusée, où qu'elle soit (géométrie, images, extensions) : rien ne se charge d'ailleurs
function refuseUris(json) {
  const stack = [[json, 0]];
  while (stack.length) {
    const [v, depth] = stack.pop();
    if (depth > 40) throw invalid('Description du modèle trop imbriquée');
    if (!v || typeof v !== 'object') continue;
    for (const [k, x] of Object.entries(v)) {
      if (k === 'uri') throw invalid('Références externes refusées : le GLB doit contenir sa géométrie et ses images');
      if (k !== 'extras' && x && typeof x === 'object') stack.push([x, depth + 1]);
    }
  }
}

// ---------- Contrôle ----------
function checkTables(g) {
  const { json, bin } = g;
  for (const [key, max, label] of [['nodes', LIMITS.nodes, 'éléments'], ['meshes', LIMITS.meshes, 'formes'], ['accessors', LIMITS.accessors, 'tableaux'], ['bufferViews', LIMITS.views, 'blocs'],
    ['materials', LIMITS.materials, 'matières'], ['images', LIMITS.images, 'images'], ['textures', LIMITS.materials, 'textures'], ['samplers', LIMITS.materials, 'réglages de texture'], ['scenes', 50, 'scènes'], ['buffers', 1, 'fichiers de géométrie']]) {
    const t = json[key];
    if (t === undefined) continue;
    if (!Array.isArray(t) || !t.every(obj)) throw invalid(`Description du modèle invalide (${key})`);
    if (t.length > max) throw invalid(`Modèle trop complexe : ${max} ${label} au plus`);
  }
  const required = list(json.extensionsRequired);
  if (!Array.isArray(required)) throw invalid('Description du modèle invalide (extensionsRequired)');
  const unknown = required.find((x) => !extensionOk(String(x)));
  if (unknown) throw invalid('Modèle compressé ou d’un format étendu non pris en charge : exportez un GLB sans compression');
  if (list(json.buffers).length !== 1 || !int(json.buffers[0].byteLength, 1, bin.length)) throw invalid('Géométrie intégrée absente ou incomplète');
  for (const v of list(json.bufferViews)) {
    if (v.buffer !== 0 || !int(v.byteOffset ?? 0) || !int(v.byteLength, 1) || (v.byteOffset ?? 0) + v.byteLength > json.buffers[0].byteLength || (v.byteStride !== undefined && (!int(v.byteStride, 4, 252) || v.byteStride % 4))) throw invalid('Géométrie intégrée hors limites');
  }
  for (const a of list(json.accessors)) {
    if (a.sparse !== undefined) throw invalid('Géométrie creuse (sparse) non prise en charge');
    const c = COMPONENT[a.componentType], n = WIDTH[a.type];
    if (n === undefined && ['MAT2', 'MAT3', 'MAT4'].includes(a.type)) continue; // squelettes et animations : jamais recopiés
    const v = list(json.bufferViews)[a.bufferView];
    if (!c || !n || !v || !int(a.count, 1, LIMITS.triangles * 3) || !int(a.byteOffset ?? 0)) throw invalid('Géométrie invalide');
    const size = c[0] * n, stride = v.byteStride || size;
    if (stride < size || ((v.byteOffset ?? 0) + (a.byteOffset ?? 0)) % c[0] || (a.byteOffset ?? 0) + stride * (a.count - 1) + size > v.byteLength) throw invalid('Géométrie intégrée hors limites');
  }
}
// Valeurs d'un tableau, à plat ; un nombre infini ou absent est refusé
function values(g, index) {
  const a = g.json.accessors[index], v = g.json.bufferViews[a.bufferView], [size, read, max] = COMPONENT[a.componentType], n = WIDTH[a.type];
  const stride = v.byteStride || size * n, from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new Float64Array(a.count * n), scale = a.normalized && a.componentType !== 5126 ? 1 / max : 1;
  for (let i = 0; i < a.count; i++) {
    for (let k = 0; k < n; k++) {
      const x = g.bin[read](from + i * stride + k * size) * scale;
      if (!Number.isFinite(x)) throw invalid('Géométrie invalide : valeur infinie ou absente');
      out[i * n + k] = scale !== 1 && x < -1 ? -1 : x;
    }
  }
  return out;
}

// Matrices en colonnes, comme glTF
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function localMatrix(n) {
  if (n.matrix !== undefined) { if (!finite(n.matrix, 16)) throw invalid('Position d’un élément invalide'); return n.matrix; }
  const t = n.translation ?? [0, 0, 0], q = n.rotation ?? [0, 0, 0, 1], s = n.scale ?? [1, 1, 1];
  if (!finite(t, 3) || !finite(q, 4) || !finite(s, 3)) throw invalid('Position d’un élément invalide');
  const [x, y, z, w] = q;
  return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
}
const apply = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

// Éléments de la scène affichée avec leur position dans le repère racine ; boucle ou élément à deux parents : refusé
function visit(g) {
  const { json } = g, nodes = list(json.nodes), scenes = list(json.scenes), si = json.scene ?? 0;
  if (!scenes[si] || !Array.isArray(scenes[si].nodes)) throw invalid('Modèle sans scène à afficher');
  const seen = new Set(), out = [], stack = scenes[si].nodes.map((i) => [i, IDENTITY, '', 0]).reverse();
  while (stack.length) {
    const [i, parent, inherited, depth] = stack.pop(), n = nodes[i];
    if (!n || seen.has(i) || depth > 200) throw invalid('Arborescence du modèle invalide');
    seen.add(i);
    const matrix = multiply(parent, localMatrix(n)), name = typeof n.name === 'string' && n.name ? n.name : inherited;
    if (n.skin !== undefined) throw invalid('Modèle animé par un squelette : non pris en charge');
    if (n.mesh !== undefined) out.push({ node: i, mesh: n.mesh, matrix, name: name || list(json.meshes)[n.mesh]?.name || '' });
    const children = list(n.children);
    if (!Array.isArray(children)) throw invalid('Arborescence du modèle invalide');
    for (const c of [...children].reverse()) stack.push([c, matrix, name, depth + 1]);
  }
  g.reached = seen;
  return out;
}

// Nature d'un élément d'après son nom (scans de pièces : wall_3, door, sofa…). Sans nom connu, d'après sa forme (kindByShape).
const NAMES = [['wall', /^(wall|mur)/], ['floor', /^(floor|ground|sol(?![a-z]))/], ['ceiling', /^(ceiling|plafond)/], ['door', /^(door|porte)/], ['window', /^(window|fen[eê]tre)/], ['opening', /^(opening|ouverture|passage)/],
  ['sofa', /^(sofa|couch|canap)/], ['table', /^(table|desk|bureau)/], ['chair', /^(chair|chaise|stool|fauteuil)/], ['bed', /^(bed|lit(?![a-z]))/], ['storage', /^(storage|cabinet|shelf|armoire|meuble)/],
  ['television', /^(television|tv|screen)/], ['stairs', /^(stair|escalier)/], ['fixture', /^(sink|toilet|bath|oven|stove|refrigerator|washer|dishwasher|fireplace)/]];
const kindByName = (name) => { const n = String(name).trim().toLowerCase(); return NAMES.find(([, re]) => re.test(n))?.[0] || null; };

// → { nodes, triangles, vertices, images, bounds: { min, max }, parts, named }. parts : emprise au sol de chaque élément, pour le plan en 2D.
function checkGlb(g) {
  refuseUris(g.json);
  checkTables(g);
  const { json } = g, meshes = list(json.meshes), placed = visit(g), cache = new Map();
  g.images = checkImages(g);
  const position = (i) => { if (!cache.has(i)) cache.set(i, values(g, i)); return cache.get(i); };
  const ref = (i, type) => { const a = list(json.accessors)[i]; if (!int(i) || !a || !(type || Object.keys(WIDTH)).includes(a.type)) throw invalid('Géométrie invalide'); return a; };
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], parts = [], checked = new Set();
  let triangles = 0, vertices = 0;
  for (const m of new Set(placed.map((p) => p.mesh))) {
    if (!meshes[m] || !Array.isArray(meshes[m].primitives) || !meshes[m].primitives.length || !meshes[m].primitives.every(obj)) throw invalid('Forme sans géométrie');
    for (const p of meshes[m].primitives) {
      if ((p.mode ?? TRIANGLES) !== TRIANGLES) throw invalid('Nuage de points ou lignes : exportez le scan en surfaces (triangles)');
      if (!obj(p.attributes) || p.attributes.POSITION === undefined) throw invalid('Forme sans géométrie');
      const pos = ref(p.attributes.POSITION, ['VEC3']);
      if (pos.componentType !== 5126 && !list(json.extensionsUsed).includes('KHR_mesh_quantization')) throw invalid('Géométrie invalide');
      for (const [name, i] of Object.entries(p.attributes)) {
        if (!attributeOk(name)) continue;
        if (ref(i).count !== pos.count) throw invalid('Géométrie invalide : tableaux de tailles différentes');
        if (name !== 'POSITION' && json.accessors[i].componentType === 5126 && !checked.has(i)) { values(g, i); checked.add(i); }
      }
      if (p.material !== undefined && !list(json.materials)[p.material]) throw invalid('Matière manquante dans le modèle');
      if (p.indices !== undefined) {
        const a = ref(p.indices, ['SCALAR']);
        if (![5121, 5123, 5125].includes(a.componentType) || a.count % 3) throw invalid('Géométrie invalide');
        if (!checked.has(p.indices)) { for (const x of values(g, p.indices)) if (x >= pos.count) throw invalid('Géométrie invalide : sommet inexistant'); checked.add(p.indices); }
      } else if (pos.count % 3) throw invalid('Géométrie invalide');
    }
  }
  checkMaterials(json);
  for (const p of placed) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], ground = [];
    for (const prim of meshes[p.mesh].primitives) {
      const v = position(prim.attributes.POSITION), n = v.length / 3;
      vertices += n; triangles += (prim.indices !== undefined ? json.accessors[prim.indices].count : n) / 3;
      if (vertices > LIMITS.vertices || triangles > LIMITS.triangles) throw invalid('Modèle trop détaillé : réduisez-le avant de l’importer');
      const step = Math.max(1, Math.floor(n / 4000));
      for (let i = 0; i < n; i++) {
        const q = apply(p.matrix, v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
        for (let k = 0; k < 3; k++) { if (!(Math.abs(q[k]) <= LIMITS.far)) throw invalid('Dimensions du modèle hors limites'); if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; }
        if (i % step === 0) ground.push([mm(q[0]), mm(q[2])]);
      }
    }
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], lo[k]); max[k] = Math.max(max[k], hi[k]); }
    parts.push({ node: p.node, kind: kindByName(p.name), min: lo.map(mm), max: hi.map(mm), hull: simplify(convexHull(ground), LIMITS.hull) });
  }
  if (!parts.length) throw invalid('Modèle vide : aucune surface');
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  if (size < LIMITS.minSize || size > LIMITS.maxSize) throw invalid(`Dimensions peu vraisemblables pour une pièce (${size < 1 ? size.toFixed(3) : Math.round(size)} m) : le modèle doit être en mètres`);
  const named = parts.some((p) => ['wall', 'floor'].includes(p.kind));
  if (!named) for (const p of parts) p.kind = kindByShape(p, min[1]);
  return { nodes: list(json.nodes).length, triangles, vertices, images: g.images.length, bounds: { min: min.map(mm), max: max.map(mm) }, named,
    parts: parts.sort((a, b) => signedSize(b) - signedSize(a)).slice(0, LIMITS.parts).map((p) => ({ ...p, kind: p.kind || 'other' })) };
}
const signedSize = (p) => (p.max[0] - p.min[0]) * (p.max[2] - p.min[2]) + (p.max[1] - p.min[1]) * 0.01;
function kindByShape(p, bottom) {
  const h = p.max[1] - p.min[1], area = Math.abs(signedArea(p.hull)), long = Math.max(p.max[0] - p.min[0], p.max[2] - p.min[2]);
  if (h < 0.1 && area > 2) return p.min[1] - bottom < 0.3 ? 'floor' : 'ceiling';
  return h > 1.6 && long > 0.6 && area / long < 0.4 ? 'wall' : null;
}
function checkImages(g) {
  const used = [];
  let pixels = 0;
  for (const [i, im] of list(g.json.images).entries()) {
    const v = list(g.json.bufferViews)[im.bufferView];
    if (!v) throw invalid('Image du modèle manquante : exportez un GLB autonome');
    const c = cleanImage(g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    pixels += c.width * c.height;
    if (c.width > LIMITS.side || c.height > LIMITS.side || pixels > LIMITS.pixels) throw invalid('Images du modèle trop grandes : réduisez les textures avant de l’importer');
    used[i] = c;
  }
  return used;
}
const TEXTURE_KEY = /Texture$/;
function checkMaterials(json) {
  for (const t of list(json.textures)) {
    if (!list(json.images)[t.source]) throw invalid('Texture d’un format non pris en charge : JPEG ou PNG attendu');
    if (t.sampler !== undefined && !list(json.samplers)[t.sampler]) throw invalid('Texture invalide');
  }
  const walk = (v) => { for (const [k, x] of Object.entries(v)) { if (!obj(x)) continue; if (TEXTURE_KEY.test(k) && !list(json.textures)[x.index]) throw invalid('Texture manquante dans le modèle'); walk(x); } };
  for (const m of list(json.materials)) walk(m);
}

// ---------- Copies dérivées ----------
// Champ par champ : ce qui n'est pas prévu ici ne passe pas (extras, animations, caméras, lumières, extensions inconnues, noms d'images)
function tidy(v) {
  if (Array.isArray(v)) return v.map(tidy);
  if (!obj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === 'extras') continue;
    if (k === 'extensions') { const e = Object.entries(obj(x) ? x : {}).filter(([n]) => extensionOk(n)); if (e.length) out.extensions = Object.fromEntries(e.map(([n, y]) => [n, tidy(y)])); continue; }
    out[k] = tidy(x);
  }
  return out;
}
const pick = (v, keys) => Object.fromEntries(keys.filter((k) => v[k] !== undefined).map((k) => [k, tidy(v[k])]));
const shortName = (n) => (typeof n === 'string' ? { name: n.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 60) } : {});

// indices : { '<forme>/<surface>': [sommets] } remplace la découpe en triangles d'une surface (sol corrigé), le reste est recopié
function deriveGlb(g, { indices = {} } = {}) {
  const { json, bin } = g, chunks = [], views = [], accessors = [], viewMap = new Map(), accMap = new Map();
  let at = 0;
  const push = (data, extra = {}) => {
    const pad = (4 - (at % 4)) % 4;
    if (pad) { chunks.push(Buffer.alloc(pad)); at += pad; }
    views.push({ buffer: 0, byteOffset: at, byteLength: data.length, ...extra }); chunks.push(data); at += data.length;
    return views.length - 1;
  };
  const view = (i) => {
    if (!viewMap.has(i)) { const v = json.bufferViews[i]; viewMap.set(i, push(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), pick(v, ['byteStride', 'target']))); }
    return viewMap.get(i);
  };
  const accessor = (i) => {
    if (!accMap.has(i)) { const a = json.accessors[i]; accessors.push({ ...pick(a, ['byteOffset', 'componentType', 'normalized', 'count', 'type', 'min', 'max']), bufferView: view(a.bufferView) }); accMap.set(i, accessors.length - 1); }
    return accMap.get(i);
  };
  const cut = (list32) => {
    const data = Buffer.alloc(list32.length * 4); list32.forEach((x, k) => data.writeUInt32LE(x, k * 4));
    accessors.push({ bufferView: push(data, { target: 34963 }), componentType: 5125, count: list32.length, type: 'SCALAR' });
    return accessors.length - 1;
  };
  const reachedMeshes = [...new Set([...g.reached].map((i) => json.nodes[i].mesh).filter((m) => m !== undefined))], meshMap = new Map(reachedMeshes.map((m, k) => [m, k]));
  const out = {
    asset: { version: '2.0', generator: 'Yaxaanaal' }, scene: 0, scenes: [{ nodes: json.scenes[json.scene ?? 0].nodes }],
    // Les numéros des éléments ne changent pas : le plan en 2D et la vue 3D parlent des mêmes
    nodes: json.nodes.map((n, i) => (g.reached.has(i) ? { ...shortName(n.name), ...pick(n, ['children', 'matrix', 'translation', 'rotation', 'scale']), ...(n.mesh !== undefined ? { mesh: meshMap.get(n.mesh) } : {}) } : {})),
    meshes: reachedMeshes.map((m) => ({ ...shortName(json.meshes[m].name), primitives: json.meshes[m].primitives.map((p, k) => {
      const own = indices[`${m}/${k}`], i = own ? cut(own) : p.indices !== undefined ? accessor(p.indices) : undefined;
      return { attributes: Object.fromEntries(Object.entries(p.attributes).filter(([n]) => attributeOk(n)).map(([n, a]) => [n, accessor(a)])), ...(i !== undefined ? { indices: i } : {}), ...pick(p, ['material']), mode: TRIANGLES };
    }) })),
    materials: list(json.materials).map((m) => ({ ...shortName(m.name), ...pick(m, ['pbrMetallicRoughness', 'normalTexture', 'occlusionTexture', 'emissiveTexture', 'emissiveFactor', 'alphaMode', 'alphaCutoff', 'doubleSided', 'extensions']) })),
    textures: list(json.textures).map((t) => pick(t, ['sampler', 'source'])), samplers: list(json.samplers).map((s) => pick(s, ['magFilter', 'minFilter', 'wrapS', 'wrapT'])),
    images: g.images.map((im) => ({ mimeType: im.mime, bufferView: push(im.data) })),
    accessors, bufferViews: views, buffers: [{ byteLength: 0 }]
  };
  // pick() rend l'extension d'une matière telle quelle : seules celles que la page sait lire restent
  for (const m of out.materials) if (m.extensions) { m.extensions = Object.fromEntries(Object.entries(m.extensions).filter(([n]) => extensionOk(n))); if (!Object.keys(m.extensions).length) delete m.extensions; }
  const used = list(json.extensionsUsed).filter((x) => extensionOk(String(x))), required = list(json.extensionsRequired);
  if (used.length) out.extensionsUsed = used;
  if (required.length) out.extensionsRequired = required;
  for (const k of ['materials', 'textures', 'samplers', 'images']) if (!out[k].length) delete out[k];
  const tail = (4 - (at % 4)) % 4;
  if (tail) { chunks.push(Buffer.alloc(tail)); at += tail; }
  out.buffers[0].byteLength = at;
  return writeGlb(out, Buffer.concat(chunks));
}
function writeGlb(json, bin) {
  let text = Buffer.from(JSON.stringify(json), 'utf8');
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const body = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + body.length, 8);
  head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  mid.writeUInt32LE(body.length, 0); mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, mid, body]);
}

// ---------- Sol ----------
// Surface plane la plus grande parmi les sols : contour, surface projetée et triangles qui se chevauchent. null si le modèle n'a pas
// de sol plan. La correction n'est que proposée (fixable) : c'est le gestionnaire qui la demande, pour ce scan-là.
function readFloor(g, parts) {
  const floors = new Set(parts.filter((p) => p.kind === 'floor').map((p) => p.node));
  let best = null;
  for (const p of visit(g)) {
    if (!floors.has(p.node)) continue;
    for (const [k, prim] of g.json.meshes[p.mesh].primitives.entries()) {
      const v = values(g, prim.attributes.POSITION), pts = [], n = v.length / 3;
      if (n > 20000) continue;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < n; i++) { const q = apply(p.matrix, v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); pts.push([q[0], q[2]]); lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
      if (hi - lo > 0.03) continue;
      const idx = prim.indices !== undefined ? [...values(g, prim.indices)] : pts.map((_, i) => i);
      // Sommets confondus (coutures de texture) : même numéro pour suivre le contour
      const first = new Map(), weld = pts.map(([x, z], i) => { const key = `${Math.round(x * 1e4)}|${Math.round(z * 1e4)}`; if (!first.has(key)) first.set(key, i); return first.get(key); });
      const tris = [];
      for (let i = 0; i < idx.length; i += 3) { const t = [weld[idx[i]], weld[idx[i + 1]], weld[idx[i + 2]]]; if (triangleArea(pts[t[0]], pts[t[1]], pts[t[2]]) > 1e-9) tris.push(t); }
      const covered = tris.reduce((s, t) => s + triangleArea(pts[t[0]], pts[t[1]], pts[t[2]]), 0), loop = tris.length ? boundaryLoop(tris) : null, contour = loop?.map((i) => pts[i]);
      const area = contour ? Math.abs(signedArea(contour)) : null;
      if (!best || (area ?? covered) > (best.area ?? best.covered)) best = { mesh: p.mesh, prim: k, level: (lo + hi) / 2, matrix: p.matrix, pts, tris, loop, contour, area, covered, seams: first.size !== n };
    }
  }
  if (!best) return null;
  const overlap = best.area != null && best.covered > best.area * 1.002;
  // Un sommet partagé par deux morceaux de texture aurait deux positions d'image : la correction ne saurait pas laquelle garder
  const fixable = overlap && !best.seams && best.contour.length <= LIMITS.contour && isSimple(best.contour) && Boolean(cutFloor(best));
  return { ...best, overlap, fixable };
}
function cutFloor(f) {
  const tris = earClip(f.contour);
  if (!tris) return null;
  const sum = tris.reduce((s, [a, b, c]) => s + triangleArea(f.contour[a], f.contour[b], f.contour[c]), 0);
  return Math.abs(sum - f.area) <= f.area * 1e-4 ? tris : null;
}
// Copie du modèle avec le sol redécoupé à l'intérieur de son contour. Mêmes sommets, donc mêmes positions d'image (UV).
function fixFloor(g, floor) {
  if (!floor?.fixable) throw invalid('Le sol de ce scan n’a pas de défaut que la correction sache traiter');
  const tris = cutFloor(floor), prim = g.json.meshes[floor.mesh].primitives[floor.prim];
  // Face tournée comme avant : d'après la normale du scan, vers le haut sinon
  let up = 1;
  if (prim.attributes.NORMAL !== undefined) { const nv = values(g, prim.attributes.NORMAL), m = floor.matrix; up = m[1] * nv[0] + m[5] * nv[1] + m[9] * nv[2] < 0 ? -1 : 1; }
  const ccw = signedArea(floor.contour) > 0; // dans le plan x, z : ce sens regarde vers le bas
  const flip = ccw === up > 0;
  return deriveGlb(g, { indices: { [`${floor.mesh}/${floor.prim}`]: tris.flatMap(([a, b, c]) => (flip ? [a, c, b] : [a, b, c]).map((i) => floor.loop[i])) } });
}
const publicFloor = (f) => f && { level: mm(f.level), area: f.area == null ? null : Math.round(f.area * 100) / 100, covered: Math.round(f.covered * 100) / 100, vertices: f.loop?.length ?? null, triangles: f.tris.length,
  overlap: f.overlap, fixable: f.fixable, contour: f.contour ? simplify(f.contour, 200).map((p) => p.map(mm)) : null };

module.exports = { LIMITS, openGlb, checkGlb, deriveGlb, writeGlb, readFloor, fixFloor, publicFloor, kindByName, values };
