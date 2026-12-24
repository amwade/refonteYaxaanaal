<!-- Horaires et plannings (page schedules) : tableau des plannings ; dessous, horaires du site, jours fériés, périodes particulières -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Tableau from '../../ui/Tableau.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { hhmm } from '../../commun/outils.js';
import { S, equipements } from '../../etat/donnees.js';
import { lieuCourt, parLieu } from '../../etat/equipements.js';
import HorairesSite from './HorairesSite.vue';
import JoursFeries from './JoursFeries.vue';
import Periodes from './Periodes.vue';
import { copieModule, minuterie, planArret, planRegle, planSuite } from './textes.js';

const lignes = computed(() => [...equipements.value].sort(parLieu).flatMap((d) => [
  d.planning && { cle: `${d.id}p`, d, nom: planRegle(d), arret: planArret(d), suite: [planSuite(d) && `Prochaine action : ${planSuite(d)}`, copieModule(d).court].filter(Boolean).join(' · '), fen: 'planning' },
  d.autoOffAt && { cle: `${d.id}q`, d, nom: 'Arrêt quotidien', arret: d.autoOffAt, suite: !d.planning && planSuite(d) ? `Prochaine action : ${planSuite(d)}` : '', fen: 'arret-equipement' },
  minuterie(d) && { cle: `${d.id}m`, d, nom: 'Minuterie', arret: hhmm(minuterie(d)), suite: 'Une seule fois', fen: 'arret-equipement' }
].filter(Boolean)));
const vide = computed(() => (!S.lu ? 'Lecture des plannings…' : 'Aucun planning. « Nouveau planning » programme l\'arrêt d\'un équipement.'));
</script>

<template>
  <Entete titre="Horaires et plannings" sous="Programmez les arrêts des équipements."><Bouton ico="plus" primaire @click="ouvrir('planning')">Nouveau planning</Bouton></Entete>
  <Tableau :cols="['Planning', 'Heure d’arrêt', 'Équipement']" :nombre="lignes.length" :vide="vide" titre="Plannings des équipements">
    <tr v-for="l in lignes" :key="l.cle"><td><button type="button" class="nom-lien" :aria-label="`${l.nom}, ${l.d.name} : modifier`" @click="ouvrir(l.fen, { id: l.d.id })">{{ l.nom }}</button></td><td>{{ l.arret }}<small v-if="l.suite" class="small dom-suite">{{ l.suite }}</small></td><td>{{ l.d.name }}<small v-if="lieuCourt(l.d)" class="small dom-suite">{{ lieuCourt(l.d) }}</small></td></tr>
  </Tableau>
  <HorairesSite class="espace-haut" />
  <div class="security-grid espace-haut"><JoursFeries /><Periodes /></div>
</template>
