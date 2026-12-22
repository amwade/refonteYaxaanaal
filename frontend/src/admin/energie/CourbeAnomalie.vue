<!-- Courbe d'une anomalie : une valeur par jour (ou par nuit), la référence en pointillé, les jours concernés cerclés en orange -->
<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { nf } from '../../commun/outils.js';
import { api, enc } from '../api.js';

const p = defineProps({ a: Object });
const data = ref(null), erreur = ref(false), boite = ref(null), W = ref(560);
const H = 140, L = 44, R = 8, T = 18, B = 22;
onMounted(async () => {
  try { data.value = await api(`/anomalies/${enc(p.a.id)}/series`); } catch { erreur.value = true; }
  if (typeof ResizeObserver !== 'undefined' && boite.value) {
    obs = new ResizeObserver(() => { const w = Math.round(boite.value?.clientWidth || 0); if (w >= 200) W.value = w; });
    obs.observe(boite.value);
  }
});
let obs = null;
onUnmounted(() => obs?.disconnect());

const pts = computed(() => (data.value?.points || []));
const ok = computed(() => pts.value.filter((x) => x.v != null).length >= 2);
const unit = computed(() => data.value?.unit || '');
const ref0 = computed(() => data.value?.reference ?? null);
const haut = computed(() => {
  const top = Math.max(1, ...pts.value.map((x) => x.v ?? 0), ref0.value ?? 0) * 1.15;
  const pas = top <= 5 ? 1 : top <= 12 ? 2 : top <= 50 ? 10 : top <= 200 ? 50 : top <= 1000 ? 200 : 500;
  return Math.ceil(top / pas) * pas;
});
const t0 = computed(() => pts.value[0]?.ts), t1 = computed(() => pts.value[pts.value.length - 1]?.ts);
const x = (ts) => L + ((ts - t0.value) / Math.max(1, t1.value - t0.value)) * (W.value - L - R);
const y = (v) => T + (H - T - B) * (1 - v / haut.value);
const ticks = computed(() => [0, 0.5, 1].map((f) => ({ v: Math.round(haut.value * f * 10) / 10, y: y(haut.value * f) })));
const ligne = computed(() => {
  let d = '', ouvert = false;
  for (const q of pts.value) {
    if (q.v == null) { ouvert = false; continue; }
    d += `${ouvert ? 'L' : 'M'}${x(q.ts).toFixed(1)} ${y(q.v).toFixed(1)}`; ouvert = true;
  }
  return d;
});
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const resume = computed(() => `Courbe sur ${pts.value.length} jours${ref0.value != null ? `, référence ${nf(ref0.value, unit.value === 'kW' || unit.value === 'h' ? 1 : 0)} ${unit.value}` : ''}, ${pts.value.filter((q) => q.flagged).length} jour${pts.value.filter((q) => q.flagged).length > 1 ? 's' : ''} concerné${pts.value.filter((q) => q.flagged).length > 1 ? 's' : ''}.`);
</script>

<template>
  <div ref="boite" class="anom-chart">
    <svg v-if="ok" :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" role="img" :aria-label="resume">
      <g class="cc-grid"><template v-for="t in ticks" :key="t.v"><line :x1="L" :x2="W - R" :y1="t.y" :y2="t.y" /><text :x="L - 6" :y="t.y + 4" text-anchor="end">{{ nf(t.v, 0) }}</text></template></g>
      <text class="cc-unit" :x="L - 6" :y="9" text-anchor="end">{{ unit }}</text>
      <line v-if="ref0 != null" class="an-ref" :x1="L" :x2="W - R" :y1="y(ref0)" :y2="y(ref0)" />
      <path class="an-line" :d="ligne" fill="none" />
      <template v-for="q in pts" :key="q.ts"><circle v-if="q.flagged && q.v != null" class="an-flag" :cx="x(q.ts)" :cy="y(q.v)" r="4.5" /></template>
      <text class="cc-x" :x="L" :y="H - 6">{{ jour(t0) }}</text>
      <text class="cc-x" :x="W - R" :y="H - 6" text-anchor="end">{{ jour(t1) }}</text>
    </svg>
    <p v-else-if="erreur" class="muted small">Courbe indisponible pour le moment.</p>
    <p v-else-if="data" class="muted small">Pas assez de points pour tracer une courbe.</p>
    <p v-else class="muted small">Chargement de la courbe…</p>
    <p v-if="ok" class="an-legend small muted"><span class="an-k an-k-ref"></span>Référence <span class="an-k an-k-flag"></span>Jours concernés</p>
  </div>
</template>
