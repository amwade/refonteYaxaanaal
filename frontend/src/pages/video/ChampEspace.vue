<!-- Espace d'une caméra, avec les noms déjà saisis proposés (une caméra n'a pas de bâtiment sur la passerelle) -->
<script setup>
import { computed, useId } from 'vue';
import Champ from '../../ui/Champ.vue';
import { S } from '../../etat/donnees.js';

const piece = defineModel({ type: String, default: '' });
const liste = useId();
const noms = computed(() => [...new Set([...S.tous.devices, ...S.tous.sensors, ...S.tous.cameras].map((x) => String(x.room || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })));
</script>

<template>
  <Champ v-slot="{ id }" libelle="Espace (facultatif)"><input :id="id" v-model="piece" maxlength="60" placeholder="Ex. Hall" :list="liste" autocomplete="off"><datalist :id="liste"><option v-for="n in noms" :key="n" :value="n" /></datalist></Champ>
</template>
