<!-- Recharges d'un compteur Woyofal : historique, conseil d'achat, achats du mois face aux seuils, mois précédents -->
<script setup>
import { computed, ref } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import AchatsWoyofal from '../../blocs/AchatsWoyofal.vue';
import { cap1, nf } from '../../commun/outils.js';
import { del, enc } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { avecSite, monnaie } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import { jourHeure, nomMois, signe } from './textes.js';

const p = defineProps({ v: { type: Object, required: true }, resume: { type: Object, default: null } });
const emit = defineEmits(['change']);
const f1 = (x) => nf(x, 1), jours = (x) => `${nf(x, x % 1 ? 1 : 0)} ${x >= 2 ? 'jours' : 'jour'}`;
const lignes = computed(() => p.v.month.recharges.slice().sort((a, b) => b.at - a.at));
const ecart = computed(() => lignes.value.some((r) => r.gap != null && Math.abs(r.gap) > 0.5));
const conseil = computed(() => {
  const a = p.v.advice, l = [];
  if (!a) return l;
  if (a.daily != null) {
    l.push(`Consommation moyenne : ${f1(a.daily)} kWh par jour (${jours(a.dailyDays)}, ${a.source === 'compteur' ? 'compteur principal' : 'équipements suivis'}).`);
    if (a.balance) l.push(`Crédit estimé : ${f1(a.balance.kwh)} kWh, soit environ ${jours(a.creditDays)}.`);
    if (a.minimum?.kwh > 0) l.push(`Pour tenir jusqu'au 1er du mois prochain avec ${jours(a.marginDays)} de marge : au moins ${nf(a.minimum.amount)} ${monnaie.value} (environ ${f1(a.minimum.kwh)} kWh).`);
    else if (a.balance) l.push("Le crédit suffit jusqu'au 1er du mois prochain avec la marge choisie : rien à acheter pour l'instant.");
    if (a.kind === 'defer') l.push(`Fin de mois et achats déjà en tranche 2 : achetez seulement le minimum maintenant et le reste (environ ${f1(a.defer.usualKwh)} kWh par recharge d'habitude) après le 1er. Économie estimée : ${nf(a.defer.saving)} ${monnaie.value}, tant que vos achats du mois prochain restent sous ${nf(p.v.category.limits[0])} kWh (place prévue : ${f1(a.defer.nextRoomKwh)} kWh).`);
    if (a.untilTranche) l.push(`Il reste ${f1(a.untilTranche.kwh)} kWh avant la tranche 2 : ${nf(a.untilTranche.amount)} ${monnaie.value} pour les atteindre.`);
  }
  return [...l, ...a.notes];
});
const retrait = ref('');
async function retirer(r) {
  retrait.value = r.id;
  try { emit('change', await del(avecSite(`/recharges/${enc(r.id)}`))); relire('/recharges/summary'); toast('Recharge retirée'); } catch (e) { toast(e.message); } finally { retrait.value = ''; }
}
</script>

<template>
  <SectionTitre titre="Historique des recharges" />
  <Tableau titre="Recharges du mois" :cols="['Date', `Montant (${monnaie})`, 'Énergie créditée', 'Écart avec le calcul', ...(droits.gerer ? [{ t: 'Actions', cache: true }] : [])]" :nombre="lignes.length" vide="Aucune recharge enregistrée ce mois-ci.">
    <tr v-for="r in lignes" :key="r.id"><td>{{ jourHeure(r.at) }}</td><td>{{ nf(r.amount) }}</td><td>{{ nf(r.kwh, 2) }} kWh <span class="muted">{{ r.ticket ? 'ticket' : 'calculée' }}</span></td><td>{{ r.gap == null ? '–' : `${signe(r.gap, 2)} kWh` }}</td>
      <td v-if="droits.gerer" class="droite"><BoutonConfirme ico="trash" question="Confirmer le retrait" :occupe="retrait === r.id" @confirme="retirer(r)">Retirer</BoutonConfirme></td></tr>
  </Tableau>
  <p v-if="ecart" class="small">Un écart régulier avec le ticket vient d'un prélèvement différent : l'administrateur peut ajuster la redevance et la taxe dans la grille tarifaire.</p>
  <div class="dash-grid espace-haut">
    <Panneau titre="Combien acheter" sous="D'après la consommation mesurée. Le crédit réel se lit sur le compteur avec le code 801."><ul class="conseils small"><li v-for="t in conseil" :key="t">{{ t }}</li></ul></Panneau>
    <AchatsWoyofal v-if="resume" :r="resume" />
  </div>
  <template v-if="v.history.length"><SectionTitre titre="Mois précédents" />
    <Tableau :cols="['Mois', 'Recharges', `Montant (${monnaie})`, 'Énergie', 'Tranche atteinte']" :lignes="v.history.map((h) => [cap1(nomMois(h.ym)), nf(h.recharges), nf(h.amount), `${f1(h.kwh)} kWh`, `${h.tranche} sur 3`])" /></template>
</template>
