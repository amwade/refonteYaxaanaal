<!-- Rattacher ce site à une console avec la clé reçue -->
<script setup>
import { ref } from 'vue';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { loadSites } from './sites.js';

const form = ref(null);
const envoi = useEnvoi('sitelink');
useFenetre('sitelink', () => form.value.reset());
const rattacher = () => envoi.envoyer('Vérification de la console…', async () => {
  const r = await post('/sites/link', { key: form.value.key.value.trim() });
  closeModal(); toast(`Ce site est rattaché à « ${r.console.name} »`);
  await loadSites();
});
</script>

<template>
  <form class="modal" id="m-sitelink" ref="form" :hidden="fenetre.nom !== 'sitelink'" @submit.prevent="rattacher">
    <h3>Rattacher ce site à une console</h3>
    <p class="muted small">La console centrale (une autre passerelle Yaxaanaal) vous a donné une clé qui commence par YAX1-. Ce site lui enverra son état chaque minute : équipements, consommation, économies, coupures de courant, alertes (sans nom de personne), état de l'alarme et de la sauvegarde. Ni vidéo, ni base des personnes.</p>
    <label>Clé de rattachement<textarea name="key" rows="5" required spellcheck="false" autocomplete="off" class="mono"></textarea></label>
    <p class="hint">La passerelle vérifie d'abord le certificat de la console avec la clé : si ce n'est pas la bonne passerelle, rien n'est envoyé. Les commandes à distance restent refusées tant que vous ne les permettez pas.</p>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Rattacher' }}</button></div>
  </form>
</template>
