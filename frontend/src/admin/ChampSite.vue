<!-- Champ « Site » des fenêtres d'ajout et de modification : masqué tant que la passerelle ne suit qu'un site -->
<script setup>
import { nextTick, onMounted, ref } from 'vue';
import { fenetre, useFenetre } from './ui.js';
import { lsGuess, lsMulti, lsSite, lsSites } from './parametres/sites-locaux.js';

const p = defineProps({ modale: String, site: { type: Function, default: null } });
const el = ref(null);
useFenetre(p.modale, async (ctx) => {
  const sel = el.value; if (!sel) return;
  await nextTick();
  const connu = p.site?.(ctx);
  sel.value = connu ? lsSite(connu).id : lsGuess(sel.form) || 'principal';
  delete sel.dataset.touched;
});
// Fenêtre d'ajout : site du bâtiment saisi, s'il est déjà connu
onMounted(() => el.value.form.addEventListener('input', (e) => {
  const sel = el.value;
  if (e.target.name !== 'building' || p.site || sel.dataset.touched || sel.disabled || fenetre.nom !== p.modale) return;
  const g = lsGuess(sel.form); if (g) sel.value = g;
}));
</script>

<template>
  <label class="ls-field" :hidden="!lsMulti()">Site<select name="site" data-ls-select data-nofocus ref="el" :disabled="!lsMulti()" @change="$event.target.dataset.touched = '1'">
    <option v-for="x in lsSites()" :key="x.id" :value="x.id">{{ x.name }}</option></select></label>
</template>
