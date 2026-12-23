<!-- Crédit restant lu sur le compteur prépayé (code 801) : point de départ de l'estimation -->
<script setup>
import { ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { nf } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { avecSite } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import { jourHeure } from './textes.js';

const vue = useLecture(() => avecSite('/recharges'), 60000);
const kwh = ref('');
async function envoyer() {
  if (kwh.value === '' || !(Number(kwh.value) >= 0)) throw new Error('Saisissez le crédit lu sur le compteur, en kWh');
  vue.poser(await post(avecSite('/recharges/reading'), { kwh: Number(kwh.value) }));
  relire('/recharges/summary'); toast('Crédit restant noté');
}
</script>

<template>
  <FormFenetre titre="Crédit restant du compteur" texte="Tapez 801 sur le clavier du compteur : il affiche le crédit restant en kWh." ok="Noter le crédit" :envoyer="envoyer">
    <Champ v-slot="{ id }" libelle="Crédit lu avec le code 801 (kWh)" :aide="vue.v?.reading ? `Dernière lecture : ${nf(vue.v.reading.kwh, 1)} kWh, ${jourHeure(vue.v.reading.at)}.` : 'Aucune lecture : le conseil ne connaît pas votre crédit.'"><input :id="id" v-model="kwh" name="reading" type="number" min="0" step="0.01" inputmode="decimal" autofocus></Champ>
  </FormFenetre>
</template>
