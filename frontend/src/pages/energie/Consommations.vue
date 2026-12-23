<!-- Consommations (« energy-consumption » de la maquette) : graphique et répartition de la puissance. Dessous, l'historique des
     équipements suivis et leur puissance dans le temps. -->
<script setup>
import Entete from '../../ui/Entete.vue';
import Graphique from '../../blocs/Graphique.vue';
import { niveau } from '../../etat/session.js';
import CourbePuissance from './CourbePuissance.vue';
import Historique from './Historique.vue';
import RepartitionPuissance from './RepartitionPuissance.vue';
</script>

<template>
  <Entete titre="Consommations" :sous="niveau ? 'Historique et ventilation des usages.' : 'Lecture seule'" />
  <Graphique v-if="!niveau" />
  <div v-else class="dash-grid"><Graphique /><RepartitionPuissance /></div>
  <Historique />
  <CourbePuissance />
</template>
