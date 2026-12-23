<!-- Factures : toutes (page Facturation, avec recherche et état) ou seulement celles à encaisser (Vue globale) -->
<script setup>
import { computed } from 'vue';
import { clientDe, correspond, etat, ouvrir } from '../etat.js';
import { dateFr, montant } from '../format.js';
import LienClient from '../briques/LienClient.vue';
import LienFacture from '../briques/LienFacture.vue';
import Pastille from '../briques/Pastille.vue';
import Tableau from '../briques/Tableau.vue';

const p = defineProps({ aEncaisser: Boolean });
const factures = computed(() => [...etat.donnees.invoices].reverse()
  .filter((f) => (p.aEncaisser ? !f.paid : correspond(`${clientDe(f.client)?.name} ${f.ref}`, f.state)))
  .sort((a, b) => a.due.localeCompare(b.due)));
const vide = computed(() => (p.aEncaisser ? 'Aucune facture à encaisser' : etat.donnees.invoices.length ? 'Aucun résultat' : 'Aucune facture créée'));
</script>

<template>
  <Tableau :colonnes="['Facture', 'Client', 'Échéance', 'Montant', 'État', 'Action']" :lignes="factures.length" :vide="vide">
    <tr v-for="f in factures" :key="f.ref">
      <td><LienFacture :reference="f.ref" /></td><td><LienClient :id="f.client" /></td><td>{{ dateFr(f.due) }}</td><td>{{ montant(f.amount) }}</td><td><Pastille :etat="f.state" /></td>
      <td><button v-if="f.paid" type="button" class="btn" @click="ouvrir('facture', { id: f.ref })">Détails</button><button v-else type="button" class="btn" @click="ouvrir('paiement', { id: f.ref })">Enregistrer un paiement</button></td>
    </tr>
  </Tableau>
</template>
