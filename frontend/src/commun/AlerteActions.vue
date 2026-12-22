<!-- Prise en charge et mise en sommeil d'une alerte de « À traiter » (supervision avec session, back-office) -->
<script setup>
import { computed } from 'vue';
import { can, post, toast } from './session.js';
import { hhmm } from './outils.js';

const props = defineProps({ a: { type: Object, required: true } });
const emit = defineEmits(['fait']);
const sommeil = computed(() => props.a.ack?.kind === 'snooze' && props.a.ack.until > Date.now());
const pris = computed(() => props.a.ack?.kind === 'ack');

async function agir(action, extra = {}) {
  try { await post(`/alerts/${action}`, { key: props.a.key, ...extra }); emit('fait'); } catch (e) { toast(e.message); }
}
function dormir(e) {
  const h = Number(e.target.value); e.target.value = '';
  if (h) agir('snooze', { hours: h });
}
</script>

<template>
  <div v-if="a.key && can('operate')" class="alert-ack">
    <p v-if="pris" class="muted small num">Prise en charge à {{ hhmm(a.ack.at) }}<template v-if="a.ack.by"> · {{ a.ack.by }}</template></p>
    <p v-else-if="sommeil" class="muted small num">En sommeil jusqu'à {{ hhmm(a.ack.until) }}</p>
    <div class="alert-a">
      <button v-if="!a.ack" type="button" class="btn-ghost sm" @click="agir('ack')">Prendre en charge</button>
      <button v-if="pris" type="button" class="btn-ghost sm" @click="agir('unack')">Retirer la prise en charge</button>
      <button v-if="sommeil" type="button" class="btn-ghost sm" @click="agir('unack')">Réveiller</button>
      <select v-if="!a.ack && a.canSnooze && can('manage')" class="alert-snooze" aria-label="Mettre l'alerte en sommeil" @change="dormir">
        <option value="">En sommeil…</option><option value="1">1 h</option><option value="4">4 h</option><option value="24">24 h</option>
      </select>
    </div>
  </div>
</template>
