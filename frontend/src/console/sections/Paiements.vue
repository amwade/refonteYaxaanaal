<!-- Paiements : factures réglées, la plus récente d'abord -->
<script setup>
import { computed } from 'vue';
import { etat } from '../etat.js';
import { dateFr, montant } from '../format.js';
import LienClient from '../briques/LienClient.vue';
import LienFacture from '../briques/LienFacture.vue';
import Tableau from '../briques/Tableau.vue';

const payees = computed(() => etat.donnees.invoices.filter((f) => f.paid).sort((a, b) => b.paid.localeCompare(a.paid)));
</script>

<template>
  <Tableau :colonnes="['Règlement', 'Client', 'Facture', 'Mode', 'Montant']" :lignes="payees.length" vide="Aucun paiement enregistré">
    <tr v-for="f in payees" :key="f.ref"><td>{{ dateFr(f.paid) }}</td><td><LienClient :id="f.client" /></td><td><LienFacture :reference="f.ref" /></td><td>{{ f.method }}</td><td>{{ montant(f.amount) }}</td></tr>
  </Tableau>
</template>
