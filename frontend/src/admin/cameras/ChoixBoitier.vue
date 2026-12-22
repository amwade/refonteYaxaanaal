<!-- Réseau sur lequel se trouve l'appareil à ajouter : celui de la passerelle, ou celui d'un boîtier de site -->
<script setup>
import { HOSTED } from '../etat.js';
import { boitiers } from './boitiers.js';

defineProps({ quoi: String }); // « La caméra », « La centrale », « Le terminal »
const via = defineModel({ type: String, default: '' });
</script>

<template>
  <label v-if="HOSTED || boitiers.length">{{ quoi }} est sur
    <select name="via" v-model="via">
      <option v-if="!HOSTED" value="">le réseau de la passerelle</option>
      <option v-for="b in boitiers" :key="b.id" :value="b.id">le site du boîtier « {{ b.name }} »{{ b.connected ? '' : ' (hors ligne)' }}</option>
    </select>
  </label>
  <p v-if="HOSTED && !boitiers.length" class="hint">Ajoutez d'abord un boîtier de site (Paramètres du site), puis démarrez-le sur le site.</p>
</template>
