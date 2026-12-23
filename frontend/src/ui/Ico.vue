<!-- Icône au trait de la maquette (fonction ico) -->
<script setup>
import { h } from 'vue';
import { ICONES } from './icones.js';

const p = defineProps({ n: { type: String, required: true }, s: { type: [Number, String], default: 20 } });
const Dessin = () => (ICONES[p.n] || ICONES.devices).map(([balise, attributs]) => h(balise, attributs));
</script>

<template>
  <svg :width="s" :height="s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><Dessin /></svg>
</template>
