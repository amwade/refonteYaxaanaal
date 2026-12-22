<!-- Tableau de bord : le verdict du compteur général (puissance du moment face à la souscription) et l'énergie du jour -->
<script setup>
import { computed } from 'vue';
import CompteurVerdict from '../commun/CompteurVerdict.vue';
import CompteurJour from '../commun/CompteurJour.vue';
import { S, onSite } from './etat.js';

const list = computed(() => S.meters.filter(onSite));
</script>

<template>
  <section v-for="m in list" :key="m.id" class="card stack meter-card" id="meter-card" :aria-label="m.name">
    <div class="card-h"><h2>{{ m.name }}</h2></div>
    <CompteurVerdict :m="m" />
    <CompteurJour v-if="m.state === 'ok'" :m="m" />
    <p v-if="m.shed?.mode === 'on' && m.shed.count" class="meter-shed">Délestage : {{ m.shed.count }} équipement{{ m.shed.count > 1 ? 's' : '' }} coupé{{ m.shed.count > 1 ? 's' : '' }}, rallumé{{ m.shed.count > 1 ? 's' : '' }} quand la puissance redescend.</p>
  </section>
</template>
