<!-- Liste d'une fenêtre (select) : options [valeur, libellé, indisponible] -->
<script setup>
defineProps({ libelle: { type: String, required: true }, nom: { type: String, required: true }, options: { type: Array, required: true } });
const valeur = defineModel({ type: String, default: '' });
</script>

<template>
  <label class="field">{{ libelle }}<select v-model="valeur" :name="nom" required><option v-for="[v, texte, ferme] in options" :key="v" :value="v" :disabled="ferme">{{ texte }}</option></select></label>
</template>
