<script setup>
import { computed } from 'vue';
import { nf, plural, when } from '../commun/format.js';

const props = defineProps({ devices: Array, ready: Boolean });

// Même règle que la supervision : en marche, hors horaires, au-dessus du seuil de marche
const isWarn = (d) => d.online && d.status?.output && d.offHoursNow && (d.status.apower || 0) >= (d.onThresholdW ?? 3);
const warn = computed(() => props.devices.filter(isWarn).sort((a, b) => (b.status.apower || 0) - (a.status.apower || 0)));
const shown = computed(() => warn.value.slice(0, 4));
const since = (d) => d.offHoursSince ?? d.stateSince;

const more = computed(() => warn.value.length - shown.value.length);
const note = computed(() => {
  if (!props.ready) return '';
  if (warn.value.length) return `et ${more.value} ${plural(more.value, 'autre')}`;
  return props.devices.length ? 'Aucun équipement en marche hors horaires.' : 'Aucun équipement sur ce site.';
});
const noteHidden = computed(() => !props.ready || (warn.value.length > 0 && more.value === 0));
</script>

<template>
  <section class="wall-c wall-o" :class="{ 'is-warn': warn.length }" id="w-off" aria-labelledby="w-off-t">
    <h2 id="w-off-t">En marche hors horaires</h2>
    <ul id="w-off-l">
      <li v-for="d in shown" :key="d.id"><b>{{ d.name }}</b><span class="num">{{ nf(d.status.apower) }} W{{ since(d) ? ` depuis ${when(since(d))}` : '' }}</span></li>
    </ul>
    <p id="w-off-n" :hidden="noteHidden">{{ note }}</p>
  </section>
</template>
