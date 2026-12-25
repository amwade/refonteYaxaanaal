// Noms des repères sur la vue 3D et le plan : deux noms ne se recouvrent jamais. À droite ou à gauche du numéro, sinon le numéro seul
// (le même que dans la liste) ; le nom revient au survol, au clavier et quand le repère est choisi.
export function creerEtiquettes() {
  const tailles = new Map();
  function mesure(id, b) { // relue quand le texte change
    const n = b.querySelector('.jumeau-nom'), t = n.textContent, m = tailles.get(id);
    if (m?.t === t && m.l) return m;
    tailles.set(id, { t, l: n.offsetWidth, h: n.offsetHeight });
    return tailles.get(id);
  }
  // vus : { id, b: élément du repère, x, y: pixels, choisi }
  function ranger(largeur, vus) {
    const pris = vus.map((r) => ({ id: r.id, x0: r.x - 15, x1: r.x + 15, y0: r.y - 15, y1: r.y + 15 }));
    for (const r of [...vus].sort((a, c) => Number(c.choisi) - Number(a.choisi))) {
      const { l, h } = mesure(r.id, r.b), cadre = (c) => ({ id: r.id, x0: c === 'gauche' ? r.x - 18 - l : r.x + 18, x1: c === 'gauche' ? r.x - 18 : r.x + 18 + l, y0: r.y - 20, y1: r.y - 20 + h });
      const libre = (q) => q.x0 > 2 && q.x1 < largeur - 2 && !pris.some((o) => o.id !== r.id && q.x0 < o.x1 && q.x1 > o.x0 && q.y0 < o.y1 && q.y1 > o.y0);
      const d = r.b.dataset.nom, un = d === 'gauche' || d === 'droite' ? d : r.x > largeur * 0.62 ? 'gauche' : 'droite'; // le côté pris est gardé tant qu'il convient
      const cote = [un, un === 'gauche' ? 'droite' : 'gauche'].find((c) => libre(cadre(c))) || (r.choisi ? un : 'aucun');
      if (d !== cote) r.b.dataset.nom = cote;
      if (cote !== 'aucun') pris.push(cadre(cote));
    }
  }
  return { ranger, oublier: (id) => (id === undefined ? tailles.clear() : tailles.delete(id)) };
}
