<!-- Fenêtre unique de la maquette (dialog) : ouvrir une autre fenêtre remplace son contenu -->
<script setup>
import { nextTick, ref, watch } from 'vue';
import { etat, fermer } from './etat.js';
import FicheClient from './fenetres/FicheClient.vue';
import CompteClient from './fenetres/CompteClient.vue';
import Formule from './fenetres/Formule.vue';
import NouvelleFacture from './fenetres/NouvelleFacture.vue';
import DetailFacture from './fenetres/DetailFacture.vue';
import Paiement from './fenetres/Paiement.vue';
import Ticket from './fenetres/Ticket.vue';
import Demande from './fenetres/Demande.vue';
import Secret from './fenetres/Secret.vue';
import MonCompte from './fenetres/MonCompte.vue';
import DoubleAuth from './fenetres/DoubleAuth.vue';

const FENETRES = { client: FicheClient, compte: CompteClient, formule: Formule, 'nouvelle-facture': NouvelleFacture, facture: DetailFacture, paiement: Paiement, ticket: Ticket, demande: Demande, secret: Secret, 'mon-compte': MonCompte, 'double-auth': DoubleAuth };
const dialogue = ref(null);
watch(() => etat.fenetre?.n, async (n) => {
  await nextTick();
  if (!n) return dialogue.value.close();
  if (!dialogue.value.open) return dialogue.value.showModal();
  dialogue.value.scrollTop = 0;
  dialogue.value.querySelector('input, select, button')?.focus();
});
// Une clé montrée une seule fois ne se ferme pas par un appui sur Échap
const annuler = (e) => { if (etat.fenetre?.nom === 'secret') e.preventDefault(); };
</script>

<template>
  <dialog id="dialog" ref="dialogue" aria-labelledby="dialog-titre" @cancel="annuler" @close="fermer"><component :is="FENETRES[etat.fenetre.nom]" v-if="etat.fenetre" :key="etat.fenetre.n" v-bind="etat.fenetre.props || (etat.fenetre.id ? { id: etat.fenetre.id } : {})" /></dialog>
</template>
