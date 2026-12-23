<!-- Les dix menus (fonction nav), dans le menu latéral ou la barre horizontale de Connect Home -->
<script setup>
import { computed, ref, watch } from 'vue';
import Ico from '../ui/Ico.vue';
import { montrerDansLaRangee } from './defiler.js';
import { MENUS, aller, entree, page, parent } from './navigation.js';

const menus = computed(() => MENUS.map(([id, ico, texte]) => ({ id, ico, texte, vers: entree(id) })).filter((m) => m.vers));
const boutons = ref([]);
watch([page, boutons], () => montrerDansLaRangee(boutons.value.find((b) => b.classList.contains('active'))), { flush: 'post', immediate: true, deep: true });
</script>

<template>
  <button v-for="m in menus" :key="m.id" ref="boutons" type="button" class="nav-btn" :class="{ active: parent(page) === m.id }" :aria-current="parent(page) === m.id ? 'page' : undefined" @click="aller(m.vers)"><Ico :n="m.ico" :s="18" /><span>{{ m.texte }}</span></button>
</template>
