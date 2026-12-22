<script setup>
import Resume from './Resume.vue';
import BandeauHorsHoraires from './BandeauHorsHoraires.vue';
import Batiments from './Batiments.vue';
import AlerteCredit from '../commun/AlerteCredit.vue';
import Securite from './Securite.vue';
import CourantResume from './CourantResume.vue';
import CompteurCarte from './CompteurCarte.vue';
import GroupeLigne from './GroupeLigne.vue';
import CreditCarte from './CreditCarte.vue';
import { S } from './etat.js';
</script>

<template>
  <section class="page" id="page-dashboard" :hidden="(S.page || 'dashboard') !== 'dashboard'">
    <AlerteCredit v-if="S.credit?.active && S.credit.low" :r="S.credit" />
    <Resume />
    <div class="dash">
      <div class="dash-main">
        <BandeauHorsHoraires />
        <Batiments />
      </div>
      <aside class="dash-aside">
        <Securite />
        <CourantResume />
        <CompteurCarte />
        <GroupeLigne />
        <CreditCarte />
      </aside>
    </div>
  </section>
</template>
