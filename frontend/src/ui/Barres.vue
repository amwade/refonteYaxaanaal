<!-- Graphique en barres de la maquette (chart). barres : [{ cle, v, label, titre, hors }] ; v nul = pas de mesure (rien n'est dessiné),
     hors = part consommée hors horaires (dessinée en orange en haut de la barre). Les étiquettes en trop sont espacées. -->
<script setup>
import { computed } from 'vue';
import { nf } from '../commun/outils.js';

const p = defineProps({ barres: { type: Array, required: true }, resume: { type: String, default: 'Graphique' }, dec: { type: Number, default: null }, etiquettes: { type: Number, default: 12 } });
// Haut de l'échelle : juste au-dessus de la plus grande barre, sur un nombre lisible
const haut = computed(() => {
  const m = Math.max(0, ...p.barres.map((b) => b.v || 0));
  if (!m) return 0;
  const pas = 10 ** Math.floor(Math.log10(m));
  return [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 5, 6, 8, 10].map((k) => k * pas).find((x) => x >= m * 1.02) || m;
});
const dec = computed(() => p.dec ?? (haut.value >= 40 ? 0 : haut.value >= 4 ? 1 : 2));
const graduations = computed(() => [1, 0.75, 0.5, 0.25].map((k) => nf(haut.value * k, dec.value)));
const saut = computed(() => Math.max(1, Math.ceil(p.barres.length / p.etiquettes)));
const hauteur = (v) => (haut.value ? `${Math.min(100, ((v || 0) / haut.value) * 100)}%` : '0%');
</script>

<template>
  <div class="chart" role="img" :aria-label="resume">
    <div class="axis"><span v-for="(g, i) in graduations" :key="i">{{ haut ? g : '' }}</span><span>0</span></div>
    <div class="bars"><div v-for="(b, i) in barres" :key="b.cle ?? i" class="bar-slot"><div v-if="b.v != null" class="bar" :class="{ vide: !b.v }" :style="{ height: hauteur(b.v) }" :data-val="b.titre"><div v-if="b.hors > 0" class="bar-hors" :style="{ height: `${Math.min(100, (b.hors / b.v) * 100)}%` }"></div></div><span v-if="i % saut === 0" class="bar-label">{{ b.label }}</span></div></div>
  </div>
</template>
