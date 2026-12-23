<!-- QR code de la double authentification. La passerelle le donne en SVG : seuls son cadre et son tracé sont repris, rien n'est inséré comme HTML -->
<script setup>
import { computed } from 'vue';

const props = defineProps({ svg: { type: String, default: '' } });
const qr = computed(() => {
  const vb = props.svg.match(/viewBox="0 0 (\d{1,3}) (\d{1,3})"/), d = props.svg.match(/<path fill="currentColor" d="([Mhvz0-9 -]+)"\/>/);
  return vb && d ? { vb: `0 0 ${vb[1]} ${vb[2]}`, d: d[1] } : null;
});
</script>

<template>
  <svg v-if="qr" :viewBox="qr.vb" shape-rendering="crispEdges" role="img" aria-label="QR code à scanner avec l'application d'authentification"><path fill="currentColor" :d="qr.d" /></svg>
</template>
