<!-- Support : un bouton par ticket, vers son état suivant -->
<script setup>
import { agirDirect, etat } from '../etat.js';
import LienClient from '../briques/LienClient.vue';
import Pastille from '../briques/Pastille.vue';
import Tableau from '../briques/Tableau.vue';

const ACTION = { Ouvert: 'Prendre en charge', 'En cours': 'Résoudre', Résolu: 'Rouvrir' };
</script>

<template>
  <Tableau :colonnes="['Ticket', 'Client', 'Objet', 'État', 'Action']" :lignes="etat.donnees.tickets.length" vide="Aucune demande enregistrée">
    <tr v-for="t in etat.donnees.tickets" :key="t.num">
      <td>#{{ t.num }}</td><td><LienClient :id="t.client" /></td><td>{{ t.title }}</td><td><Pastille :etat="t.state" /></td><td><button type="button" class="btn" @click="agirDirect('POST', `/tickets/${t.num}`, { state: t.next })">{{ ACTION[t.state] }}</button></td>
    </tr>
  </Tableau>
</template>
