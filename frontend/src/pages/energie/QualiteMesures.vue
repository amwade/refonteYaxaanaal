<!-- Mesures du compteur qui disent la qualité du courant. Un jugement n'est donné que si un seuil est réglé dans l'abonnement. -->
<script setup>
import { computed } from 'vue';
import Panneau from '../../ui/Panneau.vue';
import { nf } from '../../commun/outils.js';

const p = defineProps({ m: { type: Object, required: true } });
const e = computed(() => p.m.extra || {}), trois = computed(() => (p.m.phaseCount ?? 3) === 3);
const v = (x, d, u) => (x == null ? '–' : `${nf(x, d)} ${u}`.trim());
const juge = (x, haut, bas) => (x == null ? null : x ? { t: haut, c: 'warn' } : { t: bas, c: '' });
const tuiles = computed(() => [
  { k: trois.value ? 'Tension la plus basse' : 'Tension', v: v(e.value.vMin, 1, 'V') },
  { k: trois.value ? 'Facteur de puissance le plus bas' : `Facteur de puissance${e.value.calculated?.includes('pf') ? ' (calculé)' : ''}`, v: v(e.value.pfMin, 2, ''), j: juge(e.value.pfLow, 'Sous le minimum réglé', 'Au-dessus du minimum réglé') },
  ...(trois.value ? [{ k: 'Déséquilibre des courants', v: v(e.value.imbalancePct, 0, '%'), j: juge(e.value.imbalanceHigh, 'Au-dessus du maximum réglé', 'Sous le maximum réglé') }, { k: 'Courant total', v: v(e.value.totalA, 2, 'A') }] : []),
  { k: 'Fréquence', v: v(e.value.hz, 2, 'Hz') },
  ...(e.value.calculated?.includes('kwh') || p.m.delayed ? [] : [{ k: 'Énergie comptée par le module', v: v(e.value.inKwh, 1, 'kWh') }]),
  ...(e.value.outKwh > 0 ? [{ k: 'Énergie réinjectée', v: v(e.value.outKwh, 1, 'kWh') }] : [])
]);
</script>

<template>
  <Panneau titre="Qualité des mesures" :sous="trois ? 'Écarts entre les trois phases' : 'Mesures de la phase'">
    <div class="meter-totals bilan"><div v-for="t in tuiles" :key="t.k"><span>{{ t.k }}</span><strong :class="t.j?.c">{{ t.v }}</strong><span v-if="t.j" :class="t.j.c">{{ t.j.t }}</span></div></div>
  </Panneau>
</template>
