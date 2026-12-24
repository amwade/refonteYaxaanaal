<!-- Détail d'une facture : formule et montant figés à la création -->
<script setup>
import { computed } from 'vue';
import { clientDe, factureDe, ouvrir } from '../etat.js';
import { dateFr, montant } from '../format.js';
import Cadre from '../briques/Cadre.vue';
import Ligne from '../briques/Ligne.vue';
import Pastille from '../briques/Pastille.vue';

const p = defineProps({ id: { type: String, required: true } });
const f = computed(() => factureDe(p.id));
</script>

<template>
  <Cadre :titre="id">
    <Ligne nom="Client">{{ clientDe(f.client).name }}</Ligne>
    <Ligne nom="Formule mensuelle">{{ f.plan }}</Ligne>
    <Ligne nom="Émission">{{ dateFr(f.issued) }}</Ligne>
    <Ligne nom="Échéance">{{ dateFr(f.due) }}</Ligne>
    <Ligne nom="Montant">{{ montant(f.amount) }}</Ligne>
    <Ligne nom="État"><Pastille :etat="f.state" /></Ligne>
    <Ligne v-if="f.paid" nom="Paiement">{{ dateFr(f.paid) }} · {{ f.method }}</Ligne>
    <button v-else type="button" class="btn" @click="ouvrir('paiement', { id })">Enregistrer un paiement</button>
  </Cadre>
</template>
