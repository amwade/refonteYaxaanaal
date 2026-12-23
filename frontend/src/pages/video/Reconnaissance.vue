<!-- Reconnaissance sur les images : ce qui a été vu, véhicules autorisés, réglages (espace client seulement) -->
<script setup>
import { ref } from 'vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Segments from '../../ui/Segments.vue';
import Detections from './Detections.vue';
import ReglagesReconnaissance from './ReglagesReconnaissance.vue';
import Vehicules from './Vehicules.vue';

const vue = ref('detections');
const VUES = { detections: Detections, vehicules: Vehicules, reglages: ReglagesReconnaissance };
</script>

<template>
  <SectionTitre titre="Reconnaissance"><Segments v-model="vue" libelle="Reconnaissance" :options="[['detections', 'Détections'], ['vehicules', 'Véhicules autorisés'], ['reglages', 'Réglages']]" /></SectionTitre>
  <component :is="VUES[vue]" />
</template>
