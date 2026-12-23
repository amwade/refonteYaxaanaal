<script setup>
import { computed } from 'vue';
import { kwh } from '../commun/outils.js';
import Barres from '../ui/Barres.vue';

const props = defineProps({ energy: Object });

const measured = computed(() => props.energy?.wh > 0);
const max = computed(() => (measured.value ? Math.max(...props.energy.hours.map((x) => x.wh)) : 0));

// Une barre par heure écoulée et mesurée ; une heure à venir ou sans mesure ne dessine rien, une heure à zéro un trait
const barres = computed(() => {
  const maintenant = new Date().getHours();
  return Array.from({ length: 24 }, (_, h) => {
    const x = measured.value ? props.energy.hours.find((e) => e.h === h) : null;
    if (!x || h > maintenant || !x.measured) return { cle: h, v: null, label: `${h} h` };
    return { cle: h, v: Math.max(0, x.wh) / 1000, hors: (x.offWh || 0) / 1000, label: `${h} h`, titre: `${h} h : ${kwh(x.wh)} kWh` };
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
  <section class="panel">
    <div class="mural-tete"><h2>Aujourd'hui, heure par heure <span>· en orange, hors horaires</span></h2><span class="mural-l" id="w-max">{{ measured ? `${kwh(max)} kWh` : '' }}</span></div>
    <Barres id="w-prof" :barres="barres" :resume="label" :etiquettes="8" :dec="max < 400 ? 3 : null" />
  </section>
</template>
