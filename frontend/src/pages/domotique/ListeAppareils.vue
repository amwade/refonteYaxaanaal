<!-- Équipements, capteurs, puis compteur principal, en cartes ou en tableau (fonction deviceList) -->
<script setup>
import CarteEquipement from '../../blocs/CarteEquipement.vue';
import TableEquipements from '../../blocs/TableEquipements.vue';
import { ui } from '../../coque/interface.js';
import { droits } from '../../etat/session.js';
import ApercuCompteur from './ApercuCompteur.vue';
import CarteCapteur from './CarteCapteur.vue';
import LigneCapteur from './LigneCapteur.vue';

defineProps({ equipements: { type: Array, default: () => [] }, capteurs: { type: Array, default: () => [] }, compteur: { type: Object, default: null }, vide: { type: String, default: 'Aucun équipement correspondant.' } });
</script>

<template>
  <div v-if="!equipements.length && !capteurs.length && !compteur" class="panel empty">{{ vide }}</div>
  <TableEquipements v-else-if="ui === 'business'" :liste="equipements"><LigneCapteur v-for="s in capteurs" :key="s.id" :s="s" /><ApercuCompteur v-if="compteur" ligne :m="compteur" :action="droits.operer" /></TableEquipements>
  <div v-else class="devices-grid"><CarteEquipement v-for="d in equipements" :key="d.id" :d="d" /><CarteCapteur v-for="s in capteurs" :key="s.id" :s="s" /><ApercuCompteur v-if="compteur" :m="compteur" /></div>
</template>
