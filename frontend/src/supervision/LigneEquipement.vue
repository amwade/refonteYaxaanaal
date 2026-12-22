<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import Interrupteur from '../commun/Interrupteur.vue';
import { session } from '../commun/session.js';
import { S } from './etat.js';
import { watts } from './lieux.js';

const p = defineProps({ d: Object, i: Number, etat: Array });
const w = computed(() => (p.d.online ? p.d.status?.apower || 0 : null));
</script>

<template>
  <div class="dev-row" :id="`card-${d.id}`" :data-i="i" :data-st="etat[0]">
    <span class="dev-ri"><Icone :n="d.type" /></span>
    <span class="dev-rt"><span class="dev-rn">{{ d.name }}</span><span class="dev-rs" data-f="st">{{ etat[1] }}</span></span>
    <span class="dev-rw num" :class="{ zero: !w }" data-f="p">{{ watts(w) }}</span>
    <Interrupteur v-if="session.control && d.relay" kind="dev" :id="d.id" :on="Boolean(d.status?.output)" :label="d.name" :disabled="!d.online || S.gw === 'down'" />
  </div>
</template>
