<!-- Une ligne par capteur, sous les équipements du bâtiment -->
<script setup>
import Icone from '../commun/Icone.vue';
import { senIcon } from '../commun/outils.js';
import { senShort } from './lieux.js';
defineProps({ s: Object, etat: Array });
</script>

<template>
  <div class="sen-row" :id="`srow-${s.id}`" :data-st="etat[0]">
    <span class="dev-ri"><Icone :n="senIcon(s)" /></span>
    <span class="dev-rt"><span class="dev-rn">{{ s.name }}</span><span class="dev-rs" data-f="st">{{ etat[1] }}</span></span>
    <span class="dev-rw num" :class="{ zero: s.state !== 'ok' }" data-f="v">{{ senShort(s) }}</span>
  </div>
</template>
