<!-- Ligne « libellé, valeur » d'une fiche (line) -->
<script setup>
defineProps({ nom: { type: String, required: true } });
</script>

<template><div class="line detail"><span>{{ nom }}</span><b><slot /></b></div></template>
