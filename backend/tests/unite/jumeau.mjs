// Jumeau numérique : contrôle d'un modèle GLB, sol redécoupé, images sans métadonnées, positions, import et droits (sans réseau, pièce de synthèse)
import { createRequire } from 'module';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { CADRE, DAMIER, SURFACE, avecExif, paquet, piece, reperes, scene } from '../outils/piece.mjs';
const require = createRequire(import.meta.url);
const G = require('../../modules/jumeau/service/glb');
const { earClip, signedArea, triangleArea, boundaryLoop, isSimple, convexHull } = require('../../modules/jumeau/service/geometrie');
const { cleanJpeg, cleanPng, cleanImage } = require('../../modules/jumeau/service/images');
const { Twins, FORBIDDEN, MAX, fonctions } = require('../../modules/jumeau/service/jumeaux');
let ok = 0, ko = 0;
const check = (n, c, d) => { if (c) { ok++; console.log('OK  ', n); } else { ko++; console.log('ÉCHEC', n, d ?? ''); } };
const refus = (f) => { try { f(); return null; } catch (e) { return `${e.status} ${e.message}`; } };

// ----- Géométrie -----
const L = [[2, 0], [2, 3], [4, 3], [4, 4], [0, 4], [0, 0]], aire = (poly, t) => t.reduce((s, [a, b, c]) => s + triangleArea(poly[a], poly[b], poly[c]), 0);
for (const [nom, poly] of [['en L', L], ['en L, sens inverse', [...L].reverse()], ['avec un sommet aligné', [[0, 0], [1, 0], [2, 0], [2, 2], [0, 2]]], ['en peigne', [[0, 0], [7, 0], [7, 3], [6, 3], [6, 1], [5, 1], [5, 3], [4, 3], [4, 1], [3, 1], [3, 3], [0, 3]]]]) {
  const t = earClip(poly);
  check(`contour ${nom} : surface couverte une seule fois, ${poly.length - 2} triangles`, t && Math.abs(aire(poly, t) - Math.abs(signedArea(poly))) < 1e-9 && t.length === poly.length - 2, t?.length);
}
check('contour croisé reconnu', !isSimple([[0, 0], [2, 2], [2, 0], [0, 2]]) && isSimple(L));
check('contour retrouvé malgré un éventail qui se chevauche', boundaryLoop([[2, 3, 4], [2, 4, 5], [2, 5, 0], [2, 0, 1]])?.length === 6);
check('deux surfaces séparées : pas de contour unique', boundaryLoop([[0, 1, 2], [3, 4, 5]]) === null);
check('enveloppe convexe', convexHull([[0, 0], [2, 0], [1, 1], [2, 2], [0, 2], [1, 0]]).length === 4);

// ----- Images -----
const sale = avecExif(DAMIER, 6), propre = cleanJpeg(sale), garde = cleanJpeg(sale, { keepOrientation: true });
check("l'image d'essai porte bien des métadonnées", ['GPSFICTIF', 'TelephoneEssai', 'COMMENTAIREGPS', 'SECONDEIMAGE'].every((x) => sale.includes(x)));
check('JPEG : position, appareil, commentaire et seconde image retirés', !['GPS', 'Telephone', 'COMMENTAIRE', 'SECONDE', 'Exif'].some((x) => propre.data.includes(x)) && propre.width === 16 && propre.height === 16 && propre.orientation === 6);
check("JPEG : l'orientation seule est gardée quand elle sert", garde.data.includes('Exif') && !garde.data.includes('GPS') && !garde.data.includes('Telephone') && cleanJpeg(garde.data).orientation === 6);
check('JPEG : les pixels ne changent pas', propre.data.equals(DAMIER));
check('JPEG tronqué refusé', /^400/.test(refus(() => cleanJpeg(DAMIER.subarray(0, 300)))) && /^400/.test(refus(() => cleanJpeg(Buffer.from([0xff, 0xd8, 0xff])))));
const bloc = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(4, 0); ihdr.writeUInt32BE(5, 4);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', ihdr), bloc('eXIf', Buffer.from('GPSFICTIF')), bloc('tEXt', Buffer.from('Auteur\0Moi')), bloc('IDAT', Buffer.alloc(9)), bloc('IEND', Buffer.alloc(0)), Buffer.from('APRES')]);
const pp = cleanPng(png);
check('PNG : textes, Exif et octets après la fin retirés', pp.width === 4 && pp.height === 5 && !['GPS', 'Auteur', 'APRES'].some((x) => pp.data.includes(x)));
check('autre format refusé (HEIC, SVG)', /JPEG ou PNG/.test(refus(() => cleanImage(Buffer.from('....ftypheic........')))) && /JPEG ou PNG/.test(refus(() => cleanImage(Buffer.from('<svg xmlns="x"/>')))));

// ----- Modèle : lecture -----
const lire = (buf) => { const g = G.openGlb(buf), info = G.checkGlb(g); return { g, info, floor: G.readFloor(g, info.parts) }; };
const m = lire(piece());
check('modèle lu : éléments, triangles, dimensions', m.info.nodes === 10 && m.info.triangles === 4 + 9 * 12 && m.info.bounds.max[1] === 2.5 && m.info.bounds.min[2] === -0.12, m.info.bounds);
check('nature des éléments d’après leur nom', ['floor', 'wall', 'door', 'sofa', 'table', 'television'].every((k) => m.info.parts.some((p) => p.kind === k)) && m.info.named);
check('emprise au sol de chaque élément', m.info.parts.find((p) => p.kind === 'sofa').hull.length === 4);
const sansNom = lire(piece({ modifier: (j) => { for (const x of [...j.nodes, ...j.meshes]) delete x.name; } }));
check('sans noms : sol, cinq murs et la porte (même forme) reconnus', !sansNom.info.named && sansNom.info.parts.filter((p) => p.kind === 'wall').length === 6 && sansNom.floor?.area === SURFACE, sansNom.info.parts.map((p) => p.kind).join());
const ko400 = (nom, buf, re) => { const r = refus(() => lire(buf)); check(`refusé : ${nom}`, r?.startsWith('400') && re.test(r), r); };
ko400('fichier quelconque', Buffer.from('ceci n’est pas un modèle du tout'), /GLB attendu/);
ko400('glTF 1.0', (() => { const b = piece(); b.writeUInt32LE(1, 4); return b; })(), /version 2\.0/);
ko400('fichier tronqué', piece().subarray(0, 2000), /tronqué/);
ko400('octets étrangers à la fin', Buffer.concat([piece(), Buffer.from('zzzz')]), /tronqué ou suivi/);
ko400('géométrie dans un autre fichier', piece({ modifier: (j) => { j.buffers[0].uri = 'maison.bin'; } }), /Références externes/);
ko400('image à une adresse', piece({ modifier: (j) => { j.images[0] = { uri: 'https://exemple.sn/x.jpg' }; } }), /Références externes/);
ko400('chemin du disque', piece({ modifier: (j) => { j.images[0].uri = '../../config.json'; } }), /Références externes/);
ko400('adresse cachée dans une extension', piece({ modifier: (j) => { j.materials[0].extensions = { X: { a: [{ uri: 'http://x' }] } }; } }), /Références externes/);
ko400('compression exigée', piece({ modifier: (j) => { j.extensionsRequired = ['KHR_draco_mesh_compression']; } }), /sans compression/);
ko400('bloc hors du fichier', piece({ modifier: (j) => { j.bufferViews[1].byteLength = 1e9; } }), /hors limites/);
ko400('tableau plus long que son bloc', piece({ modifier: (j) => { j.accessors[0].count = 5000; } }), /hors limites|tailles différentes/);
ko400('élément qui se contient', piece({ modifier: (j) => { j.nodes[0].children = [0]; } }), /Arborescence/);
ko400('élément à deux parents', piece({ modifier: (j) => { j.nodes[0].children = [2]; } }), /Arborescence/);
ko400('position infinie', piece({ modifier: (j) => { j.nodes[0].translation = [0, null, 0]; } }), /Position/);
ko400('texture manquante', piece({ modifier: (j) => { j.materials[0].pbrMetallicRoughness.baseColorTexture.index = 9; } }), /Texture/);
ko400('nuage de points', piece({ modifier: (j) => { j.meshes[0].primitives[0].mode = 0; } }), /Nuage de points/);
ko400('modèle en millimètres', piece({ echelle: 1000 }), /en mètres|hors limites/);
ko400('modèle minuscule', piece({ echelle: 0.01 }), /en mètres/);
ko400('image abîmée', piece({ image: DAMIER.subarray(0, 200) }), /JPEG/);
{ const b = piece(), i = b.indexOf(Buffer.from(new Float32Array([2, 0, 0, 2, 0, 3]).buffer)); b.writeFloatLE(NaN, i); ko400('coordonnée qui n’est pas un nombre', b, /infinie ou absente/); }
{ const b = piece(), i = b.indexOf(Buffer.from(new Uint16Array([2, 3, 4, 2, 4, 5]).buffer)); b.writeUInt16LE(77, i); ko400('triangle vers un sommet inexistant', b, /sommet inexistant/); }

// ----- Copie servie à la page -----
const copie = G.deriveGlb(m.g), c = lire(copie);
check('copie : mêmes dimensions et mêmes triangles', JSON.stringify(c.info.bounds) === JSON.stringify(m.info.bounds) && c.info.triangles === m.info.triangles);
check('copie : ni métadonnées, ni notes, ni noms d’images', !['Exif', 'GPS', 'EXTRASECRET', 'IMG_ESSAI', 'COMMENTAIRE', 'extras', 'essai'].some((x) => copie.includes(x)));
check('les éléments gardent leur numéro', m.info.parts.every((p) => c.g.json.nodes[p.node].name === m.g.json.nodes[p.node].name));
const etendu = G.deriveGlb(lire(piece({ modifier: (j) => { j.extensionsUsed = ['KHR_materials_unlit', 'VENDOR_x']; j.materials[1].extensions = { KHR_materials_unlit: {}, VENDOR_x: { a: 1 } }; j.animations = [{ channels: [], samplers: [] }]; j.cameras = [{ type: 'perspective' }]; } })).g);
check('extensions connues gardées, les autres, animations et caméras écartées', etendu.includes('KHR_materials_unlit') && !['VENDOR_x', 'animations', 'cameras'].some((x) => etendu.includes(x)));

// ----- Sol -----
check('sol en éventail : recouvrement mesuré, correction proposée', m.floor.overlap && m.floor.fixable && m.floor.area === SURFACE && m.floor.covered > SURFACE + 1, m.floor.covered);
check('la copie ordinaire garde le sol du scan tel quel', c.floor.overlap && Math.abs(c.floor.covered - m.floor.covered) < 1e-9);
const fix = lire(G.fixFloor(m.g, m.floor)), uv = (x) => { const a = x.g.json.meshes[0].primitives[0].attributes; return JSON.stringify([...G.values(x.g, a.TEXCOORD_0), ...G.values(x.g, a.POSITION)]); };
check('sol corrigé : surface couverte une seule fois, même contour', !fix.floor.overlap && fix.floor.area === SURFACE && Math.abs(fix.floor.covered - SURFACE) < 1e-6 && fix.floor.tris.length === 4);
check('sol corrigé : sommets et positions d’image inchangés', uv(fix) === uv(m));
{ // face visible du même côté que la normale du scan
  const p = fix.g.json.meshes[0].primitives[0], pos = G.values(fix.g, p.attributes.POSITION), i = G.values(fix.g, p.indices), v = (k) => [pos[i[k] * 3], pos[i[k] * 3 + 2]], haut = [];
  for (let k = 0; k < i.length; k += 3) { const [a, b, d] = [v(k), v(k + 1), v(k + 2)]; haut.push((b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]) > 0); }
  check('sol corrigé : toutes les faces regardent vers le haut', haut.every(Boolean), haut);
}
const bon = lire(piece({ solBon: true }));
check('sol déjà bon : aucune correction proposée ni possible', !bon.floor.overlap && !bon.floor.fixable && /^400/.test(refus(() => G.fixFloor(bon.g, bon.floor))));
check('sans sol : rien à mesurer', lire(piece({ modifier: (j) => { j.scenes[0].nodes = j.scenes[0].nodes.slice(1); } })).floor === null);

// ----- Scène et paquet : relus champ par champ -----
const SC = require('../../modules/jumeau/service/scene');
const noeuds = new Set(['sol', 'mur-1', 'mur-2', 'mur-3', 'mur-4', 'mur-5', 'porte', 'canape', 'table', 'globe']), scOk = (x) => SC.checkScene(x, { nodes: noeuds, scanNodes: 10, photos: ['p0', 'p1'] });
const relue = scOk(scene({ inconnu: '<script>', groups: scene().groups.map((g) => ({ ...g, onclick: 'x' })) }));
check('scène relue : rien de plus que prévu', !JSON.stringify(relue).includes('script') && !JSON.stringify(relue).includes('onclick') && relue.marks.length === 3 && relue.views[0].photo === 'p0');
const scKo = (nom, x, re) => { const r = refus(() => scOk(x)); check(`scène refusée : ${nom}`, r?.startsWith('400') && re.test(r), r); };
scKo('autre version', scene({ version: 2 }), /Version/);
scKo('millimètres', scene({ unit: 'mm' }), /mètres/);
scKo('élément absent du modèle', scene({ states: [{ node: 'absent', group: 'lampe', mark: 'lampe', on: '#ffffff', off: '#000000' }] }), /absent du modèle/);
scKo('élément du modèle sans groupe', scene({ groups: scene().groups.filter((g) => g.id !== 'table') }), /aucun groupe/);
scKo('repère en double', scene({ marks: [scene().marks[0], scene().marks[0]] }), /en double/);
scKo('nature de repère inconnue', scene({ marks: [{ ...scene().marks[0], role: 'constructor' }] }), /nature/);
scKo('photo absente du paquet', scene({ views: [{ ...scene().views[0], photo: 'p9' }] }), /photo/);
scKo('couleur qui n’en est pas une', scene({ states: [{ ...scene().states[0], on: 'url(http://x)' }] }), /teinte/);
scKo('nombre infini', scene({ frame: { origin: [0, null, 0], yaw: 0 } }), /origine/);
{ const p = [3.25, 1.4, 0.75], l = SC.toLocal(CADRE, p); check('repère du scan ↔ repère de la scène : aller et retour au millimètre', JSON.stringify(SC.toScan(CADRE, l)) === JSON.stringify(p) && Math.abs(Math.hypot(l[0], l[2]) - Math.hypot(1.25, 1.25)) < 1e-5); }
const pq = (o) => refus(() => SC.openPackage(typeof o === 'function' ? paquet({ change: o }) : o));
check('paquet refusé : illisible, autre format, version, adresse à la place d’une image, chemin comme référence', [Buffer.from('{'), (p) => ({ ...p, format: 'x' }), (p) => ({ ...p, version: 9 }), (p) => ({ ...p, photos: [{ id: 'p0', image: 'https://exemple.sn/a.jpg', thumb: '' }] }), (p) => ({ ...p, photos: [{ ...p.photos[0], id: '../x' }] }), (p) => ({ ...p, scene: undefined })].every((x) => /^400/.test(pq(x))));

// ----- Jumeaux : versions, publication, repères, import -----
const refusA = async (f) => { try { await f(); return null; } catch (e) { return `${e.status} ${e.message}`; } };
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'jumeau-')), journal = [];
const app0 = (kind, name, room = '', site = 'principal') => ({ kind, name, site, building: '', room });
const appareils = { lampe: app0('device', 'Lampe', 'Salon'), clim: app0('device', 'Climatiseur'), four: app0('device', 'Four', 'Cuisine'), autre: app0('device', 'Pompe', 'Salon', 'annexe'), froid: app0('device', 'Froid', 'Salon'), sonde: app0('sensor', 'Sonde', 'Salon'), sonde2: app0('sensor', 'Sonde du four', 'Cuisine') };
const sites = { multi: true, check: (s) => { if (s && !['principal', 'annexe'].includes(s)) throw Object.assign(new Error('Site inconnu'), { status: 400 }); return s === 'principal' ? null : s; }, name: (s) => s };
const faire = () => new Twins({ file: path.join(dossier, 'jumeaux.json'), dir: path.join(dossier, 'jumeaux'), sites, device: (id) => appareils[id] || null, logEvent: (...a) => journal.push(a) });
let tw = faire(); const recu = piece(), { twin: t } = await tw.add(recu, { site: 'principal', name: 'Salon', rooms: ['Salon'], scan: 'Scan de pièce · Scan 260101-0900.glb' }, 'Moi');
const f = (...x) => path.join(dossier, 'jumeaux', t.id, ...x), droits = (x) => (fs.statSync(x).mode & 0o777).toString(8);
check('référence du scan reprise du nom du fichier', tw.version(t).scan === '260101-0900');
check('scan reçu gardé à l’octet près, copie séparée', fs.readFileSync(f('v1', 'source.glb')).equals(recu) && !fs.readFileSync(f('v1', 'scan.glb')).includes('GPS'));
check('fichiers privés, scan reçu en lecture seule', droits(f('v1', 'source.glb')) === '400' && droits(f('v1', 'scan.glb')) === '600' && droits(path.join(dossier, 'jumeaux.json')) === '600' && droits(f()) === '700', [droits(f('v1', 'source.glb')), droits(f('v1', 'scan.glb')), droits(f())]);
check('le même fichier n’est pas importé deux fois', /^409/.test(await refusA(() => tw.replace(t, recu, 'x', 'Moi'))));
check('modèle servi : la copie, jamais le fichier reçu', !(await tw.modelFile(t)).data.includes('Exif') && (await tw.modelFile(t, 1, 'source')).data.equals(recu));
check('sans rendu aménagé : dit', /^404/.test(await refusA(() => tw.modelFile(t, 1, 'furnished'))) && tw.view(t, true).scene === null);
await tw.setFloor(t, true, 'Moi');
const solCorrige = fs.existsSync(f('v1', 'sol.glb')) && tw.view(t, true).model.floor.overlap === false && fs.readFileSync(f('v1', 'source.glb')).equals(recu);
await tw.setFloor(t, false, 'Moi');
check('sol corrigé dans une copie à part, réversible', solCorrige && tw.view(t, true).model.floor.overlap === true);
check('nouveau jumeau : brouillon, invisible des autres comptes', t.published === 0 && !tw.open(t) && (tw.publish(t, 1, 'Moi'), tw.open(t)) && (tw.archive(t, true, 'Moi'), !tw.open(t)) && (tw.archive(t, false, 'Moi'), tw.open(t)));

const poser = (b) => refus(() => tw.addMark(t, { version: t.current, ...b }, 'Moi')), regler = (id, b) => refus(() => tw.setMark(t, id, { version: t.current, rev: tw.mark(t, id).rev, ...b }, 'Moi'));
check('repère ajouté à la main, au millimètre, avec un nom local', poser({ deviceId: 'lampe', xyz: [1.23456, 2.1, 0.5] }) === null && t.marks[0].id === 'r1' && t.marks[0].label === 'Lampe' && JSON.stringify(t.marks[0].at[1]) === '[1.235,2.1,0.5]');
check('repère sans équipement accepté, à associer', poser({ label: 'Prise', xyz: [1, 0.3, 2] }) === null && tw.view(t, true).marks[1].state === 'free' && /^400/.test(poser({ xyz: [1, 1, 1] })));
check('équipement sans pièce accepté', poser({ deviceId: 'clim', xyz: [1, 2.2, 3.9] }) === null);
check('équipement d’un autre site refusé', /^409.*autre site/.test(poser({ deviceId: 'autre', xyz: [1, 1, 1] })));
check('équipement d’une autre pièce refusé', /^409.*autre pièce/.test(poser({ deviceId: 'four', xyz: [1, 1, 1] })));
check('équipement inconnu refusé', /^409/.test(poser({ deviceId: 'inconnu', xyz: [1, 1, 1] })) && /^409/.test(poser({ deviceId: { id: 1 }, xyz: [1, 1, 1] })));
check('un équipement n’est associé qu’une fois', /^409.*déjà associé/.test(poser({ deviceId: 'lampe', xyz: [1, 1, 1] })) && /^409.*déjà associé/.test(regler('r2', { deviceId: 'lampe' })));
check('position hors du modèle ou non finie refusée', /^400/.test(regler('r1', { xyz: [50, 1, 1] })) && [[1, 2], [1, 2, null], [1, 2, '3'], [NaN, 1, 1], [Infinity, 0, 0], 'x'].every((x) => /^400/.test(regler('r1', { xyz: x }))));
check('autre version du modèle, autre révision du repère : conflit', /^409/.test(regler('r1', { version: 9, xyz: [1, 1, 1] })) && /^409.*entre-temps/.test(regler('r1', { rev: 0, xyz: [1, 1, 1] })) && (() => { try { tw.setMark(t, 'r1', { version: 1, rev: 0 }, 'Moi'); } catch (e) { return e.extra.conflict; } })());
check('capteurs séparés, sans doublon, de la même pièce', regler('r2', { sensors: ['sonde'] }) === null && /^409/.test(regler('r1', { sensors: ['sonde'] })) && /^409/.test(regler('r1', { sensors: ['sonde2'] })) && /^400/.test(regler('r1', { sensors: ['sonde', 'sonde'] })) && /^409/.test(regler('r1', { sensors: ['clim'] })));
{ const r = t.marks[0].rev; check('réglage refusé en partie : rien n’est écrit', /^409/.test(regler('r1', { xyz: [1, 1, 1], label: 'X', deviceId: 'four' })) && t.marks[0].rev === r && t.marks[0].label === 'Lampe' && t.marks[0].at[1][0] === 1.235); }
tw = faire(); let t2 = tw.get(t.id);
check('repères relus après un redémarrage', JSON.stringify(t2.marks) === JSON.stringify(t.marks));

const sortie = tw.exportMarks(t2);
check('export au format de la maquette, sans équipement', JSON.stringify(Object.keys(sortie)) === '["scan","unit","axis","devices"]' && sortie.devices.map((d) => d.id).join() === 'r1,r2,r3' && sortie.unit === 'm' && sortie.axis === 'Y-up' && !/deviceId|"clim"|"lampe"/.test(JSON.stringify(sortie)));
const essai = (data, links) => { try { return tw.importMarks(t2, { version: t2.current, data, links }, 'Moi'); } catch (e) { return `${e.status} ${e.message}`; } };
const deux = [{ id: 1, label: 'Lampe', xyz: [0.5, 2, 1] }, { id: 2, label: 'Prise', xyz: [1, 0.3, 2.5] }], avant = JSON.stringify(t2.marks);
check('import : contrôle seul, rien n’est rattaché, pas même par le nom', essai(reperes('260101-0900', deux)).marks.length === 2 && JSON.stringify(t2.marks) === avant);
check('import : autre scan refusé', /^409/.test(essai(reperes('250101-0000', deux))));
check('import : unité ou axe différents refusés', /^400/.test(essai({ ...reperes('260101-0900', deux), unit: 'mm' })) && /^400/.test(essai({ ...reperes('260101-0900', deux), axis: 'Z-up' })));
check('import : numéro en double, valeur infinie, hors du modèle refusés', /^400/.test(essai(reperes('260101-0900', [deux[0], deux[0]]))) && /^400/.test(essai(reperes('260101-0900', [{ id: 1, xyz: [1, 1, null] }]))) && /^400/.test(essai(reperes('260101-0900', [{ id: 1, xyz: [99, 1, 1] }]))));
check('import : même repère pour deux positions, repère inconnu : refusés sans rien écrire', /^400/.test(essai(reperes('260101-0900', deux), { 1: 'r1', 2: 'r1' })) && /^404/.test(essai(reperes('260101-0900', deux), { 1: 'r1', 2: 'r9' })) && JSON.stringify(t2.marks) === avant);
check('import : positions choisies à la main, nouveau repère sans équipement', essai(reperes('260101-0900', deux), { 1: 'r1', 2: '+' }).placed === 2 && t2.marks[0].at[1][0] === 0.5 && t2.marks[3].id === 'r4' && t2.marks[3].deviceId === null);
{ const b = tw.exportMarks(t2); check('export puis import : mêmes positions', essai(b, Object.fromEntries(b.devices.map((d) => [d.id, d.id]))).placed === 4 && JSON.stringify(tw.exportMarks(t2)) === JSON.stringify(b)); }

const etats = (manage = true) => tw.view(t2, manage).marks.map((m) => `${m.id}:${m.state}`).join();
await tw.replace(t2, piece({ solBon: true }), '260202-1000', 'Moi');
check('nouveau scan : en brouillon, positions à contrôler, version publiée inchangée', t2.current === 2 && t2.published === 1 && etats() === 'r1:check,r2:check,r3:check,r4:check' && tw.exportMarks(t2).devices.length === 0 && tw.view(t2, false).model.v === 1 && etats(false) === 'r1:ok,r2:free,r3:ok,r4:free');
check('fiche réduite : ni versions, ni révision', tw.view(t2, false).versions === undefined && tw.view(t2, false).marks.every((m) => m.rev === undefined && m.own === undefined));
tw.setMark(t2, 'r1', { version: 2, rev: tw.mark(t2, 'r1').rev, confirm: true }, 'Moi');
check('position contrôlée une à une', etats() === 'r1:ok,r2:check,r3:check,r4:check');
await tw.replace(t2, piece({ decale: 30 }), '260303-1000', 'Moi');
check('position hors du nouveau modèle : à replacer', /^409.*hors du nouveau modèle/.test(refus(() => tw.setMark(t2, 'r1', { version: 3, rev: tw.mark(t2, 'r1').rev, confirm: true }, 'Moi'))));
tw.use(t2, 2, 'Moi');
check('retour à une version : ses positions contrôlées resservent', etats().startsWith('r1:ok'));
tw.publish(t2, 2, 'Moi'); tw.publish(t2, 1, 'Moi');
check('publier une ancienne version : retour arrière complet', t2.published === 1 && t2.current === 1 && etats() === 'r1:ok,r2:free,r3:ok,r4:free');
check('version publiée ou affichée non supprimable, ancienne supprimée du disque', /^409/.test(await refusA(() => tw.dropVersion(t2, 1, 'Moi'))) && (await tw.dropVersion(t2, 2, 'Moi'), !fs.existsSync(f('v2'))) && t2.marks.every((m) => !m.at[2]));
appareils.lampe.site = 'annexe'; appareils.clim.room = 'Cuisine';
check('équipement rangé ailleurs : signalé, sans son identifiant pour les autres comptes', etats() === 'r1:site,r2:free,r3:room,r4:free' && tw.view(t2, false).marks.filter((m) => m.state === 'gone').length === 2 && tw.view(t2, false).marks.every((m) => m.deviceId === null));
delete appareils.lampe;
check('équipement retiré : signalé avec son dernier nom', tw.view(t2, true).marks[0].state === 'missing' && tw.view(t2, true).marks[0].name === 'Lampe');
tw.dropMark(t2, 'r1', 'Moi');
check('repère ajouté à la main : retirable', t2.marks.length === 3 && /^404/.test(refus(() => tw.dropMark(t2, 'r1', 'Moi'))));

const b64 = (x) => x.toString('base64');
await tw.addPhoto(t2, { title: 'Vue depuis la porte', image: b64(avecExif(DAMIER, 6)), thumb: b64(avecExif(DAMIER, 6)) }, 'Moi');
const ph = t2.photos[0], lu = [await tw.photoFile(t2, ph.id, false), await tw.photoFile(t2, ph.id, true)];
check('photo et miniature gardées sans position ni appareil', lu.every((x) => !x.includes('GPS') && !x.includes('Telephone') && cleanJpeg(x).orientation === 6));
check('photo : autre format, trop lourde, absente, déjà là : refusées', /^400/.test(await refusA(() => tw.addPhoto(t2, { image: b64(png), thumb: b64(DAMIER) }))) && /^413/.test(await refusA(() => tw.addPhoto(t2, { image: b64(Buffer.alloc(MAX.photo + 1)), thumb: b64(DAMIER) }))) && /^400/.test(await refusA(() => tw.addPhoto(t2, {}))) && /^409/.test(await refusA(() => tw.addPhoto(t2, { image: b64(avecExif(DAMIER, 6)), thumb: b64(DAMIER) }))) && t2.photos.length === 1);
check('chemin à la place d’un numéro de photo : refusé', /^404/.test(await refusA(async () => tw.photoFile(t2, '../../jumeaux', false))));
const vue = { yaw: 1, pitch: 0.7, target: [1, 1, 1], width: 5, height: 4 };
tw.addView(t2, { name: 'Coin repas', version: 1, view: vue }, 'Moi'); tw.addView(t2, { name: 'coin repas', version: 1, view: { ...vue, yaw: 2 } }, 'Moi');
check('vue enregistrée, remplacée sous le même nom', t2.views.length === 1 && t2.views[0].yaw === 2 && /^400/.test(refus(() => tw.addView(t2, { name: 'Loin', version: 1, view: { ...vue, width: 1e9 } }, 'Moi'))));
fs.rmSync(f('v1', 'scan.glb'));
check('fichier absent du disque : dit, sans panne', /^410/.test(await refusA(() => tw.modelFile(t2, 1))));

{ // le même scan, réimporté sur une passerelle qui a perdu ses fichiers
  const n = tw.items.length, vu = await tw.reportScan(recu, 'principal'), r = await tw.add(recu, { site: 'principal', name: 'Autre nom' }, 'Moi');
  check('scan réimporté : ses fichiers absents reviennent, sans deuxième pièce', vu.existing.id === t.id && vu.existing.lost > 0 && r.already && r.twin.id === t.id && r.restored === vu.existing.lost && tw.items.length === n && (await tw.reportScan(recu, 'principal')).existing.lost === 0 && (await tw.modelFile(r.twin, 1)).data.length > 0, { vu: vu.existing, r: r.restored });
}

// ----- Import d'un paquet complet -----
appareils.lampe = app0('device', 'Lampe', 'Salon'); appareils.clim.room = '';
const ouvrir = (o) => tw.readPackage(paquet(o)), dest = { site: 'principal', name: 'Pièce importée', rooms: ['Salon'] }, n0 = tw.items.length;
const bilan = await tw.report(ouvrir(), 'principal');
check('aperçu du paquet : bilan complet, rien n’est écrit', bilan.furnished && bilan.views.length === 3 && bilan.marks.map((m) => m.role).join() === 'fridge,lamp,tv' && bilan.photos === 2 && bilan.existing === null && tw.items.length === n0);
const imp = await tw.importPackage(ouvrir(), dest, 'Moi'), p1 = imp.twin, fi = (...x) => path.join(dossier, 'jumeaux', p1.id, ...x);
check('paquet importé en brouillon : version, photos, repères à associer', !imp.already && p1.published === 0 && p1.photos.length === 2 && p1.marks.length === 3 && p1.marks.every((m) => m.deviceId === null) && tw.view(p1, true).marks.every((m) => m.state === 'free' && !m.own));
check('même contenu renommé : même empreinte ; photo en moins ou vue changée : autre empreinte', ouvrir().digest === ouvrir({ nom: 'Autre nom' }).digest && new Set([ouvrir(), ouvrir({ photos: 1 }), ouvrir({ sc: scene({ views: scene().views.slice(0, 2) }) })].map((x) => x.digest)).size === 3);
check('fichiers importés sans métadonnées', !fs.readFileSync(fi('v1', 'amenage.glb')).includes('GPS') && !(await tw.photoFile(p1, p1.photos[0].id)).includes('GPS'));
check('la vue garde sa photo, sous son numéro dans la pièce', tw.view(p1, true).scene.views[0].photo === p1.photos[0].id && tw.summary(p1, true).cover === p1.photos[0].id);
check('position du repère : celle de la scène, dans le repère du scan', JSON.stringify(tw.view(p1, true).marks[1].xyz) === JSON.stringify(SC.toScan(CADRE, [0, 2, 0])));
const deux2 = await tw.importPackage(ouvrir({ nom: 'Renommé' }), dest, 'Moi');
check('même paquet une seconde fois : déjà là, rien de plus', deux2.already && deux2.twin === p1 && tw.items.length === n0 + 1 && p1.versions.length === 1);
check('même paquet sur un autre site : une autre pièce', !(await tw.importPackage(ouvrir(), { ...dest, site: 'annexe' }, 'Moi')).already && tw.items.length === n0 + 2);
const rg = (id, b) => refus(() => tw.setMark(p1, id, { version: p1.current, rev: tw.mark(p1, id).rev, ...b }, 'Moi'));
check('repère de la scène : un équipement, pas un capteur ; non supprimable', rg('frigo', { deviceId: 'froid' }) === null && /^409/.test(rg('tv', { deviceId: 'sonde' })) && /^409.*dissociez/.test(refus(() => tw.dropMark(p1, 'frigo', 'Moi'))));
check('repère déplacé puis remis à sa position d’origine', rg('tv', { xyz: [1, 1, 1] }) === null && tw.view(p1, true).marks[2].moved && rg('tv', { reset: true }) === null && !tw.view(p1, true).marks[2].moved);
check('la fiche d’équipement ne sert qu’une pièce à la fois', /^409.*Pièce importée/.test(refus(() => tw.addMark(t2, { version: 1, deviceId: 'froid', xyz: [1, 1, 1] }, 'Moi'))));
rg('tv', { xyz: [1, 1, 1] });
const copieP = await tw.exportPackage(p1), relu = tw.readPackage(copieP.data);
check('paquet exporté : relisible, avec les repères déplacés, sans équipement', relu.furnished.scene.marks.length === 3 && JSON.stringify(SC.toScan(CADRE, relu.furnished.scene.marks[2].at)) === '[1,1,1]' && relu.photos.length === 2 && !copieP.data.includes('froid'));
check('paquet exporté puis réimporté sur le même site : la pièce est reconnue, même avec un repère déplacé', relu.digest === p1.versions[0].pack && (await tw.importPackage(relu, dest, 'Moi')).twin === p1);
{ // configuration restaurée sur un autre poste : la fiche est là, aucun fichier. L'original ou le paquet exporté les remettent.
  await tw.setFloor(p1, true, 'Moi');
  const dir = path.join(dossier, 'jumeaux', p1.id), liste = () => fs.readdirSync(dir, { recursive: true }).filter((x) => /\.(glb|jpg)$/.test(x)).sort().join(), avant = liste(), marques = JSON.stringify(p1.marks), sol = fs.readFileSync(fi('v1', 'sol.glb')), n = tw.items.length;
  fs.rmSync(dir, { recursive: true });
  const vu = (await tw.report(ouvrir(), 'principal')).existing, rien = !fs.existsSync(dir), r = await tw.importPackage(ouvrir(), dest, 'Moi');
  check('fichiers perdus, paquet d’origine : 8 fichiers annoncés puis remis, associations et repères intacts', vu.lost === 8 && rien && r.already && r.restored === 8 && liste() === avant && JSON.stringify(p1.marks) === marques && fs.readFileSync(fi('v1', 'sol.glb')).equals(sol) && tw.items.length === n && (await tw.importPackage(ouvrir(), dest, 'Moi')).restored === 0, { vu, r: r.restored, liste: liste() });
  fs.rmSync(dir, { recursive: true }); const e = await tw.importPackage(relu, dest, 'Moi');
  await tw.setFloor(p1, false, 'Moi'); await tw.setFloor(p1, true, 'Moi');
  check('fichiers perdus, paquet exporté : remis aussi, et le sol se corrige toujours', e.restored === 8 && liste() === avant && p1.versions[0].floorFixed);
  await tw.setFloor(p1, false, 'Moi');
}
await tw.importPackage(ouvrir({ ref: '260404-1100', scan: piece({ solBon: true }), photos: 1, sc: scene({ marks: [...scene().marks, { id: 'plafonnier', label: 'Plafonnier', role: 'lamp', at: [0, 2.2, 0.5] }] }) }), { ...dest, twin: p1.id }, 'Moi');
check('nouvelle version de la pièce : associations gardées, photo connue non doublée, nouveau repère à associer', p1.versions.length === 2 && tw.mark(p1, 'frigo').deviceId === 'froid' && p1.photos.length === 2 && tw.mark(p1, 'plafonnier').deviceId === null);
await tw.undoImport(p1, 'Moi');
check('import annulé : version, repères et fichiers retirés, le reste intact', p1.versions.length === 1 && p1.current === 1 && p1.marks.length === 3 && p1.photos.length === 2 && !fs.existsSync(fi('v2')) && tw.mark(p1, 'frigo').deviceId === 'froid' && /^409/.test(await refusA(() => tw.undoImport(p1, 'Moi'))));
const p2 = (await tw.importPackage(ouvrir({ photos: 1 }), dest, 'Moi')).twin; tw.publish(p2, 1, 'Moi');
check('import publié : ne s’annule plus', /^409.*publié/.test(await refusA(() => tw.undoImport(p2, 'Moi'))));
tw.publish(p2, null, 'Moi');
check('annuler l’import d’une nouvelle pièce la retire', (await tw.undoImport(p2, 'Moi')) === null && !tw.find(p2.id) && !fs.existsSync(path.join(dossier, 'jumeaux', p2.id)));
check('paquet abîmé : rien n’est écrit', /^400/.test(refus(() => ouvrir({ sc: scene({ floor: 'absent' }) }))) && /^400/.test(refus(() => ouvrir({ rendu: piece().subarray(0, 900) }))) && /^400/.test(refus(() => ouvrir({ change: (p) => ({ ...p, photos: [{ ...p.photos[0], image: b64(png) }] }) }))));
{ // scan seul : aperçu sans écriture, import annulable tant qu'il n'est pas publié
  const n = tw.items.length, buf = piece({ decale: 7 }), vu = await tw.reportScan(buf, 'principal');
  check('aperçu d’un scan seul : de quoi le dessiner, rien n’est écrit', vu.existing === null && !vu.furnished && vu.model.parts.length > 0 && vu.model.floor.area === 10 && tw.items.length === n);
  const { twin: s1 } = await tw.add(buf, { site: 'principal', name: 'Scan seul' }, 'Moi');
  check('le même scan est ensuite reconnu', (await tw.reportScan(buf, 'principal')).existing.id === s1.id && (await tw.reportScan(buf, 'annexe')).existing === null && tw.view(s1, true).undo);
  tw.publish(s1, 1, 'Moi'); await tw.replace(s1, piece({ decale: 8 }), '260505-1200', 'Moi');
  await tw.undoImport(s1, 'Moi');
  check('nouveau scan annulé : la version publiée reprend', s1.versions.length === 1 && s1.current === 1 && s1.published === 1 && !tw.view(s1, true).undo);
  tw.publish(s1, null, 'Moi'); await tw.remove(s1, 'Moi');
}
{ // deux imports du même paquet au même instant : un seul entre
  const n = tw.items.length, r = await Promise.all([1, 2].map(() => tw.run(() => tw.importPackage(ouvrir({ photos: 0, sc: scene({ views: scene().views.slice(1).concat({ ...scene().views[0], photo: undefined }) }) }), { ...dest, name: 'Double' }, 'Moi'))));
  check('deux imports simultanés : un seul entre', r.filter((x) => x.already).length === 1 && tw.items.length === n + 1);
}
{ // disque plein : la mémoire ne garde pas ce qui n'est pas écrit
  const file = tw.file, n = tw.items.length, d = fs.readdirSync(path.join(dossier, 'jumeaux')).length; tw.file = path.join(dossier, 'absent', 'x.json');
  check('enregistrement impossible : dit, et rien n’est gardé, ni en mémoire ni sur le disque', /^500/.test(await refusA(() => tw.add(piece({ decale: 1 }), { name: 'Perdu' }, 'Moi'))) && /^500/.test(await refusA(() => tw.importPackage(ouvrir({ photos: 1 }), dest, 'Moi'))) && tw.items.length === n && fs.readdirSync(path.join(dossier, 'jumeaux')).length === d);
  tw.file = file;
}
check('jumeau inconnu : même réponse qu’un jumeau fermé', refus(() => tw.get('zz')) === `403 ${FORBIDDEN}`);
for (const x of [...tw.items]) await tw.remove(x, 'Moi');
check('jumeaux supprimés : fiches et fichiers', tw.items.length === 0 && !fs.existsSync(f()) && !fs.existsSync(fi()));
check('journal : événements privés, avec l’auteur', journal.length > 25 && journal.every((x) => x[0] === 'jumeaux' && x[1] === 'admin' && x[4] === 'Moi'));

// ----- Sauvegarde : les fiches y sont, les plans et photos jamais ; une restauration les laisse en place -----
{
  const S = require('../../modules/systeme/service/sauvegarde'), d = path.join(dossier, 'sauv'), data = path.join(d, 'data'), conf = path.join(d, 'config.json');
  fs.mkdirSync(path.join(data, 'jumeaux', 'x', 'v1'), { recursive: true });
  fs.writeFileSync(conf, '{"siteName":"Essai"}'); fs.writeFileSync(path.join(data, 'jumeaux.json'), '{"items":[]}'); fs.writeFileSync(path.join(data, 'jumeaux', 'x', 'v1', 'scan.glb'), 'INTERIEUR');
  const files = S.collect(conf, data);
  check('sauvegarde : fiches gardées, plans et photos écartés', files.some((x) => x.path === 'data/jumeaux.json') && !files.some((x) => x.path.startsWith('data/jumeaux/')), files.map((x) => x.path));
  fs.writeFileSync(path.join(data, 'jumeaux.json'), '{"items":[1]}');
  S.applyRestore({ format: 'yaxaanaal-sauvegarde', v: 1, createdAt: Date.now(), files: files.map((x) => ({ path: x.path, data: Buffer.from(x.data).toString('base64') })) }, { configPath: conf, dataDir: data });
  check('restauration : fiches reprises, fichiers des plans laissés en place', fs.readFileSync(path.join(data, 'jumeaux.json'), 'utf8') === '{"items":[]}' && fs.readFileSync(path.join(data, 'jumeaux', 'x', 'v1', 'scan.glb'), 'utf8') === 'INTERIEUR');
}

// ----- Habilitation -----
const app = { localScope: (s) => (s.sites ? new Set(s.sites) : null), remoteOnly: (s) => s.distant === true, internetLimited: (s, ip, mod) => mod === 'interieurs' && ip === 'loin' && s.role !== 'admin' };
fonctions(app);
const acces = (s, ip = 'ici', site = 'principal') => app.interiorAccess(s, ip, site), hab = { role: 'manager', interieurs: ['principal'] };
check('aucun rôle n’ouvre les plans d’office', acces(null) === 'grant' && acces({ role: 'admin' }) === 'grant' && acces({ role: 'manager', interieurs: [] }) === 'grant');
check('habilitation par site', acces(hab) === null && acces(hab, 'ici', 'annexe') === 'grant');
check('accès support jamais habilité', acces({ role: 'admin', support: true, interieurs: ['principal'] }) === 'grant');
check('site fermé au compte, compte des autres passerelles', acces({ ...hab, sites: ['annexe'] }) === 'site' && acces({ ...hab, distant: true }) === 'site');
check('contenu coupé depuis Internet', acces(hab, 'loin') === 'internet' && acces({ ...hab, role: 'admin' }, 'loin') === null);

fs.rmSync(dossier, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
