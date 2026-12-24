<!-- Carte d'un équipement (fonction deviceCard) : interrupteur, pièce, réglage d'intensité ou de volet, état.
     Module sans relais : l'état en pastille. Supervision : interrupteur et réglage montrent l'état, sans commande. Le nom ouvre la fiche. -->
<script setup>
import { computed, ref, watch } from 'vue';
import Ico from '../ui/Ico.vue';
import Interrupteur from '../ui/Interrupteur.vue';
import Pastille from '../ui/Pastille.vue';
import { SUPERVISION } from '../etat/api.js';
import { depuisCourt, enMarche, estVolet, etatCourt, etatLong, iconeEquipement, sousTitre, protocole, puissance, watts } from '../etat/equipements.js';
import { basculer, cleRelais, enCours, reglerNiveau } from '../etat/relais.js';
import { droits } from '../etat/session.js';
import { ouvrir } from '../ui/fenetres.js';

const p = defineProps({ d: { type: Object, required: true } });
const etat = computed(() => etatCourt(p.d));
const occupe = computed(() => enCours.has(cleRelais('dev', p.d.id, p.d.channel)));
const reglage = computed(() => (p.d.online && p.d.control ? (estVolet(p.d) ? 'Ouverture' : 'Luminosité') : ''));
// Curseur : la valeur suit le doigt, la commande part au relâchement, puis la mesure du module reprend la main
const niveau = ref(p.d.level ?? 0);
watch(() => p.d.level, (v) => { niveau.value = v ?? 0; });
const regler = (e) => reglerNiveau(p.d, Number(e.target.value)).finally(() => { niveau.value = p.d.level ?? 0; });
const pied = computed(() => [[etat.value.texte, depuisCourt(p.d)].filter(Boolean).join(' '), p.d.online && puissance(p.d) ? watts(puissance(p.d)) : ''].filter(Boolean).join(' · '));
</script>

<template>
  <div class="panel device" :class="{ on: enMarche(d) }"><div class="device-top"><div class="device-logo"><Ico :n="iconeEquipement(d)" :s="23" /></div>
      <Interrupteur v-if="d.relay" :actif="enMarche(d)" :libelle="d.name" :disabled="!d.online" :occupe="occupe" @basculer="basculer({ kind: 'dev', id: d.id, sub: d.channel, on: enMarche(d), label: d.name })" />
      <Pastille v-else :ton="etat.ton === '' ? '' : etat.ton">{{ d.online ? 'En ligne' : etat.texte }}</Pastille></div>
    <div><strong><button type="button" class="nom-lien" @click="ouvrir('equipement', { id: d.id })">{{ d.name }}</button></strong><div class="brand-line">{{ sousTitre(d) }}</div></div>
    <div v-if="reglage" class="control"><div class="control-row"><span>{{ reglage }}</span><b>{{ d.level == null ? '–' : `${niveau} %` }}</b></div>
      <input type="range" min="0" max="100" :value="niveau" :disabled="!droits.commander || d.level == null" :aria-label="`${d.name}, ${reglage.toLowerCase()}`" @input="niveau = Number($event.target.value)" @change="regler"></div>
    <div class="device-footer"><span class="state-label" :class="etat.ton === 'warn' || etat.ton === 'bad' ? etat.ton : ''" :title="etatLong(d)"><span class="dot" :class="{ off: etat.ton === 'warn' || etat.ton === 'bad', neutre: !etat.ton }"></span> {{ pied }}</span><span class="small">{{ SUPERVISION ? d.modelLabel || '' : protocole(d) }}</span></div></div>
</template>
