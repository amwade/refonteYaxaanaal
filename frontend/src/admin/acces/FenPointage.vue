<!-- Correction d'un pointage : heures oubliées ou absence justifiée, avec un motif -->
<script setup>
import { ref } from 'vue';
import { toast } from '../../commun/session.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { ptCharger, ptCorriger, ptDate } from './pointage.js';

const MOTIFS = [['oubli', 'Oubli de pointage'], ['conge', 'Congé'], ['mission', 'Mission'], ['maladie', 'Maladie'], ['permission', 'Permission'], ['autre', 'Autre']];
const form = ref(null), ligne = ref(null);
const envoi = useEnvoi('att-fix');
useFenetre('att-fix', (r) => {
  ligne.value = r;
  const f = form.value; f.reset();
  f.arrival.value = r.corrected ? r.arrival : '';
  f.departure.value = r.corrected ? r.departure : '';
  f.reason.value = r.reason || (r.arrival ? 'oubli' : '');
  f.note.value = r.note || '';
});
const envoyer = (body, message) => envoi.envoyer('Enregistrement…', async () => {
  await ptCorriger({ userId: ligne.value.id, date: ligne.value.date, ...body });
  closeModal(); toast(message); await ptCharger();
});
const enregistrer = () => envoyer(Object.fromEntries(new FormData(form.value)), `Pointage de ${ligne.value.name} corrigé`);
const retirer = () => envoyer({}, `Correction retirée pour ${ligne.value.name}`);
</script>

<template>
  <form class="modal" id="m-att-fix" ref="form" :hidden="fenetre.nom !== 'att-fix'" @submit.prevent="enregistrer">
    <h3>Corriger le pointage</h3>
    <p class="muted small" v-if="ligne">{{ ligne.name }}, {{ ptDate(ligne.date) }}. Passages relevés : arrivée {{ ligne.arrival || 'aucune' }}, départ {{ ligne.departure || 'aucun' }}.</p>
    <label>Motif<select name="reason" required><option value="" disabled>Choisir un motif</option><option v-for="[k, l] in MOTIFS" :key="k" :value="k">{{ l }}</option></select></label>
    <div class="form-grid">
      <label>Arrivée à ajouter<input type="time" name="arrival"></label>
      <label>Départ à ajouter<input type="time" name="departure"></label>
    </div>
    <p class="hint">Laissez les heures vides pour justifier une absence. La correction est notée au journal avec votre nom.</p>
    <label>Note (facultatif)<input name="note" maxlength="120"></label>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a">
      <button v-if="ligne?.corrected" type="button" class="btn-link btn-danger" id="pt-unfix" @click="retirer">Retirer la correction</button>
      <span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button>
      <button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button>
    </div>
  </form>
</template>
