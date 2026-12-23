<!-- Sorties relais et périphériques des centrales (absents de la maquette) : rien n'est affiché quand la centrale n'en a pas -->
<script setup>
import { computed } from 'vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { cap1, nf } from '../../commun/outils.js';
import { centrales } from '../../etat/donnees.js';
import { basculer, cleRelais, enCours } from '../../etat/relais.js';
import { droits } from '../../etat/session.js';
import { bloquee } from './alarme.js';

const plusieurs = computed(() => centrales.value.length > 1);
const sorties = computed(() => centrales.value.flatMap((a) => (a.outputs || []).map((o) => ({ kind: 'alarm', id: a.id, sub: o.id, label: o.name, on: o.on, bloque: !a.online || bloquee(a) || o.fault,
  texte: [plusieurs.value && a.name, o.fault ? 'module hors ligne' : o.on ? 'activée' : 'désactivée'].filter(Boolean).join(' · ') }))));
const appareils = computed(() => centrales.value.flatMap((a) => (a.devices || []).map((d) => ({ d, a, etat: [d.fault && cap1(d.fault), d.tamper && 'Autoprotection', d.lowBattery && 'Pile faible'].filter(Boolean).join(' · ') }))));
</script>

<template>
  <template v-if="sorties.length"><SectionTitre titre="Sorties de la centrale"><span v-if="droits.operer" class="small">Le code de la centrale est demandé.</span></SectionTitre>
    <Panneau><LigneReglage v-for="r in sorties" :key="cleRelais('alarm', r.id, r.sub)" :titre="r.label" :texte="cap1(r.texte)"><Interrupteur v-if="droits.operer" :actif="r.on === true" :libelle="`Sortie ${r.label}`" :disabled="r.bloque" :occupe="enCours.has(cleRelais('alarm', r.id, r.sub))" @basculer="basculer(r)" /></LigneReglage></Panneau></template>
  <template v-if="appareils.length"><SectionTitre titre="Périphériques" />
    <Tableau titre="Périphériques de la centrale" :cols="['Périphérique', 'Type', 'État', { t: 'Pile', droite: true }]" :nombre="appareils.length"><tr v-for="({ d, a, etat }, i) in appareils" :key="i"><td class="sec-nom">{{ d.name }}<small v-if="plusieurs" class="small sec-sous">{{ a.name }}</small></td><td>{{ d.kind }}</td><td :class="{ warn: etat }">{{ etat || 'Normal' }}</td><td class="droite">{{ d.battery != null ? `${nf(d.battery)} %` : '–' }}</td></tr></Tableau></template>
</template>
