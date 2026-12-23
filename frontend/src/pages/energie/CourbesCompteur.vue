<!-- Puissance du compteur dans le temps : 24 heures, 7 jours, ou profil par heure des 30 derniers jours ; tranches de 10 minutes -->
<script setup>
import { computed, ref } from 'vue';
import Courbe from '../../ui/Courbe.vue';
import Etat from '../../ui/Etat.vue';
import Segments from '../../ui/Segments.vue';
import { enc } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { bandesPointe, entier } from './compteur.js';

const p = defineProps({ m: { type: Object, required: true } });
const VUES = [['24', '24 heures'], ['168', '7 jours'], ['profil', 'Profil par heure']];
const vue = ref('24');
const l = useLecture(() => (vue.value === 'profil' ? `/meters/${enc(p.m.id)}/profile?days=30` : `/meters/${enc(p.m.id)}/curve?hours=${vue.value}`), 60000);
const g = computed(() => {
  const v = l.v;
  if (!v) return null;
  const profil = vue.value === 'profil', minuit = new Date().setHours(0, 0, 0, 0);
  const pts = profil ? v.hours.map((h, i) => ({ ts: minuit + i * 3600000, ...h })) : v.points;
  const de = profil ? minuit : v.from, a = profil ? minuit + 23 * 3600000 : v.to;
  return { de, a, series: [{ nom: 'Moyenne', points: pts.map((x) => [x.ts, x.avgKw]), aire: true }, { nom: 'Maximum', points: pts.map((x) => [x.ts, x.maxKw]), tirets: true }],
    bandes: bandesPointe(v.peakStart, v.peakEnd, de, a), lignes: v.subscribedKw ? [{ v: v.subscribedKw, nom: `Puissance souscrite, ${entier(v.subscribedKw)} kW` }] : [] };
});
const sous = computed(() => (vue.value === 'profil' ? 'Moyenne et maximum de chaque heure de la journée, sur les 30 derniers jours' : 'Moyenne et maximum par tranche de 10 minutes'));
</script>

<template>
  <section class="panel espace-haut">
    <div class="panel-head"><div><h2>Puissance dans le temps</h2><span class="small">{{ sous }}</span></div><Segments v-model="vue" :options="VUES" libelle="Période de la courbe" /></div>
    <Etat v-if="!g" nu :charge="l.charge" :erreur="l.erreur" class="graphique-vide" @essayer="l.recharger()" />
    <Courbe v-else v-bind="g" unite="kW" :dec="1" :resume="`Puissance du compteur, ${VUES.find(([k]) => k === vue)[1].toLowerCase()}`">Aucune mesure sur cette période. La courbe se remplit toutes les 10 minutes.</Courbe>
  </section>
</template>
