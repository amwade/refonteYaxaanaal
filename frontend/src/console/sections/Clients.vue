<!-- Clients (page 1) et Abonnements (page 3) : mêmes lignes, autres colonnes -->
<script setup>
import { computed } from 'vue';
import { correspond, etat, formuleDe, ouvrir } from '../etat.js';
import { dateFr, montant } from '../format.js';
import LienClient from '../briques/LienClient.vue';
import Pastille from '../briques/Pastille.vue';
import Tableau from '../briques/Tableau.vue';

defineProps({ abonnements: Boolean });
const clients = computed(() => etat.donnees.clients.filter((c) => correspond(`${c.name} ${c.email}`, c.status)));
const vide = computed(() => (etat.donnees.clients.length ? 'Aucun résultat' : 'Aucun client enregistré'));
</script>

<template>
  <Tableau v-if="abonnements" :colonnes="['Client', 'Offre', 'Mensualité', 'État', 'Échéance', 'Action']" :lignes="clients.length" :vide="vide">
    <tr v-for="c in clients" :key="c.id">
      <td><LienClient :id="c.id" /></td><td>{{ formuleDe(c.plan).name }}</td><td>{{ montant(formuleDe(c.plan).price) }}</td><td><Pastille :etat="c.status" /></td><td>{{ dateFr(c.renew) }}</td><td><button type="button" class="btn" @click="ouvrir('compte', { id: c.id })">Gérer</button></td>
    </tr>
  </Tableau>
  <Tableau v-else :colonnes="['Organisation', 'Offre', 'Sites', 'Équipements', 'Statut', 'Action']" :lignes="clients.length" :vide="vide">
    <tr v-for="c in clients" :key="c.id">
      <td><LienClient :id="c.id" /></td><td>{{ formuleDe(c.plan).name }}</td><td>{{ c.sites }}</td><td>{{ c.devices }}</td><td><Pastille :etat="c.status" /></td><td><button type="button" class="btn" @click="ouvrir('compte', { id: c.id })">Modifier</button></td>
    </tr>
  </Tableau>
</template>
