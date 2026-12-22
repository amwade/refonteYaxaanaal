<script setup>
import { ref } from 'vue';
import { etat, montrer, retour } from './etat.js';

const codes = ref([]);
const note = ref(false);
const copie = ref('Copier les codes');
async function copier() {
  try { await navigator.clipboard.writeText(codes.value.join('\n')); copie.value = 'Codes copiés'; } catch { copie.value = 'Copie impossible : notez-les à la main'; }
}
const continuer = () => location.replace(retour());
defineExpose({ preparer(liste) { codes.value = liste; note.value = false; montrer('codes'); } });
</script>

<template>
  <!-- Codes de secours, affichés une seule fois -->
  <div id="f-codes" class="stack" :hidden="etat.vue !== 'codes'">
    <div><h1>Codes de secours</h1><p class="muted small">Si vous perdez votre téléphone, chacun de ces codes remplace une fois le code de l'application. Notez-les ou imprimez-les et rangez-les hors de ce poste : ils ne seront plus affichés.</p></div>
    <ul class="tfa-codes" id="codes-list"><li v-for="c in codes" :key="c">{{ c }}</li></ul>
    <button type="button" class="btn-ghost" id="codes-copy" @click="copier">{{ copie }}</button>
    <label class="check"><input type="checkbox" id="codes-noted" v-model="note"> J'ai noté les codes en lieu sûr</label>
    <button type="button" class="btn-primary" id="codes-done" :disabled="!note" @click="continuer">Continuer</button>
  </div>
</template>
