<script setup>
import { CPT } from './comptes.js';
defineProps({ legende: { type: String, default: 'Rôle' }, cache: Boolean });
const role = defineModel({ type: String });
</script>

<template>
  <fieldset class="radios plan-modes"><legend :class="{ sr: cache }">{{ legende }}</legend>
    <label v-for="r in CPT.roles" :key="r.id"><input type="radio" name="role" :value="r.id" v-model="role"><span><b>{{ r.label }}</b><small>{{ r.text }}</small></span></label>
  </fieldset>
</template>
