<!-- Titre d'un écran de la refonte V8 (reference/index.html, heading) : titre, phrase, boutons d'action à droite -->
<script setup>
defineProps({ titre: String, phrase: String });
</script>

<template>
  <div class="x-head">
    <div><h1>{{ titre }}</h1><p>{{ phrase }}</p></div>
    <div v-if="$slots.default" class="x-head-actions"><slot /></div>
  </div>
</template>
