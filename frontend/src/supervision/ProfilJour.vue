<!-- Énergie heure par heure depuis minuit (hors horaires en orange). Rien d'affiché sans donnée. -->
<script setup>
import { computed } from 'vue';
import { kwh, plural } from '../commun/outils.js';
import { S } from './etat.js';

const visible = computed(() => S.energy?.wh > 0);
const max = computed(() => Math.max(...S.energy.hours.map((x) => x.wh)));
const barres = computed(() => {
  if (!visible.value) return [];
  const nowH = new Date().getHours();
  return S.energy.hours.map((x) => {
    const lab = `${x.h} h à ${x.h + 1} h`;
    if (x.h > nowH || !x.measured) return { h: x.h, classe: 'nm', titre: `${lab} : ${x.h > nowH ? 'à venir' : 'pas de mesure'}` };
    if (!(x.wh > 0)) return { h: x.h, classe: 'z', titre: `${lab} : 0 kWh` };
    return { h: x.h, hauteur: `${Math.max(4, (x.wh / max.value) * 100)}%`, off: x.offWh, on: x.wh - x.offWh,
      titre: `${lab} : ${kwh(x.wh)} kWh${x.offWh > 0 ? `, dont ${kwh(x.offWh)} hors horaires` : ''}` };
  });
});
const description = computed(() => {
  if (!visible.value) return undefined;
  const v = S.energy, nowH = new Date().getHours();
  const top = v.hours.reduce((a, x) => (x.wh > a.wh ? x : a)), gaps = v.hours.filter((x) => x.h < nowH && !x.measured).length;
  return `Énergie heure par heure depuis minuit : ${kwh(v.wh)} kWh, dont ${kwh(v.offWh)} kWh hors horaires. `
    + `Heure la plus chargée : ${top.h} h à ${top.h + 1} h, ${kwh(top.wh)} kWh.${gaps ? ` Pas de mesure pendant ${gaps} ${plural(gaps, 'heure')}.` : ''}`;
});
</script>

<template>
  <div class="prof" id="prof" role="img" :aria-label="description" :hidden="!visible">
    <span class="prof-m num" id="prof-m">{{ visible ? `${kwh(max)} kWh` : '' }}</span>
    <div class="prof-b" id="prof-b">
      <span v-for="b in barres" :key="b.h" :class="b.classe" :style="b.hauteur ? { height: b.hauteur } : undefined" :title="b.titre"><i v-if="b.off > 0" class="o" :style="{ flexGrow: b.off }"></i><i v-if="b.on > 0" :style="{ flexGrow: b.on }"></i></span>
    </div>
    <div class="prof-x num" aria-hidden="true"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div>
  </div>
</template>
