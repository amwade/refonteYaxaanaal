<!-- Mesures du compteur dans le temps : 24 heures, 7 jours (tranches de 10 minutes) ou profil par heure des 30 derniers jours.
     Triphasé : total, puis L1, L2 et L3 en puissance, tension et courant. Monophasé : la phase unique. Le détail par phase n'existe
     que depuis qu'il est enregistré : avant, rien n'est tracé. -->
<script setup>
import { computed, ref } from 'vue';
import Courbe from '../../ui/Courbe.vue';
import Etat from '../../ui/Etat.vue';
import Segments from '../../ui/Segments.vue';
import Tableau from '../../ui/Tableau.vue';
import { enc } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { nf } from '../../commun/outils.js';
import { bandesPointe, entier } from './compteur.js';

const p = defineProps({ m: { type: Object, required: true } });
const VUES = [['24', '24 heures'], ['168', '7 jours'], ['profil', 'Profil par heure']];
const MESURES = { total: ['Puissance', 'kW', 1], kw: ['Puissance par phase', 'kW', 2], v: ['Tension', 'V', 1], a: ['Courant', 'A', 1] };
const vue = ref('24'), choix = ref('total');
const trois = computed(() => (p.m.phaseCount ?? 3) === 3);
const noms = computed(() => (trois.value ? ['L1', 'L2', 'L3'] : ['L']));
// Monophasé : la puissance de la phase est celle du total. Profil par heure : le total seulement.
const mesures = computed(() => (vue.value === 'profil' ? ['total'] : ['total', ...(trois.value ? ['kw'] : []), 'v', 'a']));
const mesure = computed(() => (mesures.value.includes(choix.value) ? choix.value : 'total'));

const l = useLecture(() => (vue.value === 'profil' ? `/meters/${enc(p.m.id)}/profile?days=30` : `/meters/${enc(p.m.id)}/curve?hours=${vue.value}`), 60000);
const parPhase = computed(() => mesure.value !== 'total');
const courbes = computed(() => (l.v?.points && parPhase.value ? noms.value.map((nom, i) => ({ nom: trois.value ? nom : 'Phase L', couleur: `var(--phase-${i})`, points: l.v.points.map((x) => [x.ts, x.phases?.length === noms.value.length ? x.phases[i][mesure.value] : null]) })) : []));
const g = computed(() => {
  const v = l.v;
  if (!v) return null;
  if (parPhase.value) return { de: v.from, a: v.to, series: courbes.value, min: mesure.value === 'v' ? null : 0, bandes: bandesPointe(v.peakStart, v.peakEnd, v.from, v.to) };
  const profil = vue.value === 'profil', minuit = new Date().setHours(0, 0, 0, 0);
  const pts = profil ? v.hours.map((h, i) => ({ ts: minuit + i * 3600000, ...h })) : v.points;
  const de = profil ? minuit : v.from, a = profil ? minuit + 23 * 3600000 : v.to;
  return { de, a, series: [{ nom: 'Moyenne', points: pts.map((x) => [x.ts, x.avgKw]), aire: true }, { nom: 'Maximum', points: pts.map((x) => [x.ts, x.maxKw]), tirets: true }],
    bandes: bandesPointe(v.peakStart, v.peakEnd, de, a), lignes: v.subscribedKw ? [{ v: v.subscribedKw, nom: `Puissance souscrite, ${entier(v.subscribedKw)} kW` }] : [] };
});
const unite = computed(() => MESURES[mesure.value][1]), dec = computed(() => MESURES[mesure.value][2]);
// Chaque phase sur la période affichée, d'après les moyennes de 10 minutes
const lignes = computed(() => courbes.value.map((s) => { const v = s.points.map((x) => x[1]).filter((x) => x != null), u = (x) => `${nf(x, dec.value)} ${unite.value}`; return v.length ? [s.nom, u(v.reduce((a, b) => a + b, 0) / v.length), u(Math.min(...v)), u(Math.max(...v))] : null; }).filter(Boolean));
const debut = computed(() => (parPhase.value ? l.v?.points.find((x) => x.phases?.length === noms.value.length)?.ts : null));
// Mesures du total plus anciennes que le détail par phase : dit, pour que le début vide de la courbe ne passe pas pour une panne
const depuis = computed(() => (debut.value && l.v.points.some((x) => x.ts < debut.value && x.avgKw != null) ? `Détail par phase enregistré depuis le ${new Date(debut.value).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : ''));
const sous = computed(() => (vue.value === 'profil' ? 'Moyenne et maximum de chaque heure de la journée, sur les 30 derniers jours' : parPhase.value ? `${trois.value ? 'Triphasé, une courbe par phase' : 'Monophasé, phase unique'} : moyenne par tranche de 10 minutes` : 'Moyenne et maximum par tranche de 10 minutes'));
const vide = computed(() => (parPhase.value && l.v?.points?.some((x) => x.avgKw != null) ? 'Pas encore de détail par phase sur cette période : il s\'enregistre depuis la mise à jour, toutes les 10 minutes.' : 'Aucune mesure sur cette période. La courbe se remplit toutes les 10 minutes.'));
</script>

<template>
  <section class="panel espace-haut courbes-compteur">
    <div class="panel-head"><div><h2>{{ MESURES[mesure][0] }} dans le temps</h2><span class="small">{{ sous }}</span></div><Segments v-model="vue" :options="VUES" libelle="Période de la courbe" /></div>
    <Segments v-if="mesures.length > 1" class="courbes-mesure" :model-value="mesure" :options="mesures.map((k) => [k, MESURES[k][0]])" libelle="Mesure de la courbe" @update:model-value="(k) => (choix = k)" />
    <Etat v-if="!g" nu :charge="l.charge" :erreur="l.erreur" class="graphique-vide" @essayer="l.recharger()" />
    <template v-else><Courbe v-bind="g" :unite="unite" :dec="dec" :resume="`${MESURES[mesure][0]} du compteur, ${VUES.find(([k]) => k === vue)[1].toLowerCase()}`">{{ vide }}</Courbe>
      <p v-if="depuis" class="small">{{ depuis }}</p>
      <Tableau v-if="lignes.length" nu titre="Chaque phase sur la période" :cols="['Phase', { t: 'Moyenne', droite: true }, { t: 'Minimum', droite: true }, { t: 'Maximum', droite: true }]" :nombre="lignes.length"><tr v-for="x in lignes" :key="x[0]"><td>{{ x[0] }}</td><td v-for="(v, i) in x.slice(1)" :key="i" class="droite">{{ v }}</td></tr></Tableau></template>
  </section>
</template>
