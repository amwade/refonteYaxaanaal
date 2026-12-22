<!-- Exception d'un compte pour l'accès depuis Internet : suivre le rôle, autoriser, état seulement -->
<script setup>
import { computed, reactive, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { CPT, loadAccounts } from './comptes.js';

const MODULES = [['video', 'Vidéosurveillance'], ['alarme', 'Alarme'], ['acces', "Contrôle d'accès"]];
const CHOIX = [['role', 'Suivre le rôle'], ['allow', 'Autoriser le contenu'], ['state', 'État seulement']];
const envoi = useEnvoi('accinternet');
const cible = ref(null), vue = ref(0), valeurs = reactive({ video: 'role', alarme: 'role', acces: 'role' });
useFenetre('accinternet', (ctx) => {
  cible.value = CPT.accounts.find((x) => x.username === ctx?.username);
  if (!cible.value) { closeModal(); return; }
  vue.value += 1;
  for (const [m] of MODULES) valeurs[m] = cible.value.internet?.[m] || 'role';
});
const qui = computed(() => (cible.value ? `${cible.value.name} (${cible.value.username}) · ${cible.value.roleLabel.toLowerCase()}` : ''));
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  await post(`/auth/accounts/${enc(cible.value.username)}/internet`, { ...valeurs });
  closeModal(); toast('Accès depuis Internet enregistré'); await loadAccounts();
});
</script>

<template>
  <form class="modal" id="m-accinternet" :hidden="fenetre.nom !== 'accinternet'" @submit.prevent="enregistrer">
    <h3>Accès depuis Internet</h3>
    <p class="muted small">{{ qui }}</p>
    <p class="hint">« Suivre le rôle » applique le réglage de la carte <i>Accès depuis Internet</i> de la page Comptes. Les autres choix valent pour tous les sites de ce compte. Sur le réseau local, rien n'est limité.</p>
    <fieldset v-for="[m, nom] in MODULES" :key="`${vue}${m}`" class="radios plan-modes">
      <legend>{{ nom }}</legend>
      <label v-for="[c, texte] in CHOIX" :key="c"><input type="radio" :name="`internet-${m}`" :value="c" v-model="valeurs[m]"><span>{{ texte }}</span></label>
    </fieldset>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
