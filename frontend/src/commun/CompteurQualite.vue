<!-- Compteur général : qualité du courant (quatre tuiles), une carte par phase, détail complet replié -->
<script setup>
import { computed } from 'vue';
import TableauPhases from './TableauPhases.vue';
import { nf } from './outils.js';

const p = defineProps({ m: Object });
const e = computed(() => p.m.extra || {});
const v = (x, d, u) => (x == null ? ['–', ''] : [nf(x, d), u]);
const tuiles = computed(() => [
  { k: 'Tension la plus basse', val: v(e.value.vMin, 0, 'V') },
  { k: 'Facteur de puissance', val: v(e.value.pfMin, 2, ''), note: e.value.pfLow === true ? 'Sous le minimum réglé' : e.value.pfLow === false ? 'Au-dessus du minimum réglé' : '', warn: e.value.pfLow === true },
  { k: 'Déséquilibre', val: v(e.value.imbalancePct, 0, '%'), note: e.value.imbalanceHigh === true ? 'Au-dessus du maximum réglé' : e.value.imbalanceHigh === false ? 'Sous le maximum réglé' : '', warn: e.value.imbalanceHigh === true },
  { k: 'Fréquence', val: v(e.value.hz, 2, 'Hz') }
]);
const phases = computed(() => p.m.phases.map((f, i) => ({ nom: `L${i + 1}`, ...f })));
const maxA = computed(() => Math.max(1, ...p.m.phases.map((f) => f.a || 0)));
</script>

<template>
  <div v-if="m.phases.length" class="cq stack">
    <div class="detail-grid cq-tuiles num">
      <div v-for="t in tuiles" :key="t.k" class="metric"><span>{{ t.k }}</span><b>{{ t.val[0] }}<small v-if="t.val[1]">{{ t.val[1] }}</small></b><small v-if="t.note" class="small" :class="t.warn ? 'warn-t' : 'muted'">{{ t.note }}</small></div>
    </div>
    <div class="cq-phases num">
      <div v-for="f in phases" :key="f.nom" class="cq-ph">
        <div class="cq-ph-h"><b>{{ f.nom }}</b><span class="muted small">{{ f.v == null ? '–' : nf(f.v, 0) }} V</span></div>
        <p class="cq-a"><b>{{ f.a == null ? '–' : nf(f.a, 1) }}</b><span class="cv-u">A</span></p>
        <div class="cq-bar" aria-hidden="true"><span :style="{ width: `${Math.round(((f.a || 0) / maxA) * 100)}%` }"></span></div>
        <p class="small muted">{{ nf(f.kw, 2) }} kW<template v-if="f.pf != null"> · facteur {{ nf(f.pf, 2) }}</template></p>
      </div>
    </div>
    <details class="cq-detail">
      <summary>Détail par phase</summary>
      <TableauPhases :m="m" />
    </details>
  </div>
</template>
