<!-- Barre noire de la maquette : la marque, le choix de l'interface et l'heure du dernier relevé -->
<script setup>
import { computed } from 'vue';
import { S } from '../etat/magasin.js';
import { SUPERVISION } from '../etat/api.js';
import { hhmm } from '../commun/outils.js';
import { INTERFACES, choisirInterface, ui } from './interface.js';

const coupee = computed(() => S.gw === 'down');
const releve = computed(() => (coupee.value ? 'Passerelle injoignable' : S.recuA ? `Relevé à ${hhmm(S.recuA)}` : ''));
</script>

<template>
  <div class="studio">
    <div class="studio-brand"><img src="/img/logo-160.png" alt="" width="34" height="34"><div>Yaxaanaal <small>{{ SUPERVISION ? 'Supervision' : 'Espace client' }}</small></div></div>
    <div class="choices" role="group" aria-label="Choix de l’interface">
      <button v-for="i in INTERFACES" :key="i.id" type="button" class="choice" :class="{ active: ui === i.id }" :aria-pressed="ui === i.id" @click="choisirInterface(i.id)">{{ i.label }}</button>
    </div>
    <div class="studio-status" :class="{ coupee, vide: !releve }">{{ releve }}</div>
  </div>
</template>
