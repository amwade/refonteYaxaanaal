<!-- Sites et espaces : pièces du site, puis état des sites -->
<script setup>
import { computed } from 'vue';
import Entete from '../../ui/Entete.vue';
import Espaces from '../../blocs/Espaces.vue';
import EtatSites from '../../blocs/EtatSites.vue';
import ListeEquipements from '../../blocs/ListeEquipements.vue';
import { equipements } from '../../etat/donnees.js';
import { parLieu } from '../../etat/equipements.js';
import { niveau } from '../../etat/session.js';

const tries = computed(() => [...equipements.value].sort(parLieu));
</script>

<template>
  <template v-if="!niveau"><Entete titre="Espaces et pièces" sous="Lecture seule" /><Espaces /><ListeEquipements class="espace-haut" :liste="tries" vide="Aucun équipement sur ce site." /></template>
  <template v-else><Entete titre="Sites et espaces" sous="Sélectionnez un espace pour afficher ses équipements." /><Espaces /><EtatSites class="espace-haut" /></template>
</template>
