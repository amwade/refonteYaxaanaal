<!-- Jauge horizontale de la maquette (usage-row) : libellé, valeur et part en pour cent -->
<script setup>
import { computed } from 'vue';

const p = defineProps({ libelle: { type: String, default: '' }, valeur: { type: String, default: '' }, pct: { type: Number, default: 0 }, couleur: { type: String, default: '#16a6a0' } });
const part = computed(() => Math.max(0, Math.min(100, Math.round(p.pct || 0))));
</script>

<template>
  <div class="usage-row"><div v-if="libelle || valeur" class="control-row"><b>{{ libelle }}</b><span>{{ valeur }}</span></div>
    <div class="phase-gauge" role="progressbar" :aria-label="libelle || 'Part'" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="part"><div :style="{ width: `${part}%`, background: couleur }"></div></div></div>
</template>
