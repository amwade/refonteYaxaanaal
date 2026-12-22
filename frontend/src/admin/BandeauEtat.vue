<!-- Chiffres réels en tête d'une page à onglets : cellules [libellé, valeur, détail, classe] -->
<script setup>
defineProps({ cellules: { type: Array, required: true }, etiquette: { type: String, required: true } });
</script>

<template>
  <dl class="bandeau num" :aria-label="etiquette">
    <div v-for="[l, val, sub, cls] in cellules" :key="l"><dt>{{ l }}</dt><dd :class="cls">{{ val }}<small>{{ sub }}</small></dd></div>
  </dl>
</template>
