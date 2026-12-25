// Géométrie d'une pièce vue de dessus, sans three.js : sert au plan 2D et au sens des murs.
// Points [x, z] dans le repère du scan (mètres, Y vertical) ; part = { node, kind, min, max, hull } (docs/refonte/CONTRATS.md).
export const MURAUX = new Set(['wall', 'door', 'window', 'opening']);
export const STRUCTURE = new Set([...MURAUX, 'floor', 'ceiling', 'stairs']);
export const LIBELLES = { floor: 'Sol', wall: 'Mur', ceiling: 'Plafond', door: 'Porte', window: 'Fenêtre', opening: 'Passage', sofa: 'Canapé', table: 'Table', chair: 'Chaise', bed: 'Lit', storage: 'Rangement', television: 'Écran', stairs: 'Escalier', fixture: 'Équipement fixe', other: 'Élément du scan' };

export function dansContour([x, z], contour) {
  let dedans = false;
  for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
    const [ax, az] = contour[i], [bx, bz] = contour[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) dedans = !dedans;
  }
  return dedans;
}
// Rectangle le plus serré autour d'une emprise : centre, sens de la longueur (u) et de l'épaisseur (n), dimensions
export function rectangle(hull) {
  let choix = null;
  for (let i = 0; i < hull.length; i++) {
    const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length], l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) continue;
    const u = [(bx - ax) / l, (bz - az) / l], n = [-u[1], u[0]];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of hull) { const a = x * u[0] + z * u[1], b = x * n[0] + z * n[1]; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const aire = (a1 - a0) * (b1 - b0);
    if (choix && aire >= choix.aire - 1e-9) continue;
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2, large = a1 - a0 >= b1 - b0;
    choix = { aire, centre: [ca * u[0] + cb * n[0], ca * u[1] + cb * n[1]], u: large ? u : n, n: large ? n : u, longueur: large ? a1 - a0 : b1 - b0, epaisseur: large ? b1 - b0 : a1 - a0 };
  }
  return choix || { aire: 0, centre: hull[0] || [0, 0], u: [1, 0], n: [0, 1], longueur: 0, epaisseur: 0 };
}
// Côté extérieur d'un mur : vecteur [x, z], ou null pour une cloison (la pièce est des deux côtés)
export function cotes(part, contour, milieu) {
  const r = rectangle(part.hull), d = r.epaisseur / 2 + 0.12;
  if (contour?.length > 2) {
    let plus = 0, moins = 0;
    for (const t of [-0.3, 0, 0.3]) {
      const p = [r.centre[0] + r.u[0] * t * r.longueur, r.centre[1] + r.u[1] * t * r.longueur];
      plus += dansContour([p[0] + r.n[0] * d, p[1] + r.n[1] * d], contour); moins += dansContour([p[0] - r.n[0] * d, p[1] - r.n[1] * d], contour);
    }
    if (plus !== moins) return { r, dehors: plus > moins ? [-r.n[0], -r.n[1]] : r.n };
    if (plus) return { r, dehors: null };
  }
  const sens = (r.centre[0] - milieu[0]) * r.n[0] + (r.centre[1] - milieu[1]) * r.n[1];
  return { r, dehors: sens >= 0 ? r.n : [-r.n[0], -r.n[1]] };
}
// Angle qui met les murs à l'horizontale et à la verticale de l'écran (un scan est rarement droit) : -45° à 45°
export function redresser(parts) {
  let c = 0, s = 0;
  for (const p of parts) if (p.kind === 'wall') { const r = rectangle(p.hull), a = 4 * Math.atan2(r.u[1], r.u[0]); c += r.longueur * Math.cos(a); s += r.longueur * Math.sin(a); }
  return Math.hypot(c, s) < 1e-6 ? 0 : -Math.atan2(s, c) / 4;
}
// Repère du scan → écran vu de dessus, et retour ; même orientation que la vue de dessus en 3D
export const versEcran = ([x, z], a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
export const versScan = ([x, y], a) => [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)];
