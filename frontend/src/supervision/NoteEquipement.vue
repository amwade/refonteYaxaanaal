<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import { calWhen, dur, hhmm } from '../commun/outils.js';
import { linkWaiting, offText } from './etat.js';

const p = defineProps({ d: Object });
// [classe, icône, texte] ou null
const note = computed(() => {
  const d = p.d, s = d.status || {};
  if (linkWaiting(d)) return ['', 'info', 'En attente de raccordement'];
  if (!d.online) return ['bad', 'warn', offText()];
  if (s.overtemp) return ['bad', 'warn', 'Surchauffe du module : relais coupé'];
  if (s.timerEndsAt && s.timerEndsAt > Date.now()) return ['', 'clock', `Arrêt dans ${dur((s.timerEndsAt - Date.now()) / 60000)} (à ${hhmm(s.timerEndsAt)})`];
  if (d.offHoursNow && s.output && s.apower >= 3) return ['warn', 'warn', 'En marche hors horaires'];
  if (d.offHours24hWh >= 50) return ['warn', 'warn', `${dur(d.offHours24hMin)} de marche hors horaires sur 24 h`];
  if (d.nextAction) return ['', 'cal', `${d.nextAction.on ? 'Allumage' : 'Arrêt'} programmé ${calWhen(d.nextAction.ts)}`];
  if (d.autoOffAt) return ['', 'clock', `Arrêt automatique chaque jour à ${d.autoOffAt}`];
  return null;
});
</script>

<template><div v-if="note" class="dev-note" :class="note[0]"><Icone :n="note[1]" />{{ note[2] }}</div></template>
