<!-- Compteur principal à la fin de la liste des équipements (fonctions deviceCard et deviceTable, mainMeter) : carte, ou ligne du tableau -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Ico from '../../ui/Ico.vue';
import Pastille from '../../ui/Pastille.vue';
import { aller } from '../../coque/navigation.js';
import { typeCompteur, watts } from '../../etat/equipements.js';

const p = defineProps({ m: { type: Object, required: true }, ligne: Boolean, action: { type: Boolean, default: true } });
const etat = computed(() => (p.m.online ? ['good', 'En ligne'] : p.m.state === 'waiting' ? ['', 'À raccorder'] : ['warn', 'Hors ligne']));
const w = computed(() => (p.m.online && p.m.powerKw != null ? watts(p.m.powerKw * 1000) : '–'));
</script>

<template>
  <tr v-if="ligne"><td><div class="cell-flex"><span class="device-logo"><Ico n="zap" :s="17" /></span><b>{{ m.name }}</b></div></td><td>{{ m.brand || typeCompteur(m) }}<br><span class="small">{{ m.protocol || 'Arrivée électrique' }}</span></td><td>–</td>
    <td><Pastille :ton="etat[0]" point>{{ m.online ? 'Compteur général' : etat[1] }}</Pastille></td><td>{{ w }}</td><td v-if="action"><Bouton ico="zap" @click="aller('energy-meter')">Détails</Bouton></td></tr>
  <div v-else class="panel device" :class="{ on: m.online }"><div class="device-top"><div class="device-logo"><Ico n="zap" :s="23" /></div><Pastille :ton="etat[0]">{{ etat[1] }}</Pastille></div>
    <div><strong>{{ m.name }}</strong><div class="brand-line">{{ [m.brand, 'Arrivée électrique du site'].filter(Boolean).join(' · ') }}</div></div>
    <div class="device-footer"><span class="state-label">{{ w }} · {{ typeCompteur(m) }}</span><span class="small">{{ m.protocol || '' }}</span></div><Bouton ico="zap" @click="aller('energy-meter')">Détails du compteur</Bouton></div>
</template>
