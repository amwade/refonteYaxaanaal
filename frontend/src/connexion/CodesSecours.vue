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
  <div id="f-codes" class="seule-form" :hidden="etat.vue !== 'codes'">
    <div class="seule-titre"><h1>Codes de secours</h1><p>Si vous perdez votre téléphone, chacun de ces codes remplace une fois le code de l'application. Notez-les ou imprimez-les et rangez-les hors de ce poste : ils ne seront plus affichés.</p></div>
    <ul class="seule-codes" id="codes-list"><li v-for="c in codes" :key="c">{{ c }}</li></ul>
    <button type="button" class="btn" id="codes-copy" @click="copier">{{ copie }}</button>
    <label class="coche"><input type="checkbox" id="codes-noted" v-model="note"> <span>J'ai noté les codes en lieu sûr</span></label>
    <button type="button" class="btn primary" id="codes-done" :disabled="!note" @click="continuer">Continuer</button>
  </div>
</template>
