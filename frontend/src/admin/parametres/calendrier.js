// Jours fériés et périodes particulières du site réglé.
import { reactive } from 'vue';
import { refresh } from '../etat.js';
import { lsSetCal } from './sites-locaux.js';

export const CAL = reactive({ year: null, sug: null, version: 0 });
export const anneeCourante = () => { const d = new Date(); return d.getMonth() >= 10 ? d.getFullYear() + 1 : d.getFullYear(); }; // nov.-déc. : l'année suivante
export function setCal(v) {
  lsSetCal(v); // site réglé dans Paramètres du site
  CAL.version += 1; // les jours fériés proposés sont à relire
  refresh(); // prochaines actions des équipements
}
