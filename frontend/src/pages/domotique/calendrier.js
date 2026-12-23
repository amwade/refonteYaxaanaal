// Calendrier du site affiché : année choisie, jours fériés et ramadan proposés, écritures.
import { computed, ref } from 'vue';
import { rafraichir } from '../../etat/donnees.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { avecSite, poserCalendrier, siteId } from '../../etat/site.js';

// Novembre et décembre : l'année suivante, c'est elle qu'on prépare
export const annee = ref((() => { const d = new Date(); return d.getMonth() >= 10 ? d.getFullYear() + 1 : d.getFullYear(); })());
export function useProposes() {
  const l = useLecture(() => avecSite(`/calendar/suggest?year=${annee.value}`), 0);
  return { lecture: l, proposes: computed(() => (l.v?.year === annee.value ? l.v : null)) };
}
// Réponse d'une écriture : rangée dans le site, jours proposés et prochaines actions relus
export async function poser(v, id = siteId.value) { poserCalendrier(v, id); await Promise.all([relire('/calendar/suggest'), rafraichir()]); }
