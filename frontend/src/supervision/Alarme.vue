<script setup>
import CarteCentrale from '../commun/CarteCentrale.vue';
import { BACK, S } from './etat.js';
</script>

<template>
  <section class="page" id="page-alarm" :hidden="S.page !== 'alarm'">
    <p class="muted small">État des centrales d'alarme en direct. Armer, désarmer ou contourner une zone se fait dans le back-office.</p>
    <div class="stack-lg" id="alarm-list">
      <template v-if="S.alarmesLues">
        <CarteCentrale v-for="a in S.alarms" :key="a.id" :a="a" :search="S.search" />
        <div v-if="!S.alarms.length" class="card muted">Aucune centrale d'alarme. Les centrales s'ajoutent dans le <a :href="`${BACK}#alarm`">back-office</a>.</div>
      </template>
    </div>
  </section>
</template>
