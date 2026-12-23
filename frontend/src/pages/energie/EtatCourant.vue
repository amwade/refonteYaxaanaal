<!-- Courant électrique du site en ce moment et chiffres du mois -->
<script setup>
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import { ETATS, chiffres, phrase } from './courant.js';

defineProps({ p: { type: Object, required: true } });
</script>

<template>
  <Panneau titre="Courant électrique" :sous="phrase(p)"><template #tete><Pastille :ton="(ETATS[p.state] || ETATS.normal)[0]" point>{{ (ETATS[p.state] || ETATS.normal)[1] }}</Pastille></template>
    <div class="meter-totals bilan"><div v-for="[k, v, d] in chiffres(p)" :key="k"><span>{{ k }}</span><strong>{{ v }}</strong><span v-if="d">{{ d }}</span></div></div>
  </Panneau>
</template>
