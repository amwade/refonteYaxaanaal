// Moteur 3D des jumeaux numériques. Ce fichier apporte three.js : il n'est chargé (import dynamique) qu'à l'ouverture d'une pièce.
// Vue orthographique, comme la maquette. Le repère affiché est celui de la scène ; ce qui entre et sort (repères visés) est celui du scan.
// Une image n'est dessinée que si quelque chose change ; detruire() libère géométries, textures, écouteurs et contexte graphique.
import { Color, DepthTexture, DoubleSide, Group, LinearFilter, Mesh, NoBlending, NoColorSpace, OrthographicCamera, PlaneGeometry, Raycaster, SRGBColorSpace, Scene, ShaderMaterial, Triangle, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CREUX, MAX, PLEIN, SOMMETS, SURFACE } from './nuanceurs.js';
import { STRUCTURE } from './plan.js';
import { groupesVisibles, puissanceSource, sceneDuScan, versLocal, versScan } from './scene.js';

const COUPE = 0.15; // hauteur gardée d'un mur abaissé, dans le scan d'origine
const RAYONS = 300000; // au-delà de ce nombre de triangles, les repères cachés ne sont pas calculés
const PIXELS = 2.4e6; // taille maximale de l'image calculée
const ZOOM = [0.45, 6], PENTE = [0.14, Math.PI / 2 - 0.01];
const NEUTRE = { floor: '#d9d3c8', wall: '#e9e4d8', door: '#b99b78', window: '#a6c8d0', opening: '#ded2bc', stairs: '#cfc6b8' };
const borne = (v, [a, b]) => Math.min(b, Math.max(a, v));

export function creerMoteur(hote, { surImage = () => {}, surRepos = () => {}, surPerte = () => {} } = {}) {
  const rendu = new WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' }), toile = rendu.domElement;
  hote.prepend(toile);
  rendu.setClearColor(0x000000, 0);
  const scene3 = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, 0, 100), rayon = new Raycaster(), souris = new Vector2(), a3 = new Vector3(), b3 = new Vector3(), c3 = new Vector3();
  camera.matrixAutoUpdate = false;
  const cible = new WebGLRenderTarget(4, 4, { samples: 4, minFilter: LinearFilter, magFilter: LinearFilter, depthTexture: new DepthTexture(4, 4, UnsignedIntType) });
  const tableau = (n, C) => Array.from({ length: n }, () => new C());
  const lumiere = { uAmbiance: { value: new Vector4(1, 0, 0, 0) }, uAxes: { value: tableau(MAX.axes, Vector4) }, uNbAxes: { value: 0 }, uSources: { value: tableau(MAX.sources, Vector4) }, uTeintes: { value: tableau(MAX.sources, Vector4) }, uNbSources: { value: 0 },
    uBandes: { value: tableau(MAX.bandes, Vector4) }, uZones: { value: tableau(MAX.bandes, Vector4) }, uNbBandes: { value: 0 }, uContacts: { value: tableau(MAX.contacts, Vector4) }, uOmbres: { value: tableau(MAX.contacts, Vector2) }, uNbContacts: { value: 0 } };
  const creux = new ShaderMaterial({ vertexShader: PLEIN, fragmentShader: CREUX, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { tImage: { value: cible.texture }, tProfondeur: { value: cible.depthTexture }, uPas: { value: new Vector2() }, uPortee: { value: 100 }, uForce: { value: 1 } } });
  const ecran = new Scene(); ecran.add(new Mesh(new PlaneGeometry(2, 2), creux)); ecran.children[0].frustumCulled = false;

  let l = 0, h = 0, demande = 0, repos = null, vol = null, mort = false, mode = '', murs = 'auto', etats = {}, scene = null, modele = null, vueId = '', portee = 100;
  const modeles = {}; // amenage, scan : { groupe, objets, triangles }
  const v = { yaw: 0, pitch: 0.6, target: [0, 0, 0], width: 5, height: 5, zoom: 1, pan: [0, 0], flat: false };
  const calme = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const echelle = () => v.zoom * Math.min(l / v.width, h / v.height); // pixels par mètre

  // ---------- Dessin à la demande ----------
  function demander() { if (!demande && !mort) demande = requestAnimationFrame(image); }
  function image(t) {
    demande = 0;
    if (mort || !l || !scene) return;
    if (vol) {
      const k = Math.min((t - vol.t0) / 380, 1), a = k * k * (3 - 2 * k), m = (x, y) => x + (y - x) * a;
      for (const c of ['yaw', 'pitch', 'width', 'height', 'zoom']) v[c] = m(vol.de[c], vol.a[c]);
      v.target = vol.de.target.map((x, i) => m(x, vol.a.target[i])); v.pan = vol.de.pan.map((x) => m(x, 0));
      if (k >= 1) vol = null;
    }
    cadrerCamera(); montrer();
    rendu.setRenderTarget(cible); rendu.clear(); rendu.render(scene3, camera);
    rendu.setRenderTarget(null); rendu.render(ecran, camera);
    surImage();
    if (vol) demander();
    clearTimeout(repos); repos = setTimeout(() => { if (!mort) surRepos(); }, 120);
  }
  function cadrerCamera() {
    const ca = Math.cos(v.yaw), sa = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), e = echelle(), x = l * (0.5 + v.pan[0]) / e, y = h * (0.5 + v.pan[1]) / e;
    camera.matrix.makeBasis(a3.set(ca, 0, -sa), b3.set(-sp * sa, cp, -sp * ca), c3.set(cp * sa, sp, cp * ca)).setPosition(v.target[0] + c3.x * portee / 2, v.target[1] + c3.y * portee / 2, v.target[2] + c3.z * portee / 2);
    camera.left = -x; camera.right = l / e - x; camera.top = y; camera.bottom = y - h / e; camera.near = 0; camera.far = portee;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    creux.uniforms.uPas.value.set(e / l, e / h); creux.uniforms.uPortee.value = portee; creux.uniforms.uForce.value = mode === 'scan' ? 0 : 1;
  }
  function taille() {
    const r = hote.getBoundingClientRect(), nl = Math.round(r.width), nh = Math.round(r.height);
    if (!nl || !nh || (nl === l && nh === h)) return;
    l = nl; h = nh;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(PIXELS / (l * h)));
    rendu.setPixelRatio(ratio); rendu.setSize(l, h, false); cible.setSize(Math.round(l * ratio), Math.round(h * ratio));
    demander();
  }
  const observateur = new ResizeObserver(taille);
  observateur.observe(hote);
  const perdu = (e) => { e.preventDefault(); if (!mort) surPerte(); };
  toile.addEventListener('webglcontextlost', perdu);

  // ---------- Modèles ----------
  function liberer(nom) {
    const m = modeles[nom];
    if (!m) return;
    m.groupe.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); o.material.dispose(); });
    for (const t of m.textures) { t.dispose(); t.source?.data?.close?.(); }
    scene3.remove(m.groupe); delete modeles[nom];
  }
  // Scène et fiche d'abord ; les fichiers ensuite, chacun quand il est montré
  function decrire(description, model) {
    for (const n of Object.keys(modeles)) liberer(n);
    modele = model; scene = description || sceneDuScan(model); mode = scene.sansAmenagement ? 'scan' : 'amenage'; vueId = ''; vol = null;
    const { min, max } = model.bounds; portee = Math.max(30, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 4);
    eclairer(); vue(scene.views[0], true); taille();
  }
  async function poser(nom, octets) {
    const gltf = await new GLTFLoader().parseAsync(octets, '');
    if (mort) return;
    liberer(nom);
    const groupe = new Group(), textures = new Set(), objets = [], parNoeud = new Map((modele?.parts || []).map((p) => [p.node, p]));
    groupe.add(gltf.scene);
    if (nom === 'scan') { groupe.rotation.y = scene.frame.yaw; groupe.position.set(...versLocal(scene.frame, [0, 0, 0])); }
    groupe.updateMatrixWorld(true);
    const etat = new Map((scene.states || []).map((s) => [s.node, s])), murDuNoeud = new Map(Object.entries(scene.scanWalls || {}).flatMap(([g, n]) => n.map((x) => [x, g])));
    let triangles = 0;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      let nomNoeud = '', numero = null;
      for (let x = o; x && x !== gltf.scene; x = x.parent) { const n = gltf.parser.associations.get(x)?.nodes; if (n !== undefined) { numero = n; nomNoeud = gltf.parser.json.nodes[n].name || ''; break; } }
      const m = [].concat(o.material)[0], s = etat.get(nomNoeud), groupeId = nom === 'scan' ? murDuNoeud.get(numero) : s?.group || nomNoeud, part = parNoeud.get(numero);
      for (const t of Object.values(m)) if (t?.isTexture) textures.add(t);
      if (m.map) { m.map.colorSpace = NoColorSpace; m.map.anisotropy = Math.min(8, rendu.capabilities.getMaxAnisotropy()); m.map.needsUpdate = true; }
      const couleur = m.color ? m.color.clone().convertLinearToSRGB() : new Color(1, 1, 1);
      o.material = new ShaderMaterial({ vertexShader: SOMMETS, fragmentShader: SURFACE, side: DoubleSide, vertexColors: Boolean(o.geometry.attributes.color), uniforms: { ...lumiere, map: { value: m.map || null }, uImage: { value: Boolean(m.map) }, uCouleur: { value: couleur },
        uEtat: { value: new Color() }, uFixe: { value: false }, uBrut: { value: Boolean(m.isMeshBasicMaterial) }, uSol: { value: nom === 'amenage' && groupeId === scene.floor }, uScan: { value: nom === 'scan' }, uBrillance: { value: (1 - (m.roughness ?? 1)) * 2 }, uCoupe: { value: 1e4 } } });
      o.material.defines = o.geometry.attributes.color?.itemSize === 4 ? { USE_COLOR_ALPHA: '' } : {};
      m.dispose();
      Object.assign(o.userData, { groupe: groupeId, etat: s, part, plafond: part?.kind === 'ceiling', neutre: new Color().setStyle(NEUTRE[part?.kind] || '#cfcac0', SRGBColorSpace).convertLinearToSRGB(), propre: { image: Boolean(m.map), couleur } });
      triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
      objets.push(o);
    });
    modeles[nom] = { groupe, objets, textures, triangles, porteurs: new Map() };
    scene3.add(groupe); eclairer(); demander();
  }

  // ---------- Lumière, états et groupes visibles ----------
  function eclairer() {
    if (!scene) return;
    const g = scene.light, u = lumiere;
    u.uAmbiance.value.set(g.ambient, g.rise, g.spec, 0);
    u.uNbAxes.value = g.axes.length; g.axes.forEach((x, i) => u.uAxes.value[i].set(x.axis === 'z' ? 1 : 0, x.at, x.reach, x.gain));
    u.uNbBandes.value = g.bands.length; g.bands.forEach((b, i) => { u.uBandes.value[i].set(...b.y, ...b.gain); u.uZones.value[i].set(...(b.zone || [-1e4, -1e4, 1e4, 1e4])); });
    u.uNbSources.value = g.sources.length;
    g.sources.forEach((s, i) => { const k = puissanceSource(s, etats), t = s.tint || [1, 1, 1]; u.uSources.value[i].set(s.at[0], s.at[1], s.floor ? 0 : s.gain * k, s.fall); u.uTeintes.value[i].set(...t, s.floor ? 0 : (s.base || 0) * k); });
    for (const o of modeles.amenage?.objets || []) {
      const s = o.userData.etat, m = o.material.uniforms;
      if (!s) continue;
      const on = etats[s.mark]?.on, c = new Color(s.off), d = new Color(s.on);
      m.uFixe.value = true; m.uEtat.value.copy((on == null ? c.lerp(d, 0.5) : on ? d : c)).convertLinearToSRGB();
    }
    // Lumière posée au sol seulement : une source de plus pour ce matériau, sans toucher aux autres surfaces
    const sol = modeles.amenage?.objets.find((o) => o.material.uniforms.uSol.value);
    if (sol) { const m = sol.material.uniforms; m.uSources = { value: tableau(MAX.sources, Vector4) }; g.sources.forEach((s, i) => m.uSources.value[i].set(s.at[0], s.at[1], s.gain * puissanceSource(s, etats), s.fall)); }
    demander();
  }
  function montrer() {
    const amenage = mode === 'amenage' || (mode === 'structure' && !scene.sansAmenagement), structure = mode === 'structure';
    for (const [nom, m] of Object.entries(modeles)) m.groupe.visible = nom === (amenage ? 'amenage' : 'scan');
    const vus = groupesVisibles(scene, { view: mode === 'scan' ? '' : vueId, walls: murs, yaw: v.yaw, flat: v.flat, mode: structure && amenage ? 'structure' : 'amenage' });
    for (const o of modeles.amenage?.objets || []) o.visible = vus.has(o.userData.groupe);
    for (const o of modeles.scan?.objets || []) {
      const d = o.userData, u = o.material.uniforms, coupe = Boolean(d.groupe) && !vus.has(d.groupe), neutre = structure;
      o.visible = !(coupe && d.plafond) && (!structure || STRUCTURE.has(d.part?.kind));
      u.uCoupe.value = coupe ? (scene.sansAmenagement ? COUPE : -1e4) : 1e4;
      u.uImage.value = d.propre.image && !neutre; u.uCouleur.value = neutre ? d.neutre : d.propre.couleur;
    }
    const c = (scene.contacts || []).filter((x) => !x.group || vus.has(x.group)).slice(0, MAX.contacts);
    lumiere.uNbContacts.value = c.length; c.forEach((x, i) => { lumiere.uContacts.value[i].set(...x.at, ...x.half); lumiere.uOmbres.value[i].set(x.gain, x.fall); });
  }

  // ---------- Points de vue ----------
  function vue(x, direct = false) {
    if (!x) return;
    vueId = x.id || ''; v.flat = Boolean(x.flat);
    const a = { yaw: x.yaw, pitch: x.pitch, target: [...x.target], width: x.width, height: x.height, zoom: 1 };
    if (direct || calme()) { vol = null; Object.assign(v, a, { pan: [0, 0] }); }
    else { const tour = Math.PI * 2, d = ((a.yaw - v.yaw) % tour + tour * 1.5) % tour - Math.PI; vol = { t0: performance.now(), de: { ...v, target: [...v.target], pan: [...v.pan] }, a: { ...a, yaw: v.yaw + d } }; }
    demander();
  }
  // Point de vue du moment, déplacement et zoom compris, dans le repère de la scène
  function vueCourante() {
    const ca = Math.cos(v.yaw), sa = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), e = echelle(), dx = -v.pan[0] * l / e, dy = v.pan[1] * h / e, r = (n) => Math.round(n * 1000) / 1000;
    return { yaw: r(Math.atan2(sa, ca)), pitch: r(v.pitch), target: [v.target[0] + ca * dx - sp * sa * dy, v.target[1] + cp * dy, v.target[2] - sa * dx - sp * ca * dy].map(r), width: r(v.width / v.zoom), height: r(v.height / v.zoom), ...(v.flat && { flat: true }) };
  }
  const libre = () => { vol = null; };
  function tourner(dYaw, dPente) { if (v.flat) return; libre(); v.yaw += dYaw; v.pitch = borne(v.pitch + dPente, PENTE); demander(); }
  function zoomer(k, x = l / 2, y = h / 2) { // le point sous le doigt ou le curseur reste en place
    libre();
    const avant = v.zoom; v.zoom = borne(v.zoom * k, ZOOM);
    const f = v.zoom / avant, px = x / l - 0.5, py = y / h - 0.5;
    v.pan = [px - (px - v.pan[0]) * f, py - (py - v.pan[1]) * f]; limiter(); demander();
  }
  function limiter() { const m = 0.6 * v.zoom + 0.2; v.pan = v.pan.map((x) => borne(x, [-m, m])); }
  function deplacer(dx, dy) { libre(); v.pan = [v.pan[0] + dx, v.pan[1] + dy]; limiter(); demander(); }

  // Souris et doigts : un doigt tourne (déplace, vu de dessus), deux doigts déplacent et zooment, majuscule ou clic droit déplacent
  const doigts = new Map();
  const place = (e) => { const r = toile.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const bas = (e) => { toile.setPointerCapture?.(e.pointerId); doigts.set(e.pointerId, { p: place(e), pan: e.button > 0 || e.shiftKey }); };
  const bouge = (e) => {
    const d = doigts.get(e.pointerId);
    if (!d) return;
    const [x, y] = place(e), dx = x - d.p[0], dy = y - d.p[1];
    if (doigts.size === 2) {
      const [, autre] = [...doigts].find(([k]) => k !== e.pointerId), avant = Math.hypot(d.p[0] - autre.p[0], d.p[1] - autre.p[1]), apres = Math.hypot(x - autre.p[0], y - autre.p[1]);
      deplacer(dx / l / 2, dy / h / 2); zoomer(apres / Math.max(1, avant), (x + autre.p[0]) / 2, (y + autre.p[1]) / 2);
    } else if (doigts.size === 1) { if (d.pan || v.flat) deplacer(dx / l, dy / h); else tourner(-dx * 0.009, dy * 0.008); }
    d.p = [x, y];
  };
  const haut = (e) => { doigts.delete(e.pointerId); };
  const molette = (e) => { e.preventDefault(); const [x, y] = place(e); zoomer(Math.exp(-borne(e.deltaY, [-240, 240]) * (e.ctrlKey ? 0.008 : 0.0016)), x, y); };
  const menu = (e) => e.preventDefault();
  const ecoutes = [['pointerdown', bas], ['pointermove', bouge], ['pointerup', haut], ['pointercancel', haut], ['wheel', molette], ['contextmenu', menu]];
  for (const [n, f] of ecoutes) toile.addEventListener(n, f, { passive: false });

  // ---------- Repères ----------
  function projeter(xyz) { a3.set(...versLocal(scene.frame, xyz)).project(camera); return { x: (a3.x + 1) / 2 * l, y: (1 - a3.y) / 2 * h }; }
  const actif = () => modeles[mode === 'scan' || scene.sansAmenagement ? 'scan' : 'amenage'];
  const touches = () => (actif()?.objets || []).filter((o) => o.visible);
  const plein = (x) => x.point.y <= x.object.material.uniforms.uCoupe.value;
  function viser(clientX, clientY) { // surface sous le doigt, dans le repère du scan ; un mur abaissé ou un meuble masqué se traverse
    const r = toile.getBoundingClientRect();
    rayon.near = 0; rayon.far = Infinity; rayon.setFromCamera(souris.set((clientX - r.left) / r.width * 2 - 1, 1 - (clientY - r.top) / r.height * 2), camera);
    const x = rayon.intersectObjects(touches(), false).find(plein);
    return x ? { xyz: versScan(scene.frame, x.point.toArray()) } : null;
  }
  // Élément qui porte le repère : le plus proche, à moins de 60 cm. Retiré de la vue (mur abaissé, meubles devant la caméra), il emporte
  // le repère : un nom ne reste jamais posé sur autre chose que son équipement.
  function porteur(m, xyz) {
    const cle = xyz.join();
    if (m.porteurs.has(cle)) return m.porteurs.get(cle);
    const but = new Vector3(...versLocal(scene.frame, xyz)), p = new Vector3(), proche = new Vector3(), t = new Triangle();
    let mieux = 0.6, objet = null, face = null;
    for (const o of m.objets) {
      const g = o.geometry, s = g.attributes.position, n = g.index ? g.index.count : s.count, i = (k) => (g.index ? g.index.getX(k) : k);
      if (!g.boundingBox) g.computeBoundingBox();
      o.worldToLocal(p.copy(but));
      if (g.boundingBox.distanceToPoint(p) >= mieux) continue;
      for (let k = 0; k + 2 < n; k += 3) { t.a.fromBufferAttribute(s, i(k)); t.b.fromBufferAttribute(s, i(k + 1)); t.c.fromBufferAttribute(s, i(k + 2)); const d = t.closestPointToPoint(p, proche).distanceTo(p); if (d < mieux) { mieux = d; objet = o; face = t.getNormal(new Vector3()).transformDirection(o.matrixWorld); } }
    }
    m.porteurs.set(cle, { objet, face });
    return m.porteurs.get(cle);
  }
  // Caché : son élément est retiré, ou une surface se trouve devant. L'équipement lui-même (à moins de 35 cm) ne compte pas, un mur si.
  function cache(xyz) {
    const m = actif();
    if (!m || m.triangles > RAYONS) return false;
    const o = porteur(m, xyz).objet;
    if (o && (!o.visible || versLocal(scene.frame, xyz)[1] > o.material.uniforms.uCoupe.value)) return true;
    camera.matrix.extractBasis(a3, b3, c3);
    rayon.set(b3.set(...versLocal(scene.frame, xyz)), c3); rayon.near = 0.03; rayon.far = portee;
    return rayon.intersectObjects(touches(), false).some((x) => plein(x) && (x.distance > 0.35 || /^mur-/.test(x.object.userData.groupe || '')));
  }

  // Point de vue sur un repère qui n'en a pas : l'angle du moment s'il s'y voit bien, sinon le plus proche, de préférence face à sa surface
  function cibler(xyz) {
    const de = { yaw: v.yaw, pitch: v.pitch, flat: v.flat }, avant = vueId, y0 = v.flat ? -0.7 : v.yaw, pitch = v.flat ? 0.6 : borne(v.pitch, [0.3, 0.9]);
    vueId = ''; Object.assign(v, { pitch, flat: false });
    const face = actif() && porteur(actif(), xyz).face, penche = !face || Math.hypot(face.x, face.z) < 0.5, angles = [0, 1, -1, 2, -2, 3, -3, 4].map((k) => y0 + k * Math.PI / 4), deFace = (yaw) => penche || Math.abs(face.x * Math.sin(yaw) + face.z * Math.cos(yaw)) > 0.6;
    const vu = (yaw) => { v.yaw = yaw; cadrerCamera(); montrer(); return !cache(xyz); }, angle = angles.filter(deFace).find(vu) ?? angles.find(vu) ?? y0;
    Object.assign(v, de); vueId = avant;
    vue({ id: '', yaw: angle, pitch, target: versLocal(scene.frame, xyz), width: 3.6, height: 3.6 });
  }

  // La fiche ouverte au téléphone prend le bas de la vue : le repère remonte au-dessus
  function degager(xyz, part) { const { y } = projeter(xyz); if (y > part * h) deplacer(0, part * 0.8 - y / h); }

  function detruire() {
    if (mort) return;
    mort = true;
    cancelAnimationFrame(demande); clearTimeout(repos); observateur.disconnect(); doigts.clear();
    for (const [n, f] of ecoutes) toile.removeEventListener(n, f);
    for (const n of Object.keys(modeles)) liberer(n);
    ecran.children[0].geometry.dispose(); creux.dispose(); cible.depthTexture.dispose(); cible.dispose(); rendu.dispose();
    toile.removeEventListener('webglcontextlost', perdu); rendu.forceContextLoss(); toile.remove();
  }
  return { toile, decrire, poser, vue, vueCourante, tourner, zoomer, deplacer, projeter, viser, cache, cibler, degager, detruire, scene: () => scene, pret: (nom) => Boolean(modeles[nom]),
    rendu: (m) => { mode = m; demander(); }, murs: (m) => { murs = m; demander(); }, etats: (e) => { etats = e; eclairer(); },
    memoire: () => ({ ...rendu.info.memory, programmes: rendu.info.programs?.length || 0, modeles: Object.keys(modeles) }) };
}
