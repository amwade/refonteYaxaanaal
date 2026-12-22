<script setup>
import { computed, nextTick } from 'vue';
import Icone from '../commun/Icone.vue';
import { nf, senIcon, senPill } from '../commun/outils.js';
import { S, bOf, matches, rOf, when } from './etat.js';
import { dessinerCapteur } from './graphiques.js';

const p = defineProps({ s: Object });
const h = computed(() => S.senRange[p.s.id] ?? 24);
const meta = computed(() => [p.s.kindLabel, [bOf(p.s), rOf(p.s)].filter(Boolean).join(' › ')].filter(Boolean).join(' · '));
const pastille = computed(() => senPill(p.s));
const mesures = computed(() => {
  const s = p.s, v = s.values || {};
  const lim = s.tempMin == null && s.tempMax == null ? ['aucun', ''] : [[s.tempMin, s.tempMax].map((x) => (x == null ? '–' : nf(x, Number.isInteger(x) ? 0 : 1))).join(' à '), '°C'];
  return s.kind === 'motion'
    ? [['Mouvement', s.motion == null ? '–' : s.motion ? 'En cours' : 'Aucun', ''], ['Dernier mouvement', s.motionAt ? when(s.motionAt) : '–', ''],
      ['Luminosité', nf(v.illuminance), 'lx'], ['Pile', nf(v.battery), '%'], ['Dernière mesure', s.heardAt ? when(s.heardAt) : '–', '']]
    : [['Température', nf(v.temperature, 1), '°C'], ['Humidité', nf(v.humidity), '%'], ['Pile', nf(v.battery), '%'],
      ['Dernière mesure', s.heardAt ? when(s.heardAt) : '–', ''], ["Seuils d'alerte", lim[0], lim[1]]];
});
async function periode(v) { S.senRange[p.s.id] = v; await nextTick(); dessinerCapteur(p.s.id); }
</script>

<template>
  <article class="card stack-lg" :id="`sdet-${s.id}`" :hidden="!matches(s)">
    <div class="dev-h">
      <span class="dev-ic"><Icone :n="senIcon(s)" /></span>
      <div class="grow"><h2>{{ s.name }}</h2><div class="dev-m" data-f="meta">{{ meta }}</div></div>
      <span class="state" :class="pastille[0]" data-f="st">{{ pastille[1] }}</span>
    </div>
    <div class="detail-grid num" data-f="metrics"><div v-for="[l, x, u] in mesures" :key="l" class="metric"><span>{{ l }}</span><b>{{ x }}<small>{{ u }}</small></b></div></div>
    <div class="tools"><div class="seg" role="group" aria-label="Période" :data-sen-range="s.id"><button v-for="[v, l] in [[24, '24 h'], [168, '7 jours'], [720, '30 jours']]" :key="v" type="button" :data-h="v" :aria-pressed="v === h" @click="periode(v)">{{ l }}</button></div></div>
    <div><p class="muted small" data-f="ct">{{ S.senCt[s.id] }}</p><div class="chart-wrap sm"><canvas role="img" :aria-label="`Courbe de ${s.name}`"></canvas></div>
      <p class="empty muted small" data-f="empty" :hidden="!S.senVide[s.id]">Pas encore de mesure sur cette période : l'historique se remplit à chaque relevé du capteur.</p></div>
  </article>
</template>
