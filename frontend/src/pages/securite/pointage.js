// Pointage : jour ou mois affiché, lu sur la passerelle (gestionnaire), et textes d'une ligne
import { computed, reactive } from 'vue';
import { nf } from '../../commun/outils.js';
import { useLecture } from '../../etat/lecture.js';

export const isoJour = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const duree = (m) => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : '–');
export const TON_ETAT = { late: 'warn', absent: 'bad' };
export const precisions = (r) => [r.late && `${nf(r.late)} min de retard`, r.early && `parti ${nf(r.early)} min avant`, r.missingOut && 'départ non pointé', r.reasonLabel && `${r.reasonLabel}${r.note ? ` : ${r.note}` : ''}`, r.corrected && 'corrigé'].filter(Boolean).join(' · ');
export const MOTIFS = [['oubli', 'Oubli de pointage'], ['conge', 'Congé'], ['mission', 'Mission'], ['maladie', 'Maladie'], ['permission', 'Permission'], ['autre', 'Autre']];

// permis : fonction ; tant qu'elle est fausse, rien de nominatif n'est demandé
export function usePointage(permis = () => true) {
  const c = reactive({ vue: 'jour', date: isoJour(), mois: isoJour().slice(0, 7) });
  const lecture = useLecture(() => (!permis() ? '' : c.vue === 'jour' ? c.date && `/access/attendance?date=${c.date}` : c.mois && `/access/attendance/month?ym=${c.mois}`), 15000);
  return reactive({ c, lecture, jour: computed(() => (c.vue === 'jour' && lecture.v?.date === c.date ? lecture.v : null)), mois: computed(() => (c.vue === 'mois' && lecture.v?.month === c.mois ? lecture.v : null)) });
}
