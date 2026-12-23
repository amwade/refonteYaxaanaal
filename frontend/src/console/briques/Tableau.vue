<!-- Tableau de la maquette (table) : « lignes » est leur nombre, « vide » la phrase quand il n'y en a aucune -->
<script setup>
defineProps({ colonnes: { type: Array, required: true }, lignes: { type: Number, required: true }, vide: { type: String, default: 'Aucun résultat' } });
</script>

<template>
  <div class="table-wrap">
    <table><thead><tr><th v-for="c in colonnes" :key="c" scope="col">{{ c }}</th></tr></thead><tbody><slot /></tbody></table>
    <div v-if="!lignes" class="empty">{{ vide }}</div>
  </div>
</template>
