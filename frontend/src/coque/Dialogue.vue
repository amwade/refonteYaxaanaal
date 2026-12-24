<!-- L'unique fenêtre (dialog#modal) et le message court (#toast) de la maquette -->
<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { demanderFermeture, fenetre, registre } from '../ui/fenetres.js';
import { message } from '../ui/message.js';

const dialogue = ref(null);
const Contenu = computed(() => registre[fenetre.nom] || null);
watch(() => fenetre.cle && fenetre.nom, async (nom) => {
  await nextTick();
  const d = dialogue.value;
  if (nom && !d.open) d.showModal(); else if (!nom && d.open) d.close();
  if (nom) d.scrollTop = 0;
});
// Un appui commencé dans un champ et relâché à côté ne ferme pas la fenêtre : seul un clic entier sur le fond compte
let surFond = false;
const appui = (e) => { surFond = e.target === dialogue.value; };
const clic = (e) => { if (surFond && e.target === dialogue.value) demanderFermeture(); surFond = false; };
</script>

<template>
  <div id="toast" role="status" aria-live="polite" :class="{ visible: message.visible }">{{ message.texte }}</div>
  <dialog id="modal" ref="dialogue" aria-labelledby="modal-titre" :class="{ large: fenetre.large }" @cancel.prevent="demanderFermeture" @pointerdown="appui" @click="clic"><div id="modal-content"><component :is="Contenu" v-if="Contenu" :key="fenetre.cle" :ctx="fenetre.ctx || {}" /></div></dialog>
</template>
