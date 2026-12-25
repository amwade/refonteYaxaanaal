<!-- Jumeaux numériques dans la supervision : lecture seule, pour une session habilitée -->
<script setup>
import Jumeau from './Jumeau.vue';
import { parametre } from '../../coque/navigation.js';
import { useJumeaux } from './jumeau.js';

const jumeaux = useJumeaux(parametre.value);
</script>

<template>
  <Jumeau :jumeaux="jumeaux" />
</template>
