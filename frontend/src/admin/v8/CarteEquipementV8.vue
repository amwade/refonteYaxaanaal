<!-- Carte d'un équipement (reference/index.html, deviceCard) : état, puissance, interrupteur, fiche complète par « Détails » -->
<script setup>
import { computed } from 'vue';
import Interrupteur from '../../commun/Interrupteur.vue';
import IconeV8 from './IconeV8.vue';
import { enMarche, etatEquipement, iconeType, lieu, puissanceW, watts } from './donnees.js';
import { ouvrirFiche } from './fiches.js';

const p = defineProps({ d: Object });
const etat = computed(() => etatEquipement(p.d));
const ligne = computed(() => [p.d.typeLabel, lieu(p.d)].filter(Boolean).join(' · '));
</script>

<template>
  <div class="x-panel x-device" :class="{ on: enMarche(d) }">
    <div class="x-device-top"><div class="x-device-logo"><IconeV8 :n="iconeType(d.type)" :s="23" /></div>
      <Interrupteur v-if="d.relay" kind="dev" :id="d.id" :on="Boolean(d.status?.output)" :label="d.name" :disabled="!d.online" />
      <span v-else class="x-pill" :class="d.online ? 'good' : 'warn'">{{ d.online ? 'En ligne' : 'Hors ligne' }}</span></div>
    <div><strong>{{ d.name }}</strong><div class="x-brand-line">{{ ligne }}</div></div>
    <div class="x-device-footer">
      <span class="x-state-label" :class="etat[0]">{{ etat[1] }}<span v-if="d.online" class="num"> · {{ watts(puissanceW(d)) }}</span></span>
      <button type="button" class="x-text-btn" :aria-label="`Détails de ${d.name}`" @click="ouvrirFiche('v8dev', d.id)">Détails</button>
    </div>
  </div>
</template>
