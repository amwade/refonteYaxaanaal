<script setup>
import { ref } from 'vue';
import { etat, montrer, retour } from './etat.js';
import Trait from '../horizon/Trait.vue';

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
  <div id="f-codes" :hidden="etat.vue !== 'codes'">
    <h2>Codes de secours</h2><p>Si vous perdez votre téléphone, chacun de ces codes remplace une fois le code de l'application. Notez-les ou imprimez-les et rangez-les hors de ce poste : ils ne seront plus affichés.</p>
    <ul id="codes-list" class="codes"><li v-for="c in codes" :key="c">{{ c }}</li></ul>
    <button id="codes-copy" type="button" class="secondary" @click="copier">{{ copie }}</button>
    <label class="coche"><input id="codes-noted" v-model="note" type="checkbox"> <span>J'ai noté les codes en lieu sûr</span></label>
    <button id="codes-done" type="button" class="primary" :disabled="!note" @click="continuer">Continuer<Trait n="arrow" /></button>
  </div>
</template>
