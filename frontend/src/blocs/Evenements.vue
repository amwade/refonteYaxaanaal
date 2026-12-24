<!-- Événements récents du site (fonction eventsPanel) : réservés aux sessions. Les connexions n'y sont pas (elles restent dans
     Alertes et événements). genres : seulement ces sortes d'événements. -->
<script setup>
import { computed } from 'vue';
import LigneEvenement from './LigneEvenement.vue';
import { evenements } from '../etat/donnees.js';
import { droits } from '../etat/session.js';
import { aller, visible } from '../coque/navigation.js';

const p = defineProps({ limite: { type: Number, default: 3 }, titre: { type: String, default: 'Événements récents' }, genres: { type: Array, default: null }, filtre: { type: Function, default: null } });
const liste = computed(() => evenements.value.filter((e) => (p.genres ? p.genres.includes(e.kind) : e.kind !== 'login') && (!p.filtre || p.filtre(e))).slice(0, p.limite));
</script>

<template>
  <div v-if="droits.operer" class="panel"><div class="panel-head"><h2>{{ titre }}</h2><button v-if="visible('notifications')" type="button" class="text-btn" @click="aller('notifications')">Voir tout</button></div>
    <LigneEvenement v-for="(e, i) in liste" :key="`${e.ts}-${i}`" :e="e" />
    <p v-if="!liste.length" class="small no-margin">Aucun événement pour l'instant.</p></div>
</template>
