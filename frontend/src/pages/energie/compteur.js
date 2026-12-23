// Compteur principal : textes communs aux pages Énergie
import { hhmm, hm, nf } from '../../commun/outils.js';

export const kw = (x, u = true) => (x == null ? '–' : `${nf(x, 1)}${u ? ' kW' : ''}`);
export const entier = (x) => nf(x, x % 1 ? 1 : 0); // puissance souscrite, seuils : la décimale seulement si elle existe
export const kwh = (x) => (x == null ? '–' : `${nf(x, x < 100 ? 2 : 0)} kWh`);
export const dateHeure = (ts) => `${new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} à ${hhmm(ts)}`;
export const heure = (s) => s.replace(':', ' h ').replace(/ h 00$/, ' h'); // « 19:00 » → « 19 h »

export function enPointe(c, ts = Date.now()) {
  const d = new Date(ts), t = d.getHours() * 60 + d.getMinutes(), a = hm(c.peakStart), b = hm(c.peakEnd);
  return a <= b ? t >= a && t < b : t >= a || t < b;
}
// Plages de pointe d'une courbe, de l'instant de à l'instant a (une plage peut passer minuit)
export function bandesPointe(debut, fin, de, a) {
  const out = [], d = new Date(de);
  d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 1);
  for (; d.getTime() < a; d.setDate(d.getDate() + 1)) {
    const x = d.getTime() + hm(debut) * 60000, y = d.getTime() + hm(fin) * 60000 + (hm(fin) <= hm(debut) ? 86400000 : 0);
    if (y > de && x < a) out.push({ de: x, a: y, titre: `Heures de pointe, ${heure(debut)} à ${heure(fin)}` });
  }
  return out;
}
