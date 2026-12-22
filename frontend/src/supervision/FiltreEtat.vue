<!-- Tous, en marche, hors horaires, hors ligne : avec leur nombre, parmi les équipements du lieu et de la recherche -->
<script setup>
import { computed, watch } from 'vue';
import { S, matches, place } from './etat.js';
import { ETATS, dansEtat, filtre } from './lieux.js';

const vus = computed(() => S.devices.filter(matches));
const choix = computed(() => ETATS.map(([k, l]) => ({ k, l, n: vus.value.filter((d) => dansEtat(d, k)).length })));
const vide = computed(() => (filtre.etat && vus.value.length && !choix.value.find((c) => c.k === filtre.etat).n
  ? `Aucun équipement ${ETATS.find(([k]) => k === filtre.etat)[1].toLowerCase()} à cet endroit.` : ''));
watch(() => place.site, () => (filtre.etat = ''));
</script>

<template>
  <div v-if="S.built && S.devices.length" class="seg etat-filtre" role="group" aria-label="Filtrer les équipements par état">
    <button v-for="c in choix" :key="c.k" type="button" :data-etat="c.k || 'tous'" :aria-pressed="filtre.etat === c.k" @click="filtre.etat = c.k">{{ c.l }} <span class="num">{{ c.n }}</span></button>
  </div>
  <div v-if="vide" class="card muted small etat-vide" role="status">{{ vide }}</div>
</template>
