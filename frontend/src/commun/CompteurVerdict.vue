<!-- Compteur général, premier étage : puissance du moment, part de la puissance souscrite, jauge, maximum du mois et de la semaine -->
<script setup>
import JaugePuissance from './JaugePuissance.vue';
import { hhmm, nf } from './outils.js';

defineProps({ m: Object, admin: Boolean });
const ETATS = { offline: 'Compteur hors ligne', waiting: 'En attente de raccordement', wait: 'En attente de mesure' };
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
</script>

<template>
  <div class="cv stack">
    <p v-if="m.state !== 'ok'" class="muted small" :class="{ 'bad-t': m.state === 'offline' }">{{ ETATS[m.state] }}</p>
    <p v-else class="cv-kw num"><b>{{ m.avgKw == null ? '–' : nf(m.avgKw, 1) }}</b><span class="cv-u">kW</span><span class="muted small">sur la dernière minute</span></p>
    <JaugePuissance :m="m" />
    <p v-if="m.state === 'ok' && !m.contract.subscribedKw" class="cv-etat small">
      <span>Puissance souscrite non renseignée : la part de la souscription, les montants et les dépassements ne sont pas calculés.</span>
      <slot name="abonnement" />
    </p>
    <ul class="cv-max small num muted">
      <li v-if="m.month.maxKw != null">Maximum du mois : <b>{{ nf(m.month.maxKw, 1) }} kW</b> le {{ jour(m.month.maxTs) }} à {{ hhmm(m.month.maxTs) }}</li>
      <li v-if="m.week?.maxKw != null">Maximum des 7 jours : <b>{{ nf(m.week.maxKw, 1) }} kW</b> le {{ jour(m.week.maxTs) }} à {{ hhmm(m.week.maxTs) }}</li>
    </ul>
  </div>
</template>
