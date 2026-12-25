<!-- Carte d'un équipement (fonction deviceCard) : interrupteur, pièce, réglage d'intensité ou de volet, état.
     Module sans relais : l'état en pastille. Supervision : interrupteur et réglage montrent l'état, sans commande. Le nom ouvre la fiche. -->
<script setup>
import { computed } from 'vue';
import Ico from '../ui/Ico.vue';
import Interrupteur from '../ui/Interrupteur.vue';
import Pastille from '../ui/Pastille.vue';
import ReglageNiveau from './ReglageNiveau.vue';
import { SUPERVISION } from '../etat/api.js';
import { depuisCourt, enMarche, etatCourt, etatLong, iconeEquipement, sousTitre, protocole, puissance, watts } from '../etat/equipements.js';
import { basculer, cleRelais, enCours } from '../etat/relais.js';
import { ouvrir } from '../ui/fenetres.js';

const p = defineProps({ d: { type: Object, required: true } });
const etat = computed(() => etatCourt(p.d));
const occupe = computed(() => enCours.has(cleRelais('dev', p.d.id, p.d.channel)));
const pied = computed(() => [[etat.value.texte, depuisCourt(p.d)].filter(Boolean).join(' '), p.d.online && puissance(p.d) ? watts(puissance(p.d)) : ''].filter(Boolean).join(' · '));
</script>

<template>
  <div class="panel device" :class="{ on: enMarche(d) }"><div class="device-top"><div class="device-logo"><Ico :n="iconeEquipement(d)" :s="23" /></div>
      <Interrupteur v-if="d.relay" :actif="enMarche(d)" :libelle="d.name" :disabled="!d.online" :occupe="occupe" @basculer="basculer({ kind: 'dev', id: d.id, sub: d.channel, on: enMarche(d), label: d.name })" />
      <Pastille v-else :ton="etat.ton === '' ? '' : etat.ton">{{ d.online ? 'En ligne' : etat.texte }}</Pastille></div>
    <div><strong><button type="button" class="nom-lien" @click="ouvrir('equipement', { id: d.id })">{{ d.name }}</button></strong><div class="brand-line">{{ sousTitre(d) }}</div></div>
    <ReglageNiveau :d="d" />
    <div class="device-footer"><span class="state-label" :class="etat.ton === 'warn' || etat.ton === 'bad' ? etat.ton : ''" :title="etatLong(d)"><span class="dot" :class="{ off: etat.ton === 'warn' || etat.ton === 'bad', neutre: !etat.ton }"></span> {{ pied }}</span><span class="small">{{ SUPERVISION ? d.modelLabel || '' : protocole(d) }}</span></div></div>
</template>
