<!-- Coupures, tensions anormales et pannes du réseau des 30 derniers jours : durée et équipements touchés -->
<script setup>
import { computed } from 'vue';
import Ico from '../../ui/Ico.vue';
import Panneau from '../../ui/Panneau.vue';
import { quand } from '../../etat/equipements.js';
import { evenement } from './courant.js';

const p = defineProps({ p: { type: Object, required: true } });
const lignes = computed(() => p.p.events.map((e) => ({ e, x: evenement(e) })));
</script>

<template>
  <Panneau titre="Coupures et tensions" sous="30 derniers jours">
    <div v-if="lignes.length" class="defile"><div v-for="{ e, x } in lignes" :key="e.id" class="event-row"><div class="cell-flex"><span class="device-logo" :class="x.attention ? 'attention' : 'normal'"><Ico :n="x.attention ? 'warning' : 'check'" :s="18" /></span><div><b>{{ x.titre }}</b><span class="small">{{ x.detail }}</span></div></div><div class="small"><time :datetime="new Date(e.start).toISOString()">{{ quand(e.start) }}</time></div></div></div>
    <div v-else class="empty">Aucune coupure ni tension anormale sur les 30 derniers jours.</div>
  </Panneau>
</template>
