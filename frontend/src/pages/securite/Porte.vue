<!-- Portes d'un terminal (« Porte principale » de la maquette) : serrure et ouverture ; dessous, la porte maintenue ouverte -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import { basculer, cleRelais, enCours, portesTenues } from '../../etat/relais.js';
import { droits } from '../../etat/session.js';
import { ouvrir } from '../../ui/fenetres.js';
import { ouvrable, portes } from './acces.js';

const p = defineProps({ t: { type: Object, required: true } });
const lignes = computed(() => portes(p.t));
const tenues = computed(() => (droits.operer && !p.t.restricted ? portesTenues(p.t) : []));
</script>

<template>
  <Panneau :titre="t.name">
    <LigneReglage v-for="d in lignes" :key="d.no" :titre="d.titre"><template #texte><span :class="{ warn: d.tenue }">{{ d.texte }}{{ t.location ? ` · ${t.location}` : '' }}</span></template>
      <Bouton v-if="droits.operer && ouvrable(t)" ico="lock" primaire :disabled="t.online === false" @click="ouvrir('ouvrir-porte', { terminal: t.id, porte: d.no })">Ouvrir la porte</Bouton></LigneReglage>
    <LigneReglage v-for="r in tenues" :key="`t${r.sub}`" :titre="r.name" :texte="t.online === false ? 'État inconnu : terminal hors ligne.' : r.on ? 'La serrure reste déverrouillée. Une alerte le rappelle.' : 'Non : la serrure se referme après chaque ouverture.'"><Interrupteur :actif="r.on" :libelle="`${r.name} : ${r.label}`" :disabled="r.disabled" :occupe="enCours.has(cleRelais('door', r.id, r.sub))" @basculer="basculer(r)" /></LigneReglage>
  </Panneau>
</template>
