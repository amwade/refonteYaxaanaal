<!-- Nouvelle facture : une mensualité, au prix actuel de la formule du client -->
<script setup>
import { computed, reactive } from 'vue';
import { agir, clientDe, etat, formuleDe, ouvrir } from '../etat.js';
import { decaler, montant } from '../format.js';
import Cadre from '../briques/Cadre.vue';
import Champ from '../briques/Champ.vue';
import Choix from '../briques/Choix.vue';

const p = defineProps({ id: { type: String, default: '' } });
const clients = etat.donnees.clients, v = reactive({ client: p.id || clients[0]?.id || '', due: decaler(etat.donnees.today, 15) });
const prix = computed(() => montant(formuleDe(clientDe(v.client).plan).price));
const envoyer = () => agir('POST', '/factures', { ...v });
</script>

<template>
  <Cadre v-if="!clients.length" titre="Nouvelle facture">
    <p>Aucun client enregistré : une facture se crée pour un client dont l’abonnement est actif.</p>
    <button type="button" class="btn" @click="ouvrir('compte')">Ajouter un client</button>
  </Cadre>
  <Cadre v-else titre="Nouvelle facture" :envoyer="envoyer">
    <Choix v-model="v.client" libelle="Client" nom="c" :options="clients.map((c) => [c.id, c.name])" />
    <Champ v-model="v.due" libelle="Échéance" nom="due" type="date" />
    <p id="price">Une mensualité · {{ prix }}</p>
    <p>Réservée aux abonnements actifs. Aucun envoi au client.</p>
  </Cadre>
</template>
