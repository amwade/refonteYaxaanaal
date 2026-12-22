<!-- Tableau de bord : recharges Woyofal du site affiché (rien hors prépaiement). La carte Compteur prépayé n'y est plus (demande du 17 déc. 2026) ; la bande de crédit bas reste. -->
<script setup>
import RechargesWoyofal from '../commun/RechargesWoyofal.vue';
import { S } from './etat.js';
</script>

<template>
  <RechargesWoyofal v-if="S.credit?.active" :r="S.credit" id="recharges-card-sup" />
</template>
