<!-- Titre d'une partie de page (section-head) ; à droite un bouton ou un texte -->
<script setup>
defineProps({ titre: { type: String, required: true } });
</script>

<template>
  <div class="section-head"><h2>{{ titre }}</h2><slot /></div>
</template>
