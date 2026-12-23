<!-- Chemin « Module / Section » et sections du module (fonction subgroup) -->
<script setup>
import { computed, ref, watch } from 'vue';
import Ico from '../ui/Ico.vue';
import { MENUS, SOUS_MENUS, aller, page, parent, titrePage, visible } from './navigation.js';

const menu = computed(() => MENUS.find(([id]) => id === parent(page.value)));
const sections = computed(() => (SOUS_MENUS[parent(page.value)] || []).filter(([id]) => visible(id)));
// Sur téléphone la rangée défile : la section affichée doit s'y voir
const rangee = ref(null);
watch([page, rangee], () => {
  const r = rangee.value, b = r?.querySelector('.selected');
  if (!b) return;
  const gauche = b.offsetLeft - r.offsetLeft, droite = gauche + b.offsetWidth;
  if (gauche < r.scrollLeft) r.scrollLeft = gauche;
  else if (droite > r.scrollLeft + r.clientWidth) r.scrollLeft = droite - r.clientWidth;
}, { flush: 'post', immediate: true });
</script>

<template>
  <div v-if="sections.length" class="module-nav"><div class="module-path"><Ico :n="menu[1]" :s="17" /><span>{{ menu[2] }}</span><span class="module-path-divider">/</span><b>{{ titrePage(page) }}</b></div>
    <nav ref="rangee" class="subnav" :aria-label="`Sections ${menu[2]}`"><button v-for="[id, texte] in sections" :key="id" type="button" class="subnav-btn" :class="{ selected: page === id }" :aria-current="page === id ? 'page' : undefined" @click="aller(id)">{{ texte }}</button></nav></div>
</template>
