'use strict';
// Géométrie plane du jumeau numérique : contour d'un sol, enveloppe d'un meuble, découpe en triangles. Points [x, z] en mètres.

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
// Aire signée : positive si le contour tourne de l'axe x vers l'axe z
function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
const triangleArea = (a, b, c) => Math.abs(cross(a, b, c)) / 2;

// Enveloppe convexe (chaîne monotone d'Andrew)
function convexHull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((x, i, t) => !i || x[0] !== t[i - 1][0] || x[1] !== t[i - 1][1]);
  if (p.length < 3) return p;
  const half = (list) => {
    const h = [];
    for (const q of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 1e-12) h.pop(); h.push(q); }
    h.pop();
    return h;
  };
  return [...half(p), ...half([...p].reverse())];
}
// Contour allégé : le sommet qui change le moins la surface part le premier
function simplify(poly, max) {
  const p = [...poly];
  while (p.length > max) {
    let best = 0, least = Infinity;
    for (let i = 0; i < p.length; i++) { const a = triangleArea(p[(i + p.length - 1) % p.length], p[i], p[(i + 1) % p.length]); if (a < least) { least = a; best = i; } }
    p.splice(best, 1);
  }
  return p;
}

// Contour d'une surface : les arêtes portées par un seul triangle, mises bout à bout. null si elles ne forment pas une seule boucle.
// Reste juste quand les triangles se chevauchent (éventail tracé dans un contour concave) : ses diagonales servent toujours deux fois.
function boundaryLoop(triangles) {
  const uses = new Map();
  for (const t of triangles) {
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      if (a === b) return null;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      uses.set(key, (uses.get(key) || 0) + 1);
    }
  }
  const next = new Map();
  for (const [key, n] of uses) {
    if (n > 2) return null;
    if (n !== 1) continue;
    const [a, b] = key.split('|').map(Number);
    for (const [x, y] of [[a, b], [b, a]]) { if (!next.has(x)) next.set(x, []); next.get(x).push(y); }
  }
  if (next.size < 3 || [...next.values()].some((v) => v.length !== 2)) return null;
  const start = next.keys().next().value, loop = [start];
  let prev = start, cur = next.get(start)[0];
  while (cur !== start) {
    loop.push(cur);
    const [x, y] = next.get(cur), to = x === prev ? y : x;
    prev = cur; cur = to;
    if (loop.length > next.size) return null;
  }
  return loop.length === next.size ? loop : null;
}

// Deux côtés non voisins se coupent-ils ? Un contour croisé n'a pas de surface bien définie : on ne le corrige pas.
function isSimple(poly) {
  const n = poly.length, seg = (i) => [poly[i], poly[(i + 1) % n]];
  const on = (a, b, p) => Math.abs(cross(a, b, p)) < 1e-9 && Math.min(a[0], b[0]) - 1e-9 <= p[0] && p[0] <= Math.max(a[0], b[0]) + 1e-9 && Math.min(a[1], b[1]) - 1e-9 <= p[1] && p[1] <= Math.max(a[1], b[1]) + 1e-9;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      const [a, b] = seg(i), [c, d] = seg(j);
      const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && Math.min(Math.abs(d1), Math.abs(d2), Math.abs(d3), Math.abs(d4)) > 1e-12) return false;
      if (on(c, d, a) || on(c, d, b) || on(a, b, c) || on(a, b, d)) return false;
    }
  }
  return true;
}

const inside = (p, a, b, c) => cross(a, b, p) >= -1e-12 && cross(b, c, p) >= -1e-12 && cross(c, a, p) >= -1e-12;
// Découpe d'un contour simple, concave ou non, en triangles qui ne se chevauchent pas (oreilles). Rend des indices dans poly,
// tournés dans le sens du contour ; null si la découpe n'aboutit pas.
function earClip(poly) {
  const flip = signedArea(poly) < 0;
  let ring = poly.map((_, i) => i);
  if (flip) ring.reverse();
  const out = [];
  while (ring.length > 3) {
    let best = -1, score = 0;
    for (let i = 0; i < ring.length; i++) {
      const ia = ring[(i + ring.length - 1) % ring.length], ib = ring[i], ic = ring[(i + 1) % ring.length], a = poly[ia], b = poly[ib], c = poly[ic];
      const area = cross(a, b, c);
      if (area <= 1e-10) continue; // angle rentrant ou plat
      if (ring.some((k) => k !== ia && k !== ib && k !== ic && inside(poly[k], a, b, c))) continue;
      const len = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
      const s = area / (len * len); // le triangle le moins effilé d'abord
      if (s > score) { score = s; best = i; }
    }
    if (best < 0) return null;
    const n = ring.length;
    out.push([ring[(best + n - 1) % n], ring[best], ring[(best + 1) % n]]);
    ring = ring.filter((_, i) => i !== best);
  }
  if (cross(poly[ring[0]], poly[ring[1]], poly[ring[2]]) > 1e-10) out.push([...ring]);
  return flip ? out.map(([a, b, c]) => [a, c, b]) : out;
}

module.exports = { signedArea, triangleArea, convexHull, simplify, boundaryLoop, isSimple, earClip };
