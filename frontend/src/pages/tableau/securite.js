// Chiffre clé « Sécurité » : état des partitions, puis celui des terminaux d'accès. Sans centrale, on le dit.
import { computed, reactive } from 'vue';
import { nf, plural } from '../../commun/outils.js';
import { centrales, rafraichirCentrales } from '../../etat/donnees.js';
import { useLecture, useSondage } from '../../etat/lecture.js';
import { surSite } from '../../etat/site.js';

export function useSecurite() {
  useSondage(rafraichirCentrales, 2000, { immediat: false });
  const acces = useLecture('/access', 5000);
  return reactive({
    etat: computed(() => {
      const parties = centrales.value.flatMap((c) => c.subsystems || []);
      if (!centrales.value.length) return 'Aucune centrale';
      if (parties.some((s) => s.alarm)) return 'Alarme';
      if (!parties.length) return 'Inconnue';
      const armees = parties.filter((s) => s.arming && s.arming !== 'disarm').length;
      return armees === parties.length ? 'Armée' : armees ? 'Armée en partie' : 'Désarmée';
    }),
    acces: computed(() => {
      const t = (acces.v?.terminals || []).filter(surSite), ouvertes = t.reduce((n, x) => n + (x.holdOpen?.length || 0), 0);
      if (!t.length) return "Aucun terminal d'accès";
      if (ouvertes) return `${nf(ouvertes)} ${plural(ouvertes, 'porte')} ${plural(ouvertes, 'maintenue')} ${plural(ouvertes, 'ouverte')}`;
      const ko = t.filter((x) => x.online === false).length;
      return ko ? `${nf(ko)} ${plural(ko, 'terminal', 'terminaux')} hors ligne` : 'Accès verrouillé';
    })
  });
}
