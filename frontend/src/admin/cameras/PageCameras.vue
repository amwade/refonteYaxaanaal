<script setup>
import { onMounted, onUnmounted, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import { HOSTED, S } from '../etat.js';
import { openModal } from '../ui.js';
import CarteCameraAdmin from './CarteCameraAdmin.vue';
import OngletDetections from './OngletDetections.vue';
import OngletVehicules from './OngletVehicules.vue';
import OngletReconnaissance from './OngletReconnaissance.vue';
import { RECO, chargerEtat } from './reco.js';

const ONGLETS = [['cameras', 'Caméras'], ['detections', 'Détections'], ['vehicules', 'Véhicules'], ['reglages', 'Reconnaissance']];
watch(() => [S.page, RECO.onglet], () => { if (S.page === 'cameras' && RECO.onglet !== 'cameras') chargerEtat(); }, { immediate: true });
let minuteur = null;
onMounted(() => { minuteur = setInterval(() => { if (S.page === 'cameras' && RECO.onglet === 'reglages' && !document.hidden) chargerEtat(); }, 5000); });
onUnmounted(() => clearInterval(minuteur));
function fleches(e, i) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const tabs = [...e.currentTarget.parentElement.querySelectorAll('[role=tab]')];
  const n = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
  RECO.onglet = ONGLETS[n][0]; tabs[n].focus();
}
</script>

<template>
  <section class="page" id="page-cameras" :hidden="S.page !== 'cameras'">
    <div class="acc-tabs cam-tabs" role="tablist" aria-label="Vidéosurveillance">
      <button v-for="([k, l], i) in ONGLETS" :key="k" type="button" role="tab" :id="`cam-tab-${k}`" :aria-selected="RECO.onglet === k" :tabindex="RECO.onglet === k ? 0 : -1"
        @click="RECO.onglet = k" @keydown="fleches($event, i)">{{ l }}</button>
    </div>
    <p v-show="RECO.onglet === 'cameras'" class="muted small">Caméras enregistrées sur la passerelle. La vidéo en direct se regarde sur la supervision.</p>
    <div v-show="RECO.onglet === 'cameras'" class="dev-grid cam-adm" id="cam-grid">
      <CarteCameraAdmin v-for="c in S.cameras" :key="c.id" :c="c" />
      <button type="button" class="add-card" data-open="cam" @click="openModal('cam')"><span class="dev-ic"><Icone n="plus" /></span><b>Ajouter une caméra</b><span v-if="HOSTED" class="t">Toutes marques. Choisissez le boîtier du site, saisissez l'adresse et le mot de passe de la caméra : elle est reconnue (ONVIF, sinon RTSP).</span><span v-else class="t">Toutes marques. Les caméras du réseau sont recherchées automatiquement : cochez-en une ou plusieurs, saisissez le mot de passe, elles sont reconnues (ONVIF, sinon RTSP).</span></button>
    </div>
    <OngletDetections v-if="RECO.onglet === 'detections'" />
    <OngletVehicules v-if="RECO.onglet === 'vehicules'" />
    <OngletReconnaissance v-if="RECO.onglet === 'reglages'" />
  </section>
</template>
