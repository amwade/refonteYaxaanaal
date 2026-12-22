<script setup>
import { computed } from 'vue';
import { kwh } from '../commun/format.js';

const props = defineProps({ energy: Object });

const measured = computed(() => props.energy?.wh > 0);
const max = computed(() => (measured.value ? Math.max(...props.energy.hours.map((x) => x.wh)) : 0));

const bars = computed(() => {
  if (!measured.value) return [];
  const nowH = new Date().getHours();
  return props.energy.hours.map((x) => {
    if (x.h > nowH || !x.measured) return { h: x.h, cls: 'nm' };
    if (!(x.wh > 0)) return { h: x.h, cls: 'z' };
    return { h: x.h, height: `${Math.max(4, (x.wh / max.value) * 100)}%`, off: x.offWh, on: x.wh - x.offWh };
  });
});

const label = computed(() => {
  const v = props.energy;
  if (!v) return 'Énergie heure par heure : en attente des mesures';
  if (!measured.value) return "Énergie heure par heure : pas encore de consommation mesurée aujourd'hui";
  const top = v.hours.reduce((a, x) => (x.wh > a.wh ? x : a));
  return `Énergie heure par heure depuis minuit : ${kwh(v.wh)} kWh, dont ${kwh(v.offWh)} kWh hors horaires. Heure la plus chargée : ${top.h} h à ${top.h + 1} h, ${kwh(top.wh)} kWh.`;
});
</script>

<template>
  <section class="wall-c wall-p">
    <h2>Aujourd'hui, heure par heure <span>· en orange, hors horaires</span></h2>
    <div class="wall-prof" id="w-prof" role="img" :aria-label="label">
      <span class="wall-max num" id="w-max">{{ measured ? `${kwh(max)} kWh` : '' }}</span>
      <div class="wall-bars" id="w-bars">
        <span v-for="b in bars" :key="b.h" :class="b.cls" :style="b.height ? { height: b.height } : null">
          <i v-if="b.off > 0" class="o" :style="{ flexGrow: b.off }"></i>
          <i v-if="b.on > 0" :style="{ flexGrow: b.on }"></i>
        </span>
      </div>
      <div class="wall-x num" aria-hidden="true"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div>
    </div>
  </section>
</template>
