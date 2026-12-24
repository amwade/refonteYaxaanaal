<!-- Fenêtre avec un formulaire : Annuler et le bouton principal en bas, erreur du serveur au-dessus d'eux.
     envoyer : fonction asynchrone ; la fenêtre se ferme si elle réussit (sauf reste).
     simple : boutons à la suite du texte, comme les confirmations « Armer » et « Ouvrir la porte » de la maquette ; ico : icône du bouton principal. -->
<script setup>
import Bouton from './Bouton.vue';
import Fenetre from './Fenetre.vue';
import { fermer, useEnvoi, useGarde } from './fenetres.js';

const p = defineProps({ titre: { type: String, required: true }, texte: { type: String, default: '' }, ok: { type: String, default: 'Enregistrer' }, attente: { type: String, default: 'Enregistrement…' }, envoyer: { type: Function, required: true }, reste: Boolean, danger: Boolean, large: Boolean, disabled: Boolean, simple: Boolean, ico: { type: String, default: '' }, annuler: { type: String, default: 'Annuler' } });
const envoi = useEnvoi();
useGarde(() => !envoi.occupe);
async function soumettre() { if (await envoi.envoyer(p.envoyer) && !p.reste) fermer(); }
defineExpose({ envoi });
</script>

<template>
  <Fenetre :titre="titre" :texte="texte" :large="large">
    <form novalidate @submit.prevent="soumettre">
      <slot :envoi="envoi" />
      <p v-if="envoi.erreur" class="error form-erreur" role="alert">{{ envoi.erreur }}</p>
      <div :class="simple ? 'rang' : 'modal-actions'"><slot name="gauche" /><Bouton :disabled="envoi.occupe" @click="fermer">{{ annuler }}</Bouton><Bouton type="submit" :ico="ico" :primaire="!danger" :danger="danger" :occupe="envoi.occupe" :disabled="disabled">{{ envoi.occupe ? attente : ok }}</Bouton></div>
    </form>
  </Fenetre>
</template>
