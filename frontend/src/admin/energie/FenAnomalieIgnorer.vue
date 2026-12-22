<!-- Ignorer une anomalie : durée et motif (gardés avec l'anomalie) -->
<script setup>
import { ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { chargerAnomalies } from './anomalies.js';

const form = ref(null), a = ref(null), jours = ref('30'), motif = ref('');
const envoi = useEnvoi('anomignore');
useFenetre('anomignore', (ctx) => { a.value = ctx?.a || null; jours.value = '30'; motif.value = ''; });
const envoyer = () => envoi.envoyer('Enregistrement…', async () => {
  await post(`/anomalies/${enc(a.value.id)}/ignore`, { days: Number(jours.value), reason: motif.value });
  closeModal(); toast('Anomalie ignorée');
  await chargerAnomalies();
});
</script>

<template>
  <form class="modal" id="m-anomignore" ref="form" :hidden="fenetre.nom !== 'anomignore'" @submit.prevent="envoyer">
    <h3>Ignorer cette anomalie</h3>
    <p class="muted small">{{ a?.label }} : {{ a?.name }}. Elle n'est plus comptée ni signalée pendant la durée choisie, puis le calcul la rouvre si l'écart persiste.</p>
    <div class="form-grid">
      <label>Durée<select v-model="jours"><option value="7">7 jours</option><option value="30">30 jours</option><option value="90">90 jours</option><option value="0">Définitivement</option></select></label>
      <label>Motif (facultatif)<input v-model="motif" maxlength="200" autocomplete="off" placeholder="Salle en travaux"></label>
    </div>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Ignorer' }}</button></div>
  </form>
</template>
