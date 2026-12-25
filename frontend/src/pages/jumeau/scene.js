// Règles d'une scène de jumeau numérique (format « yaxaanaal-scene » 1, décrit dans docs/refonte/CONTRATS.md), sans three.js : repères
// de coordonnées, groupes visibles selon la vue et les murs, cadrage. Une pièce de plus est une scène de plus, jamais un composant de plus.
import { MURAUX, cotes, dansContour, redresser, rectangle } from './plan.js';

const arrondi = (v, n = 1000) => Math.round(v * n) / n;

// ---------- Repère du scan (celui des fichiers et de la base) et repère local de la scène : mètres, Y vertical dans les deux ----------
export function versLocal(frame, [x, y, z]) {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw), a = x - frame.origin[0], b = z - frame.origin[2];
  return [a * c + b * s, y - frame.origin[1], b * c - a * s];
}
export function versScan(frame, [x, y, z]) {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return [x * c - z * s + frame.origin[0], y + frame.origin[1], x * s + z * c + frame.origin[2]].map((v) => arrondi(v));
}

// ---------- Groupes visibles ----------
// o : { view, walls: auto | entiers | bas, yaw, flat, mode: amenage | structure }
export function groupesVisibles(scene, o) {
  const sa = Math.sin(o.yaw), ca = Math.cos(o.yaw), par = new Map(scene.groups.map((g) => [g.id, g])), vus = new Map();
  const face = (g) => (g.cut?.facing || []).some((conditions) => conditions.every(([x, z, seuil]) => x * sa + z * ca > seuil));
  const coupe = (id) => {
    if (vus.has(id)) return vus.get(id);
    const g = par.get(id);
    if (!g) return false;
    vus.set(id, false); // une règle qui se mord la queue ne tourne pas sans fin
    let c;
    if (g.instead) c = !coupe(g.instead);
    else {
      const auto = o.walls === 'auto' && ((g.cut?.views || []).includes(o.view) || (!o.flat && face(g)));
      c = (g.wall ? o.flat || o.walls === 'bas' || auto : auto) || (g.flat === false && o.flat) || Boolean(g.with && coupe(g.with));
    }
    vus.set(id, c);
    return c;
  };
  return new Set(scene.groups.filter((g) => !coupe(g.id) && (o.mode !== 'structure' || g.structure)).map((g) => g.id));
}

// ---------- Cadrage ----------
// Vue orthographique : yaw (autour de Y), pitch (0 : de face, π/2 : de dessus), point visé, largeur et hauteur montrées en mètres
export function cadrer(points, yaw, pitch, marge = 0.88) {
  const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y, z] of points) { const u = ca * x - sa * z, v = cp * y - sp * (sa * x + ca * z); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { yaw, pitch, target: [cx * ca - cy * sp * sa, cy * cp, -cx * sa - cy * sp * ca], width: Math.max(0.5, (x1 - x0) / marge), height: Math.max(0.5, (y1 - y0) / marge) };
}
export const vuesSansScene = [['ensemble', 'Ensemble'], ['dessus', 'Vue de dessus']];

// Scan reçu sans scène : les mêmes règles sont tirées de ses éléments nommés (murs abaissés devant la vue, ensemble et dessus)
export function sceneDuScan(model) {
  const yaw = -redresser(model.parts), contour = model.floor?.contour, { min, max } = model.bounds, milieu = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
  const frame = { origin: [milieu[0], model.floor?.level ?? min[1], milieu[1]], yaw }, c = Math.cos(yaw), s = Math.sin(yaw), tourne = ([x, z]) => [x * c + z * s, z * c - x * s];
  const groups = [], scanWalls = {}, interieur = (r, n) => !contour?.length || dansContour([r.centre[0] + n[0] * 0.3, r.centre[1] + n[1] * 0.3], contour);
  for (const p of model.parts) {
    if (!MURAUX.has(p.kind) && p.kind !== 'ceiling') continue;
    const id = `mur-${p.node}`; let facing = [];
    if (p.kind !== 'ceiling' && p.hull.length > 1) {
      const { r, dehors } = cotes(p, contour, milieu), [nx, nz] = tourne(dehors || rectangle(p.hull).n);
      // Mur extérieur : abaissé quand il se trouve entre la vue et la pièce. Cloison : laissée, la pièce est des deux côtés.
      if (dehors || !interieur(r, r.n)) facing = [[[arrondi(nx), arrondi(nz), 0.05]]];
    }
    groups.push({ id, wall: true, structure: true, cut: p.kind === 'ceiling' ? { facing: [[[0, 0, -1]]] } : { facing } });
    scanWalls[id] = [p.node];
  }
  const coins = (contour?.length > 2 ? contour : [[min[0], min[2]], [max[0], min[2]], [max[0], max[2]], [min[0], max[2]]]).flatMap(([x, z]) => [min[1], max[1]].map((y) => versLocal(frame, [x, y, z])));
  const vue = (id, label, y, pitch, flat) => ({ id, label, ...cadrer(coins, y, pitch), ...(flat && { flat }) });
  return { frame, groups, scanWalls, contacts: [], states: [], sansAmenagement: true, floor: null, light: { ambient: 1, rise: 0, spec: 0, axes: [], sources: [], bands: [] },
    views: [vue('ensemble', 'Ensemble', -0.7, 0.85), vue('dessus', 'Vue de dessus', 0, Math.PI / 2, true)] };
}

// Éclairage du rendu quand l'état de la lampe n'est pas connu : celui de la scène, tel qu'enregistré. Ce n'est jamais une mesure.
export const puissanceSource = (source, etats) => { const e = source.mark && etats?.[source.mark]; return !e || e.on == null ? 1 : e.on ? (e.level == null ? 1 : Math.max(0.15, e.level / 100)) : 0; };
