<!-- Page Domotique et énergie : compteur général du site, du verdict à la qualité du courant -->
<script setup>
import { computed } from 'vue';
import CompteurVerdict from '../commun/CompteurVerdict.vue';
import CompteurJour from '../commun/CompteurJour.vue';
import CompteurQualite from '../commun/CompteurQualite.vue';
import CourbePuissance from '../commun/CourbePuissance.vue';
import { api } from '../commun/session.js';
import { S, onSite } from './etat.js';

const list = computed(() => S.meters.filter(onSite));
</script>

<template>
  <section v-for="m in list" :key="m.id" class="card stack meter-card meter-detail" :aria-label="m.name">
    <div class="card-h"><h2>{{ m.name }}</h2></div>
    <CompteurVerdict :m="m" />
    <template v-if="m.state === 'ok'">
      <CompteurJour :m="m" />
      <CourbePuissance :m="m" :charger="api" />
      <CompteurQualite :m="m" />
    </template>
  </section>
</template>
