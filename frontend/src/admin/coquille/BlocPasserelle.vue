<script setup>
import { computed } from 'vue';
import { S, alertesTexte } from '../etat.js';
const texte = computed(() => (S.gw === 'down' ? 'Passerelle injoignable' : S.gw === 'up' ? 'Passerelle en ligne' : 'Connexion…'));
const sous = computed(() => (S.gw === 'down' ? 'Vérifiez que node server.js tourne' : S.gw === 'up' ? alertesTexte(S.alerts.length) : ''));
</script>

<template>
  <div class="gw" id="gw"><div class="gw-t"><span class="dot" :class="S.gw === 'up' ? 'ok' : S.gw === 'down' ? 'bad' : ''"></span><span>{{ texte }}</span></div><div class="gw-s num">{{ sous }}</div></div>
</template>
