<script setup>
import { computed } from 'vue';
import { basculer, enCours, voulu } from './relais.js';
const p = defineProps({ kind: String, id: String, sub: { type: [String, Number], default: '' }, on: Boolean, label: String, disabled: Boolean });
const cle = computed(() => `${p.kind}|${p.id}|${p.sub}`);
const actif = computed(() => (voulu.has(cle.value) ? voulu.get(cle.value) : p.on === true));
const bloque = computed(() => p.disabled || enCours.has(cle.value));
</script>

<template>
  <button type="button" class="switch" role="switch" :aria-checked="actif" :data-relay="kind" :data-id="id" :data-sub="sub" :data-name="label"
    :aria-label="`${label} : ${kind === 'door' ? 'maintenir la porte ouverte' : 'activer ou désactiver'}`" :disabled="bloque"
    @click="basculer({ kind, id, sub, on: actif, label })"></button>
</template>
