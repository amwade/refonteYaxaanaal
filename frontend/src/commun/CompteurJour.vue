<!-- Compteur général : énergie du jour en pointe et hors pointe, créneau de pointe, part non suivie par des modules -->
<script setup>
import { computed } from 'vue';
import { nf } from './outils.js';

const p = defineProps({ m: Object });
const energie = (v) => nf(v, v < 100 ? 1 : 0);
const min = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const enPointe = computed(() => {
  const d = new Date(), t = d.getHours() * 60 + d.getMinutes(), a = min(p.m.contract.peakStart), b = min(p.m.contract.peakEnd);
  return a <= b ? t >= a && t < b : t >= a || t < b;
});
const hh = (s) => s.replace(':', ' h ').replace(/ h 00$/, ' h');
const t = computed(() => p.m.today);
const total = computed(() => t.value.peakKwh + t.value.offKwh);
const partPointe = computed(() => (total.value > 0 ? Math.round((t.value.peakKwh / total.value) * 100) : 0));
// Écart entre le compteur et les équipements suivis : seulement si les deux sont lus et cohérents (équipements suivis seulement)
const suivi = computed(() => (p.m.trackedKwh != null && t.value.kwh > 0 && p.m.trackedKwh <= t.value.kwh
  ? { kwh: p.m.trackedKwh, autre: Math.round((t.value.kwh - p.m.trackedKwh) * 10) / 10, pct: Math.round(((t.value.kwh - p.m.trackedKwh) / t.value.kwh) * 100) } : null));
</script>

<template>
  <div class="cj stack">
    <p class="small"><b>{{ enPointe ? 'En pointe maintenant' : 'Hors pointe maintenant' }}</b> <span class="muted">· pointe de {{ hh(m.contract.peakStart) }} à {{ hh(m.contract.peakEnd) }}</span></p>
    <div v-if="total > 0" class="cj-bar" role="img" :aria-label="`Aujourd'hui : ${energie(t.peakKwh)} kWh en pointe et ${energie(t.offKwh)} kWh hors pointe`">
      <span class="cj-pointe" :style="{ width: `${partPointe}%` }"></span>
    </div>
    <p class="small num muted">Aujourd'hui : {{ energie(t.peakKwh) }} kWh en pointe ({{ partPointe }} %), {{ energie(t.offKwh) }} kWh hors pointe</p>
    <p v-if="suivi" class="small num muted">Dont {{ energie(suivi.kwh) }} kWh suivis par des modules ; {{ energie(suivi.autre) }} kWh ({{ suivi.pct }} %) ne sont pas suivis. Équipements suivis seulement.</p>
  </div>
</template>
