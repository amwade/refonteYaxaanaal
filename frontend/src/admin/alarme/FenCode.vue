<script setup>
import { ref } from 'vue';
import { refresh } from '../etat.js';
import { closeModal, fenetre, ouverture, useEnvoi, useFenetre } from '../ui.js';

const form = ref(null), ctx = ref({});
const envoi = useEnvoi('code');
useFenetre('code', (c) => { ctx.value = c || {}; form.value.reset(); });
const valider = () => envoi.envoyer('Envoi à la centrale…', async () => {
  const f = form.value;
  try {
    await ctx.value.run(f.code.value);
  } catch (err) { f.code.select(); throw err; }
  closeModal(); f.reset();
  await refresh(true);
});
</script>

<template>
  <form class="modal" id="m-code" ref="form" :hidden="fenetre.nom !== 'code'" @submit.prevent="valider">
    <h3 id="m-code-t">{{ ctx.titre || 'Code de commande' }}</h3>
    <p class="muted small" id="m-code-d">{{ ctx.texte }}</p>
    <label>Code de commande<input name="code" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" :required="fenetre.nom === 'code'" autocomplete="off" title="4 à 8 chiffres"></label>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" id="m-code-ok" :disabled="Boolean(envoi.attente)">{{ envoi.attente || ctx.ok || 'Valider' }}</button></div>
  </form>
</template>
