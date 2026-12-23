<!-- Équipements en cartes (Connect Home, Nexus) ou en tableau (Control Center) : fonction deviceList -->
<script setup>
import CarteEquipement from './CarteEquipement.vue';
import TableEquipements from './TableEquipements.vue';
import { ui } from '../coque/interface.js';

defineProps({ liste: { type: Array, required: true }, vide: { type: String, default: 'Aucun équipement correspondant.' } });
</script>

<template>
  <div v-if="!liste.length" class="panel empty">{{ vide }}</div>
  <TableEquipements v-else-if="ui === 'business'" :liste="liste" />
  <div v-else class="devices-grid"><CarteEquipement v-for="d in liste" :key="d.id" :d="d" /></div>
</template>
