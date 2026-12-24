<!-- Contenu d'une fenêtre (fonction showModal) : titre, phrase, contenu, boutons. large : tableaux et formulaires longs. -->
<script setup>
import { watchEffect } from 'vue';
import { fenetre } from './fenetres.js';

const p = defineProps({ titre: { type: String, required: true }, texte: { type: String, default: '' }, large: Boolean });
watchEffect(() => { fenetre.large = p.large; });
</script>

<template>
  <h2 id="modal-titre">{{ titre }}</h2>
  <p v-if="texte">{{ texte }}</p>
  <slot />
  <div v-if="$slots.actions" class="modal-actions"><slot name="actions" /></div>
</template>
