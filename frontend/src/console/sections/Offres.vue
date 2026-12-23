<!-- Offres et quotas : prix et quotas « À définir » tant que l'éditeur ne les a pas fixés -->
<script setup>
import { etat, ouvrir } from '../etat.js';
import { montant, nombre } from '../format.js';
import Tableau from '../briques/Tableau.vue';
</script>

<template>
  <Tableau :colonnes="['Formule', 'Prix mensuel', 'Sites max.', 'Appareils max.', 'Clients', 'Action']" :lignes="etat.donnees.plans.length">
    <tr v-for="p in etat.donnees.plans" :key="p.id">
      <td>{{ p.name }}</td><td>{{ montant(p.price) }}</td><td>{{ nombre(p.sites) }}</td><td>{{ nombre(p.devices) }}</td><td>{{ p.clients }}</td><td><button type="button" class="btn" @click="ouvrir('formule', { id: p.id })">Configurer</button></td>
    </tr>
  </Tableau>
</template>
