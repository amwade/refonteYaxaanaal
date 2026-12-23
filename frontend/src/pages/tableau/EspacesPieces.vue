<!-- Sites et espaces : pièces du site, puis état des sites -->
<script setup>
import { computed } from 'vue';
import Entete from '../../ui/Entete.vue';
import Tableau from '../../ui/Tableau.vue';
import Espaces from '../../blocs/Espaces.vue';
import EtatSites from '../../blocs/EtatSites.vue';
import { equipements } from '../../etat/donnees.js';
import { etatLong, lieuCourt, parLieu } from '../../etat/equipements.js';
import { niveau } from '../../etat/session.js';

const lignes = computed(() => [...equipements.value].sort(parLieu).map((d) => [d.name, lieuCourt(d) || '–', etatLong(d)]));
</script>

<template>
  <template v-if="!niveau"><Entete titre="Espaces et pièces" sous="Lecture seule" /><Espaces /><Tableau class="espace-haut" :cols="['Équipement', 'Pièce', 'État']" :lignes="lignes" vide="Aucun équipement sur ce site." /></template>
  <template v-else><Entete titre="Sites et espaces" sous="Sélectionnez un espace pour afficher ses équipements." /><Espaces /><EtatSites class="espace-haut" /></template>
</template>
