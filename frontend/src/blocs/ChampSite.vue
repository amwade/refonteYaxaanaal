<!-- Site d'un appareil (fenêtres d'ajout et de modification) : absent tant que la passerelle ne suit qu'un site -->
<script setup>
import Champ from '../ui/Champ.vue';
import { plusieursSites, sites } from '../etat/site.js';

const site = defineModel({ type: String, default: '' });
</script>

<template>
  <Champ v-if="plusieursSites" v-slot="{ id }" libelle="Site"><select :id="id" v-model="site"><option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option></select></Champ>
</template>
