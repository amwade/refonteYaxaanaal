<script setup>
import { computed, nextTick } from 'vue';
import Icone from '../commun/Icone.vue';
import CarteCamera from './CarteCamera.vue';
import { BACK, S, snapTick } from './etat.js';

const note = computed(() => {
  const v = S.video, has = S.cameras.length > 0;
  if (!S.videoLue) return "Image fixe de chaque caméra, actualisée toutes les 2 secondes. Cliquez sur une image pour l'agrandir.";
  if (!v.installed) return "Vidéo en continu indisponible : go2rtc n'est pas installé sur la passerelle (voir README, § 9). Image fixe de chaque caméra, actualisée toutes les 2 secondes.";
  if (!has) return 'Vidéo en direct sur le réseau local dès la première caméra ajoutée (WebRTC, sinon MSE).';
  if (!v.running) return `Vidéo en continu indisponible${v.error ? ` : ${v.error}` : ' pour le moment'}. Image fixe de chaque caméra, actualisée toutes les 2 secondes.`;
  if (S.camMode === 'live') return "Vidéo en direct sur le réseau local (WebRTC, sinon MSE). Les vidéos hors de l'écran sont mises en pause. Cliquez sur une vidéo pour l'agrandir.";
  return "Image fixe de chaque caméra, actualisée toutes les 2 secondes. Cliquez sur une image pour l'agrandir.";
});
async function mode(m) {
  S.camMode = m; localStorage.setItem('yax.camMode', m);
  await nextTick(); snapTick();
}
</script>

<template>
  <section class="page" id="page-cameras" :hidden="S.page !== 'cameras'">
    <div class="cam-tools">
      <p class="muted small" id="cam-note">{{ note }}</p>
      <a v-if="S.cameras.length" class="btn-ghost sm mur-lien" href="/mur-cameras"><Icone n="screen" />Mur de caméras</a>
      <div class="seg" id="cam-mode" role="group" aria-label="Affichage des caméras" :hidden="!S.cameras.length || !S.video.running">
        <button type="button" data-cam-mode="live" :aria-pressed="S.camMode === 'live'" @click="mode('live')">Vidéo en direct</button>
        <button type="button" data-cam-mode="snap" :aria-pressed="S.camMode === 'snap'" @click="mode('snap')">Images fixes</button>
      </div>
    </div>
    <div class="cam-grid" id="cam-grid">
      <template v-if="S.lu">
        <CarteCamera v-for="c in S.cameras" :key="c.id" :c="c" />
        <div v-if="!S.cameras.length" class="card muted">Aucune caméra. Les caméras s'ajoutent dans le <a :href="`${BACK}#cameras`">back-office</a>.</div>
      </template>
    </div>
  </section>
</template>
