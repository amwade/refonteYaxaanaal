<!-- Titre d'une page (fonction heading) ; le contenu par défaut est le bouton ou le groupe de boutons de droite -->
<script setup>
defineProps({ titre: { type: String, required: true }, sous: { type: String, default: '' } });
</script>

<template>
  <div class="head"><div><h1>{{ titre }}</h1><p>{{ sous }}</p></div><slot /></div>
</template>
