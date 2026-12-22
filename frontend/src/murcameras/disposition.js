// Disposition du mur, gardée sur le poste : nombre de cases, place des caméras, défilement, images ou vidéo.
export const DISPOSITIONS = [
  [1, 'Une caméra'], [4, '4 caméras'], [6, '6 caméras : une grande et cinq petites'], [9, '9 caméras'], [16, '16 caméras']
];
export const DEFILEMENTS = [0, 10, 30, 60];
const CLE = 'yax.murcam';

export function lireChoix() {
  let v = {};
  try { v = JSON.parse(localStorage.getItem(CLE)) || {}; } catch { /* ancienne valeur ou navigation privée */ }
  return {
    cases: DISPOSITIONS.some(([n]) => n === v.cases) ? v.cases : 4,
    ordre: Array.isArray(v.ordre) ? v.ordre.filter((x) => typeof x === 'string') : [],
    defilement: DEFILEMENTS.includes(v.defilement) ? v.defilement : 0,
    mode: v.mode === 'snap' ? 'snap' : 'live',
    site: typeof v.site === 'string' ? v.site : ''
  };
}
export function garderChoix(c) {
  try { localStorage.setItem(CLE, JSON.stringify(c)); } catch { /* navigation privée */ }
}

// Ordre choisi d'abord, puis les caméras ajoutées depuis ; les caméras retirées disparaissent
export function ranger(cameras, ordre) {
  const par = new Map(cameras.map((c) => [c.id, c]));
  const places = [...new Set(ordre)].filter((id) => par.has(id));
  return [...places.map((id) => par.get(id)), ...cameras.filter((c) => !places.includes(c.id))];
}
// Échange de deux caméras : aucune n'apparaît deux fois
export function echanger(ids, a, b) {
  const liste = [...ids], i = liste.indexOf(a), j = liste.indexOf(b);
  if (i >= 0 && j >= 0) [liste[i], liste[j]] = [liste[j], liste[i]];
  return liste;
}
