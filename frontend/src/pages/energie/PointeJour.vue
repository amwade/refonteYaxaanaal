<!-- Énergie du jour en pointe et hors pointe, et part que des modules suivent -->
<script setup>
import { computed } from 'vue';
import Jauge from '../../ui/Jauge.vue';
import Panneau from '../../ui/Panneau.vue';
import { nf } from '../../commun/outils.js';
import { enPointe, heure, kwh } from './compteur.js';

const p = defineProps({ m: { type: Object, required: true } });
const c = computed(() => p.m.contract), t = computed(() => p.m.today || {});
const total = computed(() => (t.value.peakKwh || 0) + (t.value.offKwh || 0));
const part = (x) => (total.value > 0 ? (x / total.value) * 100 : 0);
const sous = computed(() => `${enPointe(c.value) ? 'En pointe maintenant' : 'Hors pointe maintenant'} · pointe de ${heure(c.value.peakStart)} à ${heure(c.value.peakEnd)}`);
const usage = (x) => `${kwh(x)}${total.value > 0 ? ` · ${nf(part(x))} %` : ''}`;
// Jamais d'écart si les équipements suivis dépassent le compteur : les deux relevés ne sont alors pas comparables
const suivi = computed(() => (p.m.trackedKwh != null && t.value.kwh > 0 && p.m.trackedKwh <= t.value.kwh ? { kwh: p.m.trackedKwh, autre: t.value.kwh - p.m.trackedKwh } : null));
</script>

<template>
  <Panneau titre="Heures de pointe" :sous="sous">
    <Jauge libelle="Aujourd'hui, en pointe" :valeur="usage(t.peakKwh)" :pct="part(t.peakKwh || 0)" couleur="#f59e0b" />
    <Jauge libelle="Aujourd'hui, hors pointe" :valeur="usage(t.offKwh)" :pct="part(t.offKwh || 0)" />
    <div v-if="suivi" class="meter-balance"><span>Équipements suivis</span><b>{{ kwh(suivi.kwh) }}</b><span>Non suivi par des modules</span><b>{{ kwh(suivi.autre) }} · {{ nf((suivi.autre / t.kwh) * 100) }} %</b></div>
  </Panneau>
</template>
