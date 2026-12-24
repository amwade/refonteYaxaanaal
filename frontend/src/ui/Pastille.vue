<!-- Pastille d'état : ton « good » (actif, en ligne), « warn », « bad », ou rien (inactif, en attente : gris, jamais la couleur d'un état
     actif ni d'une panne) ; toujours un texte, jamais la couleur seule -->
<script setup>
defineProps({ ton: { type: String, default: '' }, point: Boolean });
</script>

<template>
  <span class="pill" :class="ton || 'neutre'"><span v-if="point" class="dot" :class="{ off: ton && ton !== 'good', neutre: !ton }"></span><slot /></span>
</template>
