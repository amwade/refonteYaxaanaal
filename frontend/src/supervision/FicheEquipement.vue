<script setup>
import { computed, nextTick } from 'vue';
import Icone from '../commun/Icone.vue';
import NoteEquipement from './NoteEquipement.vue';
import { dur, hhmm, kwh, nf, uptime } from '../commun/outils.js';
import { S, bOf, linkWaiting, offText, rOf, siteTariff } from './etat.js';
import { montre } from './lieux.js';
import { METRICS, dessinerAppareil } from './graphiques.js';

const p = defineProps({ d: Object });
const h = computed(() => S.devRange[p.d.id] ?? 24);
const m = computed(() => S.devMetric[p.d.id] ?? 'power');
const meta = computed(() => [p.d.typeLabel, [bOf(p.d), rOf(p.d)].filter(Boolean).join(' › '), p.d.modelLabel, p.d.firmware && `firmware ${p.d.firmware}`].filter(Boolean).join(' · '));
const etat = computed(() => {
  const d = p.d, s = d.status || {}, light = d.type === 'light';
  if (linkWaiting(d)) return ['off', 'En attente de raccordement'];
  if (!d.online) return ['bad', 'Hors ligne'];
  return s.output ? ['on', light ? 'Allumé' : 'En marche'] : ['off', light ? 'Éteint' : 'Arrêté'];
});
const mesures = computed(() => {
  const d = p.d, s = d.status || {};
  const cost = siteTariff() ? ` · ≈ ${nf((d.todayWh / 1000) * siteTariff())} ${S.cfg.currency}` : '';
  return [
    ['Puissance', nf(s.apower, 1), 'W'], ['Tension', nf(s.voltage, 1), 'V'], ['Courant', nf(s.current, 3), 'A'],
    ['Fréquence', nf(s.freq, 1), 'Hz'], ['Facteur de puissance', nf(s.pf, 2), ''], ['Température du module', nf(s.tempC, 1), '°C'],
    ["Énergie aujourd'hui", kwh(d.todayWh), 'kWh' + cost], [`Hier à ${hhmm(Date.now())}`, kwh(d.yesterdaySameTimeWh), 'kWh'],
    ['Hors horaires, 24 h', kwh(d.offHours24hWh), 'kWh'], ['Temps de marche', dur(d.onMinutesToday), "aujourd'hui"],
    ['Module en marche depuis', uptime(s.uptime), '']
  ];
});
async function choisir(carte, v) { carte[p.d.id] = v; await nextTick(); dessinerAppareil(p.d.id); }
</script>

<template>
  <article class="card stack-lg" :id="`det-${d.id}`" :hidden="!montre(d)">
    <div class="dev-h">
      <span class="dev-ic"><Icone :n="d.type" /></span>
      <div class="grow"><h2>{{ d.name }}</h2><div class="dev-m num" data-f="meta">{{ meta }}</div></div>
      <span class="state" :class="etat[0]" data-f="st">{{ etat[1] }}</span>
    </div>
    <div data-f="err"><div v-if="!d.online && !linkWaiting(d)" class="err-line">{{ offText() }}</div><NoteEquipement v-else :d="d" /></div>
    <div class="detail-grid num" data-f="metrics"><div v-for="[l, v, u] in mesures" :key="l" class="metric"><span>{{ l }}</span><b>{{ v }}<small>{{ u }}</small></b></div></div>
    <div class="tools">
      <div class="seg" role="group" aria-label="Mesure" :data-metric-for="d.id"><button v-for="(v, k) in METRICS" :key="k" type="button" :data-m="k" :aria-pressed="k === m" @click="choisir(S.devMetric, k)">{{ v[0] }}</button></div>
      <div class="seg" role="group" aria-label="Période" :data-range-for="d.id"><button v-for="[v, l] in [[6, '6 h'], [24, '24 h'], [168, '7 jours'], [720, '30 jours']]" :key="v" type="button" :data-h="v" :aria-pressed="v === h" @click="choisir(S.devRange, v)">{{ l }}</button></div>
    </div>
    <div><p class="muted small" data-f="ct">{{ S.ct[d.id] }}</p><div class="chart-wrap sm"><canvas></canvas></div></div>
  </article>
</template>
