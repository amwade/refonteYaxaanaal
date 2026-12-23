<!-- Chemin « Module / Section » et sections du module (fonction subgroup) -->
<script setup>
import { computed } from 'vue';
import Ico from '../ui/Ico.vue';
import { MENUS, SOUS_MENUS, aller, page, parent, titrePage, visible } from './navigation.js';

const menu = computed(() => MENUS.find(([id]) => id === parent(page.value)));
const sections = computed(() => (SOUS_MENUS[parent(page.value)] || []).filter(([id]) => visible(id)));
</script>

<template>
  <div v-if="sections.length" class="module-nav"><div class="module-path"><Ico :n="menu[1]" :s="17" /><span>{{ menu[2] }}</span><span class="module-path-divider">/</span><b>{{ titrePage(page) }}</b></div>
    <nav class="subnav" :aria-label="`Sections ${menu[2]}`"><button v-for="[id, texte] in sections" :key="id" type="button" class="subnav-btn" :class="{ selected: page === id }" :aria-current="page === id ? 'page' : undefined" @click="aller(id)">{{ texte }}</button></nav></div>
</template>
