<!-- Équipements puis capteurs, en cartes ou en tableau (fonction deviceList) -->
<script setup>
import CarteEquipement from '../../blocs/CarteEquipement.vue';
import TableEquipements from '../../blocs/TableEquipements.vue';
import { ui } from '../../coque/interface.js';
import CarteCapteur from './CarteCapteur.vue';
import LigneCapteur from './LigneCapteur.vue';

defineProps({ equipements: { type: Array, default: () => [] }, capteurs: { type: Array, default: () => [] }, vide: { type: String, default: 'Aucun équipement correspondant.' } });
</script>

<template>
  <div v-if="!equipements.length && !capteurs.length" class="panel empty">{{ vide }}</div>
  <TableEquipements v-else-if="ui === 'business'" :liste="equipements"><LigneCapteur v-for="s in capteurs" :key="s.id" :s="s" /></TableEquipements>
  <div v-else class="devices-grid"><CarteEquipement v-for="d in equipements" :key="d.id" :d="d" /><CarteCapteur v-for="s in capteurs" :key="s.id" :s="s" /></div>
</template>
