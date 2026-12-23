<!-- Jour ou mois du pointage affiché. v-model : { vue, date, mois } de pointage.js -->
<script setup>
import Segments from '../../ui/Segments.vue';
import { isoJour } from './pointage.js';

defineProps({ c: { type: Object, required: true } });
</script>

<template>
  <div class="rang sec-filtres"><Segments v-model="c.vue" libelle="Période du pointage" :options="[['jour', 'Jour'], ['mois', 'Mois']]" />
    <input v-if="c.vue === 'jour'" v-model="c.date" class="champ" type="date" :max="isoJour()" aria-label="Jour du pointage"><input v-else v-model="c.mois" class="champ" type="month" :max="isoJour().slice(0, 7)" aria-label="Mois du pointage"></div>
</template>
