<!-- Tableau de bord : une ligne quand le groupe électrogène tourne (état seulement, rien d'autre) -->
<script setup>
import { computed } from 'vue';
import { S } from './etat.js';

const g = computed(() => (S.generator?.configured && S.generator.state === 'run' ? S.generator : null));
const depuis = computed(() => (g.value?.since ? new Date(g.value.since).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''));
</script>

<template>
  <section v-if="g" class="card gen-card" id="dash-gen" aria-label="Groupe électrogène">
    <p class="gen-line"><span class="dot warn" aria-hidden="true"></span><b>Groupe électrogène en marche</b><template v-if="depuis"> depuis {{ depuis }}</template></p>
  </section>
</template>
