<!-- Résultat d'un diagnostic, par groupe -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Fenetre from '../../ui/Fenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import { fermer } from '../../ui/fenetres.js';
import { ETATS, bilan, dateHeure, parGroupe } from './maintenance.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const groupes = computed(() => parGroupe(p.ctx.checks));
</script>

<template>
  <Fenetre titre="Résultat du diagnostic" :texte="`${dateHeure(ctx.at)} · ${bilan(ctx.counts)}`" large>
    <section v-for="g in groupes" :key="g.id"><h3 class="adm-fichiers">{{ g.nom }}</h3><LigneReglage v-for="c in g.liste" :key="c.id" :titre="c.name" :texte="c.text"><Pastille :ton="ETATS[c.status]?.[0]">{{ ETATS[c.status]?.[1] || c.status }}</Pastille></LigneReglage></section>
    <template #actions><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
