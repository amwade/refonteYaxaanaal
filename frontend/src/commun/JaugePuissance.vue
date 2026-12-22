<!-- Puissance appelée face à la puissance souscrite : barre et repère de la souscription, chiffres en toutes lettres à côté -->
<script setup>
import { computed } from 'vue';
import { nf } from './outils.js';

const p = defineProps({ m: Object }); // compteur tel que le rend /meters
const souscrit = computed(() => p.m.contract.subscribedKw);
const echelle = computed(() => Math.max((souscrit.value || 0) * 1.2, p.m.avgKw || 0));
const part = (kw) => `${Math.min(100, (kw / echelle.value) * 100)}%`;
const niveau = computed(() => (p.m.pct > 100 ? 'bad' : p.m.pct >= p.m.contract.alertPct ? 'warn' : ''));
const texte = computed(() => (p.m.pct > 100 ? 'Puissance souscrite dépassée' : p.m.pct >= p.m.contract.alertPct ? 'Proche de la puissance souscrite' : 'Sous le seuil d\'alerte'));
</script>

<template>
  <div class="jauge" v-if="souscrit && m.avgKw != null">
    <div class="jauge-b" role="img" :aria-label="`${nf(m.avgKw, 1)} kW pour ${nf(souscrit, 0)} kW souscrits, ${texte.toLowerCase()}`">
      <span class="jauge-v" :class="niveau" :style="{ width: part(m.avgKw) }"></span>
      <span class="jauge-r" :style="{ left: part(souscrit) }"></span>
    </div>
    <p class="small num" :class="niveau ? `${niveau}-t` : 'muted'">{{ m.pct }} % de {{ nf(souscrit, souscrit % 1 ? 1 : 0) }} kW souscrits · {{ texte }}</p>
  </div>
</template>
