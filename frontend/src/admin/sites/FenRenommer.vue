<!-- Nom d'un site sur la console -->
<script setup>
import { ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { loadSites, stAll } from './sites.js';

const form = ref(null);
const envoi = useEnvoi('siteren');
let id = null;
useFenetre('siteren', (ctx) => {
  id = ctx.id;
  form.value.reset();
  form.value.name.value = stAll().find((x) => x.id === id)?.name || '';
});
const renommer = () => envoi.envoyer('Enregistrement…', async () => {
  await post(`/sites/${enc(id)}`, { name: form.value.name.value.trim() });
  closeModal(); toast('Site renommé'); await loadSites();
});
</script>

<template>
  <form class="modal" id="m-siteren" ref="form" :hidden="fenetre.nom !== 'siteren'" @submit.prevent="renommer">
    <h3>Renommer le site</h3>
    <label>Nom du site sur la console<input name="name" maxlength="60" required autocomplete="off"></label>
    <p class="hint">Ce nom apparaît sur la console, dans les alertes envoyées et dans le bilan mensuel. Le site garde son propre nom chez lui.</p>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Renommer' }}</button></div>
  </form>
</template>
