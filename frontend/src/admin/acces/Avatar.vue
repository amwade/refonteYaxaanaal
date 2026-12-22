<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { accInitials, vignettes } from './acces.js';
const p = defineProps({ u: Object, nom: { type: String, default: '' }, big: Boolean });
const url = computed(() => (p.u?.face ? vignettes.get(p.u.id)?.url : null));
const ini = computed(() => accInitials(p.u ? p.u.name : p.nom));
</script>

<template>
  <span class="acc-av" :class="{ big }" :data-av="u?.id" aria-hidden="true"><img v-if="url" :src="url" alt=""><template v-else-if="!u && ini === '?'"><Icone n="user" /></template><template v-else>{{ ini }}</template></span>
</template>
