<!-- Ligne de réglage (fonction settingsLine) : à gauche ce que c'est, à droite la commande -->
<script setup>
defineProps({ titre: { type: String, required: true }, texte: { type: String, default: '' } });
</script>

<template>
  <div class="setting-row"><div><b>{{ titre }}</b><p class="small no-margin"><slot name="texte">{{ texte }}</slot></p></div><slot /></div>
</template>
