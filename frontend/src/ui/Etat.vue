<!-- État d'un bloc sans contenu : chargement, erreur (avec nouvel essai), ou rien à montrer. Le contenu par défaut est le texte vide. -->
<script setup>
import Bouton from './Bouton.vue';

defineProps({ charge: Boolean, erreur: { type: String, default: '' }, nu: Boolean, attente: { type: String, default: 'Chargement…' } });
defineEmits(['essayer']);
</script>

<template>
  <div class="empty" :class="{ panel: !nu }" :role="erreur ? 'alert' : 'status'">
    <template v-if="erreur"><p class="no-margin">{{ erreur }}</p><Bouton class="etat-essai" ico="refresh" @click="$emit('essayer')">Réessayer</Bouton></template>
    <template v-else-if="charge">{{ attente }}</template>
    <slot v-else />
  </div>
</template>
