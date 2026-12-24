<!-- Caméras du site (fonction cameraSection) : une vignette, le nom, la pièce, et « Détails » qui agrandit.
     Marque et modèle : espace client seulement, jamais sur la supervision. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Vignette from './Vignette.vue';
import { SUPERVISION } from '../etat/api.js';
import { cameras } from '../etat/donnees.js';
import { ouvrir } from '../ui/fenetres.js';

const p = defineProps({ limite: { type: Number, default: 0 }, liste: { type: Array, default: null }, direct: { type: String, default: 'sub' }, rythme: { type: Number, default: 2000 } });
const vues = computed(() => { const l = p.liste || cameras.value; return p.limite ? l.slice(0, p.limite) : l; });
const sous = (c) => [c.room, !SUPERVISION && [c.manufacturer, c.model].filter(Boolean).join(' '), c.method === 'rtsp' ? 'RTSP' : c.method === 'onvif' ? 'ONVIF' : ''].filter(Boolean).join(' · ') || 'Caméra du site';
</script>

<template>
  <div v-if="vues.length" class="security-grid"><div v-for="(c, i) in vues" :key="c.id" class="panel"><Vignette :c="c" :no="i + 1" :direct="direct" :rythme="rythme" /><div class="site-row"><div><b>{{ c.name }}</b><span class="small">{{ sous(c) }}</span></div><slot :c="c"><Bouton ico="camera" @click="ouvrir('camera-vue', { id: c.id })">Détails</Bouton></slot></div></div></div>
  <div v-else class="panel empty">Aucune caméra sur ce site.</div>
</template>
