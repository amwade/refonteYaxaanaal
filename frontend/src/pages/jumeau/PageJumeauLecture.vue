<!-- Jumeau numérique d'une pièce dans la supervision : lecture seule, pour une session habilitée -->
<script setup>
import Jumeau from './Jumeau.vue';
import { useJumeaux } from './jumeau.js';

const jumeaux = useJumeaux();
</script>

<template>
  <Jumeau :jumeaux="jumeaux" />
</template>
