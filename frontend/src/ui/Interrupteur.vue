<!-- Interrupteur de la maquette (fonction sw). Il montre l'état donné et demande le contraire : jamais d'état supposé. -->
<script setup>
defineProps({ actif: Boolean, libelle: { type: String, default: 'Activer ou désactiver' }, disabled: Boolean, occupe: Boolean });
defineEmits(['basculer']);
</script>

<template>
  <button type="button" class="switch" :class="{ on: actif }" role="switch" :aria-label="libelle" :aria-checked="actif ? 'true' : 'false'" :aria-busy="occupe || undefined" :disabled="disabled || occupe" @click="$emit('basculer', !actif)"></button>
</template>
