<!-- Capteur en carte (fonction deviceCard, appareil de mesure) : disponibilité, nom, lieu, mesure. Le nom ouvre la fiche. -->
<script setup>
import { computed } from 'vue';
import Ico from '../../ui/Ico.vue';
import Pastille from '../../ui/Pastille.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { etatCapteur, iconeCapteur, lieuCourt, mesureCapteur } from '../../etat/equipements.js';

const p = defineProps({ s: { type: Object, required: true } });
const etat = computed(() => etatCapteur(p.s));
</script>

<template>
  <div class="panel device" :class="{ on: s.state === 'ok' }"><div class="device-top"><div class="device-logo"><Ico :n="iconeCapteur(s)" :s="23" /></div><Pastille :ton="etat.ton">{{ etat.texte }}</Pastille></div>
    <div><strong><button type="button" class="nom-lien" @click="ouvrir('capteur', { id: s.id })">{{ s.name }}</button></strong><div class="brand-line">{{ [lieuCourt(s), s.kindLabel].filter(Boolean).join(' · ') }}</div></div>
    <div class="device-footer"><span class="state-label">{{ mesureCapteur(s) }}</span><span class="small">Bluetooth</span></div></div>
</template>
