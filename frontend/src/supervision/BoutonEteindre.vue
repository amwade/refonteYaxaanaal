<!-- Éteindre une pièce ou un bâtiment : poste connecté, seulement si un équipement y est en marche -->
<script setup>
import { computed } from 'vue';
import { session } from '../commun/session.js';
import { S, enMarche, openPlaceOff, placeOk } from './etat.js';

const props = defineProps({ devs: { type: Array, required: true }, lieu: { type: String, required: true }, texte: { type: String, default: 'Éteindre' } });
const visible = computed(() => session.control && enMarche(props.devs).length > 0);
const ouvrir = () => openPlaceOff(props.lieu, props.devs.filter(placeOk).map((d) => d.id));
</script>

<template>
  <button v-if="visible" type="button" class="btn-ghost sm place-off" :disabled="S.gw === 'down'" :aria-label="`${texte} : ${lieu}`" @click="ouvrir">{{ texte }}</button>
</template>
