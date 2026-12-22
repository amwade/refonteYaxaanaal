<!-- Grille des cartes d'une pièce -->
<script setup>
import FicheEquipement from './FicheEquipement.vue';
defineProps({ items: Array });
</script>

<template><div class="dev-grid"><FicheEquipement v-for="d in items" :key="d.id" :d="d" /></div></template>
