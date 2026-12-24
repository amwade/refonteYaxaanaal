<!-- Clé d'usage ou codes de secours, montrés une seule fois -->
<script setup>
import { ref } from 'vue';
import { fermer, ouvrir } from '../etat.js';

const p = defineProps({ titre: { type: String, required: true }, texte: { type: String, required: true }, valeur: { type: String, required: true }, retour: { type: String, default: '' } });
const zone = ref(null), copie = ref('');
async function copier() {
  try { await navigator.clipboard.writeText(p.valeur); copie.value = 'Copié.'; } catch {
    getSelection().selectAllChildren(zone.value);
    copie.value = 'Copie refusée par le navigateur : le texte est sélectionné, copiez-le au clavier.';
  }
}
const finir = () => (p.retour ? ouvrir('client', { id: p.retour }) : fermer());
</script>

<template>
  <h2 id="dialog-titre">{{ titre }}</h2>
  <p>{{ texte }}</p>
  <code ref="zone" class="secret">{{ valeur }}</code>
  <p role="status">{{ copie }}</p>
  <div class="modal-actions"><button type="button" class="btn" @click="copier">Copier</button><button type="button" class="btn primary" @click="finir">J’ai gardé ce texte</button></div>
</template>
