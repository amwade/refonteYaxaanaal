<!-- Présences d'un jour ou d'un mois : chiffres clés puis tableau de la maquette. corriger : la colonne d'action est montrée (espace client). -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Etat from '../../ui/Etat.vue';
import Kpi from '../../ui/Kpi.vue';
import Tableau from '../../ui/Tableau.vue';
import { nf } from '../../commun/outils.js';
import { ouvrir } from '../../ui/fenetres.js';
import { TON_ETAT, duree, precisions } from './pointage.js';

const p = defineProps({ p: { type: Object, required: true }, corriger: Boolean });
const recherche = ref('');
const trouve = (r) => { const q = recherche.value.trim().toLowerCase(); return !q || [r.name, r.id, r.department].join(' ').toLowerCase().includes(q); };
const jour = computed(() => p.p.jour), mois = computed(() => p.p.mois), brutes = computed(() => jour.value?.rows || mois.value?.people || []), lignes = computed(() => brutes.value.filter(trouve));
const somme = (k) => mois.value.people.reduce((n, x) => n + x[k], 0);
const chiffres = computed(() => {
  if (jour.value) { const t = jour.value.totals; return [nf(t.present), t.expected ? `${nf(t.expected)} encore ${t.expected > 1 ? 'attendues' : 'attendue'}` : 'Personnes arrivées', nf(t.late), 'Après la tolérance', nf(t.absent), t.excused ? `${nf(t.excused)} ${t.excused > 1 ? 'justifiées' : 'justifiée'} en plus` : 'Sans justification']; }
  return [nf(somme('present')), 'Jours de présence du mois', nf(somme('late')), `${nf(somme('lateMinutes'))} min au total`, nf(somme('absent')), `${nf(somme('excused'))} ${somme('excused') > 1 ? 'justifiées' : 'justifiée'} en plus`];
});
const vide = computed(() => (recherche.value ? 'Aucune personne ne correspond à la recherche.' : jour.value ? 'Aucune personne à pointer ce jour-là.' : 'Aucun pointage ce mois-ci.'));
</script>

<template>
  <Etat v-if="!jour && !mois" :charge="p.p.lecture.charge || !p.p.lecture.erreur" :erreur="p.p.lecture.erreur && `Pointage illisible : ${p.p.lecture.erreur}`" attente="Lecture du pointage…" @essayer="p.p.lecture.recharger()" />
  <template v-else>
    <div class="kpis"><Kpi ico="clock" libelle="Présences" :valeur="chiffres[0]" :detail="chiffres[1]" /><Kpi ico="activity" libelle="Retards" :valeur="chiffres[2]" :detail="chiffres[3]" /><Kpi ico="devices" libelle="Absences" :valeur="chiffres[4]" :detail="chiffres[5]" /></div>
    <Tableau v-if="jour" titre="Présences du jour" :cols="['Identifiant', 'Service', 'Arrivée', 'Départ', 'Horaire prévu', 'Durée', 'État', ...(corriger ? [{ t: 'Action', cache: true }] : [])]" :nombre="lignes.length" :vide="vide"><tr v-for="r in lignes" :key="r.id">
      <td class="sec-nom">{{ r.name }}<small class="small sec-sous">matricule {{ r.id }}</small></td><td class="sec-nom">{{ r.department || '–' }}</td><td>{{ r.arrival || '–' }}</td><td>{{ r.departure || '–' }}</td><td>{{ r.expected || '–' }}</td><td>{{ duree(r.minutes) }}</td>
      <td class="sec-nom" :class="TON_ETAT[r.state]">{{ r.stateLabel }}<small v-if="precisions(r)" class="small sec-sous">{{ precisions(r) }}</small></td><td v-if="corriger" class="droite"><Bouton ico="edit" :aria-label="`Corriger le pointage de ${r.name}`" @click="ouvrir('corriger-pointage', { r })">Corriger</Bouton></td></tr></Tableau>
    <Tableau v-else titre="Présences du mois" :cols="['Identifiant', 'Service', 'Jours présents', 'Absences', 'Justifiées', 'Retards', 'Départs anticipés', 'Départs non pointés', 'Heures']" :nombre="lignes.length" :vide="vide"><tr v-for="r in lignes" :key="r.id">
      <td class="sec-nom">{{ r.name }}<small class="small sec-sous">matricule {{ r.id }}</small></td><td class="sec-nom">{{ r.department || '–' }}</td><td>{{ nf(r.present) }} sur {{ nf(r.workDays) }}</td><td>{{ nf(r.absent) }}</td><td>{{ nf(r.excused) }}</td><td>{{ nf(r.late) }}{{ r.late ? ` · ${nf(r.lateMinutes)} min` : '' }}</td><td>{{ nf(r.early) }}</td><td>{{ nf(r.missingOut) }}</td><td>{{ nf(Math.round(r.minutes / 6) / 10) }} h</td></tr></Tableau>
    <div class="rang espace-haut"><input v-if="brutes.length > 8 || recherche" v-model="recherche" class="champ sec-cherche" type="search" placeholder="Rechercher une personne…" aria-label="Rechercher une personne"><p class="small no-margin"><template v-if="jour?.holiday">Jour férié : {{ jour.holiday }}. </template>{{ jour ? "Arrivée : premier passage accepté du jour. Départ : dernier passage, affiché après la fin de l'horaire." : "Mois compté jusqu'à aujourd'hui. Les heures vont de l'arrivée au départ, pauses comprises." }}</p></div>
  </template>
</template>
