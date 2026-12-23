<script setup>
import { computed } from 'vue';
import { kwh, nf } from '../commun/outils.js';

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
  <section class="kpis" aria-label="Consommation du site">
    <div class="panel kpi"><span class="mural-l">Puissance maintenant</span><div class="value"><span id="w-power">{{ devices.length ? nf(power) : '–' }}</span><span class="mural-u">W</span></div></div>
    <div class="panel kpi"><span class="mural-l">Aujourd'hui</span><div class="value"><span id="w-today">{{ ready ? kwh(today) : '–' }}</span><span class="mural-u">kWh</span></div><span class="mural-l" id="w-today-s">{{ todayCost }}</span></div>
    <div class="panel kpi"><span class="mural-l" id="w-save-l">{{ saveLabel }}</span><div class="value"><span id="w-save">{{ saveValue }}</span><span class="mural-u" id="w-save-u">{{ saveUnit }}</span></div></div>
  </section>
</template>
