<!-- Mesures d'un compteur général triphasé : une ligne par phase, le total, puis fréquence, neutre, déséquilibre et énergies.
     Seules les valeurs données par le compteur sont affichées : une valeur absente est « – ». -->
<script setup>
import { computed } from 'vue';
import { nf } from './outils.js';

const p = defineProps({ m: Object }); // compteur tel que le rend /meters
const v = (x, d = 1) => (x == null ? '–' : nf(x, d));
const lignes = computed(() => p.m.phases.map((f, i) => ({ nom: `L${i + 1}`, ...f })));
const e = computed(() => p.m.extra || {});
const autres = computed(() => [
  ['Fréquence', e.value.hz == null ? '–' : nf(e.value.hz, 2), 'Hz'],
  ['Courant de neutre', e.value.neutralA == null ? '–' : nf(e.value.neutralA, 1), 'A'],
  ['Déséquilibre des courants', e.value.imbalancePct == null ? '–' : nf(e.value.imbalancePct, 0), e.value.imbalancePct == null ? '' : '%'],
  ['Énergie consommée (compteur)', e.value.inKwh == null ? '–' : nf(e.value.inKwh, e.value.inKwh < 1000 ? 1 : 0), 'kWh'],
  ['Énergie réinjectée (compteur)', e.value.outKwh == null ? '–' : nf(e.value.outKwh, e.value.outKwh < 1000 ? 1 : 0), 'kWh']
]);
</script>

<template>
  <div v-if="m.phases.length" class="stack phases-bloc">
    <div class="zone-wrap">
      <table class="zones num phases-t">
        <caption class="sr">Mesures par phase</caption>
        <thead><tr><th scope="col">Phase</th><th scope="col" class="r">Tension (V)</th><th scope="col" class="r">Courant (A)</th><th scope="col" class="r">Active (kW)</th><th scope="col" class="r">Apparente (kVA)</th><th scope="col" class="r">Facteur de puissance</th></tr></thead>
        <tbody>
          <tr v-for="f in lignes" :key="f.nom"><td>{{ f.nom }}</td><td class="r">{{ v(f.v, 0) }}</td><td class="r">{{ v(f.a, 1) }}</td><td class="r">{{ v(f.kw, 2) }}</td><td class="r">{{ v(f.kva, 2) }}</td><td class="r">{{ v(f.pf, 2) }}</td></tr>
          <tr class="phases-total"><td>Total</td><td class="r">–</td><td class="r">{{ v(e.totalA, 1) }}</td><td class="r">{{ m.powerKw == null ? '–' : nf(m.powerKw, 2) }}</td><td class="r">{{ v(e.totalKva, 2) }}</td><td class="r">–</td></tr>
        </tbody>
      </table>
    </div>
    <div class="detail-grid num"><div v-for="[k, val, u] in autres" :key="k" class="metric"><span>{{ k }}</span><b>{{ val }}<small v-if="u">{{ u }}</small></b></div></div>
  </div>
</template>
