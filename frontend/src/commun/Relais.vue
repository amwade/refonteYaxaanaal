<!-- Bloc de sorties : rows = [{ kind, id, sub, name, on, state, disabled, label }] ; rien sans sortie -->
<script setup>
import Icone from './Icone.vue';
import Interrupteur from './Interrupteur.vue';
import { session } from './session.js';
defineProps({ title: String, rows: Array });
const etat = (r) => r.state || (r.on === null || r.on === undefined ? 'état inconnu' : r.on ? 'activée' : 'désactivée');
</script>

<template>
  <div v-if="rows.length" class="relays">
    <div class="relays-h"><Icone n="power" />{{ title }}</div>
    <div v-for="r in rows" :key="r.sub" class="relay">
      <div class="grow"><b>{{ r.name }}</b><small>{{ etat(r) }}</small></div>
      <Interrupteur v-if="session.control" :kind="r.kind" :id="r.id" :sub="r.sub" :on="r.on === true" :label="r.label || r.name" :disabled="r.disabled" />
      <span v-else class="onoff" :class="{ on: r.on }" aria-hidden="true"></span>
    </div>
  </div>
</template>
