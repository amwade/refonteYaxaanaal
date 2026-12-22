<!-- « Nouveau planning » (reference/index.html, newSchedule) : choix de l'équipement, puis la fenêtre Planning existante -->
<script setup>
import { computed, ref } from 'vue';
import { S } from '../etat.js';
import { closeModal, fenetre, openModal, useFenetre } from '../ui.js';
import { auSite, lieu, ordreLieu } from './donnees.js';

const aPlanning = (d) => Boolean(d.planning || d.autoOffAt);
// Équipements à relais du site affiché, ceux sans planning d'abord
const liste = computed(() => S.devices.filter((d) => auSite(d) && d.relay).sort((a, b) => aPlanning(a) - aPlanning(b) || ordreLieu(a, b)));
const choix = ref('');
useFenetre('v8plan', () => { choix.value = liste.value[0]?.id || ''; });
const continuer = () => { if (choix.value) openModal('plan', { id: choix.value }); };
</script>

<template>
  <form class="modal" id="m-v8plan" :hidden="fenetre.nom !== 'v8plan'" @submit.prevent="continuer">
    <h3>Nouveau planning</h3>
    <p class="muted small">Choisissez l'équipement à programmer. Son planning suit les horaires du site ou des horaires propres ; il ne commande que les relais.</p>
    <label v-if="liste.length">Équipement<select v-model="choix" name="device" required>
      <option v-for="d in liste" :key="d.id" :value="d.id">{{ [d.name, lieu(d)].filter(Boolean).join(' · ') }}{{ aPlanning(d) ? ' (planning en place)' : '' }}</option>
    </select></label>
    <p v-else class="form-err">Aucun équipement à relais sur ce site : un module de mesure seule ne se programme pas.</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="!choix">Continuer</button></div>
  </form>
</template>
