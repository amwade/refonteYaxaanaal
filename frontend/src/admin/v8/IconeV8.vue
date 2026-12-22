<script setup>
import { ICONES } from './icones.js';
defineProps({ n: { type: String, required: true }, s: { type: Number, default: 20 } });
</script>
<template>
  <svg :width="s" :height="s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="ICONES[n] || ICONES.grid"></svg>
</template>
