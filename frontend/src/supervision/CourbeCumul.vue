<!-- Cumul de l'énergie de la période, face à la période précédente quand elle est comparable -->
<script setup>
import { computed } from 'vue';
import { kwh } from '../commun/outils.js';
import { H, axe, hautAxe, vue } from './historique.js';

const par12 = computed(() => H.period === '12m');
const par1 = computed(() => H.period === '1d');
const unite = computed(() => (par1.value ? 'kW' : 'kWh'));
const points = computed(() => vue.value?.cumul || []);
const haut = computed(() => hautAxe(points.value.flatMap((p) => [p.wh, p.avant || 0])));
const x = (i) => (points.value.length > 1 ? (i / (points.value.length - 1)) * 100 : 50);
const y = (wh) => 100 - (wh / 1000 / haut.value) * 100;
const trace = (champ) => points.value.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(p[champ]).toFixed(2)}`).join(' ');
const dernier = computed(() => points.value.at(-1));
const comparee = computed(() => dernier.value?.avant != null);
// point lu : celui qu'on pointe (aujourd'hui n'est pas dans le cumul des jours complets), sinon le dernier
const vu = computed(() => Math.min(H.choisi ?? points.value.length - 1, points.value.length - 1));
const date = (ts) => par1.value ? `${String(new Date(ts).getHours()).padStart(2, '0')} h` : new Date(ts).toLocaleDateString('fr-FR', par12.value ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
const resume = computed(() => par1.value ? `Puissance moyenne de l'heure en cours : ${kwh(dernier.value.wh)} kW${comparee.value ? `, contre ${kwh(dernier.value.avant)} kW hier à la même heure` : ''}` : `Cumul : ${kwh(dernier.value.wh)} kWh${comparee.value ? `, contre ${kwh(dernier.value.avant)} kWh sur la période précédente` : ''}`);
function pointer(e) {
  const r = e.currentTarget.getBoundingClientRect();
  if (r.width) H.choisi = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (points.value.length - 1));
}
</script>

<template>
  <div class="eh-cumul" v-if="points.length > 1">
    <h3 class="eh-t">{{ par1 ? 'Puissance moyenne par heure' : par12 ? 'Cumul depuis le premier mois' : 'Cumul des journées complètes' }}</h3>
    <div class="eh-g">
      <div class="eh-y num" aria-hidden="true"><span>{{ axe(haut) }} {{ unite }}</span><span>{{ axe(haut / 2) }}</span><span>0</span></div>
      <div class="eh-l" role="img" :aria-label="resume" @mousemove="pointer" @click="pointer" @mouseleave="H.choisi = null">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line v-if="H.choisi != null" :x1="x(vu)" :x2="x(vu)" y1="0" y2="100" />
          <path v-if="comparee" class="avant" :d="trace('avant')" />
          <path :d="trace('wh')" />
        </svg>
        <span v-if="comparee" class="eh-pt avant" :style="{ left: `${x(vu)}%`, top: `${y(points[vu].avant)}%` }"></span>
        <span class="eh-pt" :style="{ left: `${x(vu)}%`, top: `${y(points[vu].wh)}%` }"></span>
      </div>
      <div class="eh-lx num" aria-hidden="true"><span>{{ date(points[0].ts) }}</span><span>{{ date(dernier.ts) }}</span></div>
    </div>
    <p class="eh-lect small num">{{ H.choisi != null ? `${par1 ? 'À' : 'Au'} ${date(points[vu].ts)} : ${kwh(points[vu].wh)} ${unite}${comparee ? `, contre ${kwh(points[vu].avant)}` : ''}` : '' }}</p>
    <p class="muted eh-leg num">
      <span v-if="par1"><i class="eh-k l"></i>Aujourd'hui, à {{ date(dernier.ts) }} : {{ kwh(dernier.wh) }} kW</span>
      <span v-else><i class="eh-k l"></i>Cette période : {{ kwh(dernier.wh) }} kWh</span>
      <span v-if="comparee"><i class="eh-k a"></i>{{ par1 ? `Hier à la même heure : ${kwh(dernier.avant)} kW` : `Période précédente : ${kwh(dernier.avant)} kWh` }}</span>
    </p>
  </div>
</template>
