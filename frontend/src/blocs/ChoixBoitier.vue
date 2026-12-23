<!-- Réseau où se trouve l'appareil à ajouter : celui de la passerelle, ou celui d'un boîtier de site. Sans boîtier, rien n'est affiché
     (sauf sur un serveur en ligne, où il en faut un). quoi : « La caméra », « Le module »… -->
<script setup>
import { computed, watch } from 'vue';
import Champ from '../ui/Champ.vue';
import { EN_LIGNE } from '../etat/api.js';
import { useLecture } from '../etat/lecture.js';

defineProps({ quoi: { type: String, required: true } });
const via = defineModel({ type: String, default: '' });
const lecture = useLecture('/boxes', 0);
const boitiers = computed(() => (Array.isArray(lecture.v) ? lecture.v : []));
watch(boitiers, (l) => { if (EN_LIGNE && !via.value && l.length) via.value = l[0].id; }, { immediate: true });
</script>

<template>
  <Champ v-if="EN_LIGNE || boitiers.length" v-slot="{ id }" :libelle="`${quoi} est sur`" :aide="EN_LIGNE && !boitiers.length && !lecture.charge ? 'Ajoutez d\'abord un boîtier de site (Administration, Passerelles et intégrations), puis démarrez-le sur le site.' : ''">
    <select :id="id" v-model="via"><option v-if="!EN_LIGNE" value="">le réseau de la passerelle</option><option v-for="b in boitiers" :key="b.id" :value="b.id">le site du boîtier « {{ b.name }} »{{ b.connected ? '' : ' (hors ligne)' }}</option></select>
  </Champ>
</template>
