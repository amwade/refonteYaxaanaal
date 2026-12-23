<!-- Une ligne du journal (event-row). Sur la supervision, le détail n'est pas repris : il peut contenir une donnée technique. -->
<script setup>
import { computed } from 'vue';
import Ico from '../ui/Ico.vue';
import { SUPERVISION } from '../etat/api.js';
import { quand } from '../etat/equipements.js';

const p = defineProps({ e: { type: Object, required: true }, nouveau: Boolean, taille: { type: Number, default: 18 } });
const ATTENTION = new Set(['error', 'offline', 'power', 'tamper', 'battery', 'alarm', 'intrusion', 'forced', 'code', 'anomaly', 'removed', 'warn']);
const attention = computed(() => ATTENTION.has(p.e.kind));
const detail = computed(() => (SUPERVISION ? '' : [p.e.detail, p.e.by].filter(Boolean).join(' · ')));
</script>

<template>
  <div class="event-row"><div class="cell-flex"><span class="device-logo" :class="attention ? 'attention' : 'normal'"><Ico :n="attention ? 'warning' : 'check'" :s="taille" /></span><div><b>{{ e.text }}</b><span v-if="detail" class="small">{{ detail }}</span></div></div><div class="small"><span v-if="nouveau" class="pill warn">Nouveau</span> <time :datetime="new Date(e.ts).toISOString()">{{ quand(e.ts) }}</time></div></div>
</template>
