<!-- Contenu d'une fenêtre (show) : titre, formulaire, erreur, boutons. « envoyer » absent : fenêtre de lecture, bouton « Fermer ». -->
<script setup>
import { ref } from 'vue';
import { fermer } from '../etat.js';

const p = defineProps({ titre: { type: String, required: true }, envoyer: { type: Function, default: null }, bouton: { type: String, default: 'Enregistrer' } });
const erreur = ref(''), occupe = ref(false);
async function soumettre() {
  if (!p.envoyer || occupe.value) return;
  occupe.value = true; erreur.value = '';
  try { await p.envoyer(); } catch (e) { erreur.value = e.message; } finally { occupe.value = false; }
}
</script>

<template>
  <h2 id="dialog-titre">{{ titre }}</h2>
  <form @submit.prevent="soumettre">
    <slot />
    <p id="err" role="alert">{{ erreur }}</p>
    <div class="modal-actions"><button type="button" class="btn" @click="fermer">{{ envoyer ? 'Annuler' : 'Fermer' }}</button><button v-if="envoyer" class="btn primary" :disabled="occupe">{{ bouton }}</button></div>
  </form>
</template>
