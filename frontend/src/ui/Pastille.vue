<!-- Pastille d'état : ton « good », « warn », « bad » ou rien ; toujours un texte, jamais la couleur seule -->
<script setup>
defineProps({ ton: { type: String, default: '' }, point: Boolean });
</script>

<template>
  <span class="pill" :class="ton"><span v-if="point" class="dot" :class="{ off: ton !== 'good' }"></span><slot /></span>
</template>
