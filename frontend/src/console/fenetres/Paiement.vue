<!-- Enregistrer un paiement reçu : montant intégral, daté du jour -->
<script setup>
import { ref } from 'vue';
import { agir, clientDe, factureDe } from '../etat.js';
import { montant } from '../format.js';
import Cadre from '../briques/Cadre.vue';
import Choix from '../briques/Choix.vue';
import Ligne from '../briques/Ligne.vue';

const MODES = ['Virement', 'Mobile Money', 'Carte', 'Espèces'];
const p = defineProps({ id: { type: String, required: true } });
const f = factureDe(p.id), mode = ref(MODES[0]);
const envoyer = () => agir('POST', '/paiements', { invoice: p.id, method: mode.value });
</script>

<template>
  <Cadre titre="Enregistrer un paiement" :envoyer="envoyer">
    <Ligne nom="Facture">{{ id }}</Ligne>
    <Ligne nom="Client">{{ clientDe(f.client).name }}</Ligne>
    <Ligne nom="Montant intégral">{{ montant(f.amount) }}</Ligne>
    <Choix v-model="mode" libelle="Mode de règlement" nom="method" :options="MODES.map((m) => [m, m])" />
    <p>Argent déjà reçu seulement : l’enregistrement est définitif.</p>
  </Cadre>
</template>
