// Historique d'un équipement ou d'un capteur, mis en tranches régulières pour ui/Courbe.vue : une tranche sans mesure coupe le trait.
import { S } from '../../etat/magasin.js';
import { horsHoraires } from '../../etat/site.js';

const HEURE = 3600000;
export const pasReleve = () => (S.cfg.bucketMinutes || 5) * 60000;
// champs : { nom: 'moyenne' | 'somme' } ; rend { de, a, pas, n, points: { nom: [[ts, valeur|null]] } }
export function tranches(liste, heures, pas, champs) {
  const fin = Math.floor(Date.now() / pas) * pas, debut = fin - Math.ceil((heures * HEURE) / pas) * pas + pas, m = new Map();
  for (const r of liste || []) {
    if (r.ts < debut) continue;
    const t = Math.floor(r.ts / pas) * pas;
    if (!m.has(t)) m.set(t, []);
    m.get(t).push(r);
  }
  const points = {};
  for (const [nom, facon] of Object.entries(champs)) {
    points[nom] = [];
    for (let t = debut; t <= fin; t += pas) {
      const vs = (m.get(t) || []).map((r) => r[nom]).filter((v) => v != null), total = vs.reduce((a, b) => a + b, 0);
      points[nom].push([t, vs.length ? (facon === 'somme' ? total : total / vs.length) : null]);
    }
  }
  return { de: debut, a: fin + pas, pas, n: m.size, points };
}
// Périodes hors des horaires du site, pour les bandes de la courbe
export function bandesHors(de, a) {
  const pas = pasReleve(), out = [];
  let debut = null;
  for (let t = de; t < a; t += pas) {
    const hors = horsHoraires(t + pas / 2);
    if (hors && debut === null) debut = t;
    if (!hors && debut !== null) { out.push({ de: debut, a: t, titre: 'Hors horaires' }); debut = null; }
  }
  if (debut !== null) out.push({ de: debut, a, titre: 'Hors horaires' });
  return out;
}
