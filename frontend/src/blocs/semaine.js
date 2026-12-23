// Semaine d'horaires : 7 listes de plages (dimanche = 0), 3 plages au plus par jour. À l'écran, minuit se saisit « 00:00 » ;
// la passerelle attend « 24:00 » pour une fin.
import { DAYS, cap1, hm } from '../commun/outils.js';

export const semaineVide = () => Array.from({ length: 7 }, () => []);
export const pourEditer = (w) => Array.from({ length: 7 }, (_, d) => ((w || [])[d] || []).map(([a, b]) => [a === '24:00' ? '00:00' : a, b === '24:00' ? '00:00' : b]));
export const pourEnvoyer = (w) => w.map((r, d) => r.map(([a, b]) => {
  if (!a || !b) throw new Error(`${cap1(DAYS[d])} : heures de début et de fin requises`);
  return [a, b === '00:00' ? '24:00' : b];
}));
export const lendemain = ([a, b]) => Boolean(a && b && b !== '00:00' && hm(b) <= hm(a));
