<script setup>
import { computed } from 'vue';
import { kwh, nf } from '../commun/format.js';

const props = defineProps({ devices: Array, ready: Boolean, cfg: Object, savings: Object });

const power = computed(() => props.devices.filter((d) => d.online).reduce((a, d) => a + (d.status?.apower || 0), 0));
const today = computed(() => props.devices.reduce((a, d) => a + (d.todayWh || 0), 0));
const todayCost = computed(() => (props.ready && props.cfg.tariffPerKwh
  ? `≈ ${nf((today.value / 1000) * props.cfg.tariffPerKwh)} ${props.cfg.currency || 'FCFA'}` : ''));

const money = computed(() => props.savings?.savedCost != null);
const saveLabel = computed(() => (props.savings ? `Économisé en ${props.savings.label.replace(/\s\d{4}$/, '')}` : 'Économisé ce mois'));
const saveValue = computed(() => (!props.savings ? '–' : money.value ? nf(props.savings.savedCost) : kwh(props.savings.savedWh)));
const saveUnit = computed(() => (!props.savings ? 'FCFA' : money.value ? props.savings.currency : 'kWh'));
</script>

<template>
  <section class="wall-k" aria-label="Consommation du site">
    <div class="wall-c"><span class="wall-l">Puissance maintenant</span><span class="wall-v num"><span id="w-power">{{ devices.length ? nf(power) : '–' }}</span><small>W</small></span></div>
    <div class="wall-c"><span class="wall-l">Aujourd'hui</span><span class="wall-v num"><span id="w-today">{{ ready ? kwh(today) : '–' }}</span><small>kWh</small></span><span class="wall-l num" id="w-today-s">{{ todayCost }}</span></div>
    <div class="wall-c"><span class="wall-l" id="w-save-l">{{ saveLabel }}</span><span class="wall-v num"><span id="w-save">{{ saveValue }}</span><small id="w-save-u">{{ saveUnit }}</small></span></div>
  </section>
</template>
