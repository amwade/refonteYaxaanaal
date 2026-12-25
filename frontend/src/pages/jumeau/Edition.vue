<!-- Modification des repères (gestionnaire habilité) : viser une surface, régler au centimètre, enregistrer ; ajouter, annuler, réinitialiser,
     échanger les positions en JSON. Une position ne commande rien : elle ne sert qu'à l'affichage. -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Panneau from '../../ui/Panneau.vue';
import { enc, telecharger } from '../../etat/api.js';
import { toast } from '../../ui/message.js';
import { metres } from './jumeau.js';

const p = defineProps({ fiche: { type: Object, required: true }, placement: { type: Object, required: true }, enPlan: Boolean });
defineEmits(['associer', 'reperes']);
const { e, passe } = p.placement;
const nom = ref(''), bornes = computed(() => p.fiche.model.bounds);
const AXES = [['X', 0], ['Hauteur (Y)', 1], ['Z', 2]], PAS = [['− 10 cm', -0.1], ['− 1 cm', -0.01], ['+ 1 cm', 0.01], ['+ 10 cm', 0.1]];
const aControler = computed(() => p.fiche.marks.filter((m) => m.state === 'check')), deplaces = computed(() => p.fiche.marks.filter((m) => m.moved));
function ajouter() { const n = nom.value.trim(); if (!n) return; p.placement.nouveau(n); nom.value = ''; }
const exporter = () => telecharger(`/twins/${enc(p.fiche.id)}/marks/export`, { defaut: 'reperes.json' }).catch((x) => toast(x.message));
</script>

<template>
  <Panneau v-if="e.id" class="jumeau-edition" :titre="`${e.id === '+' ? 'Nouveau repère' : 'Déplacer'} : ${e.nom}`">
    <p v-if="!e.xyz" class="no-margin">{{ enPlan ? 'Touchez le plan à l’endroit de l’équipement.' : 'Touchez dans la vue la surface où il se trouve.' }}</p>
    <template v-else><p class="small no-margin">{{ enPlan ? 'Touchez un autre endroit du plan ou faites glisser le repère.' : 'Touchez une autre surface ou faites glisser le repère.' }}</p>
      <div class="jumeau-axes"><Champ v-for="[t, k] in AXES" :key="k" v-slot="{ id }" :libelle="t"><input :id="id" type="number" step="0.01" :min="bornes.min[k] - 0.5" :max="bornes.max[k] + 0.5" :value="e.xyz[k]" inputmode="decimal" @change="placement.regler(k, $event.target.valueAsNumber)"></Champ></div>
      <div class="jumeau-hauteur" role="group" aria-label="Régler la hauteur"><button v-for="[t, v] in PAS" :key="v" type="button" class="segment" @click="placement.regler(1, e.xyz[1] + v)">{{ t }}</button></div>
      <p class="aide">En mètres, dans le repère du scan.{{ fiche.model.floor ? ` Au-dessus du sol : ${metres(e.xyz[1] - fiche.model.floor.level)}.` : '' }}</p></template>
    <p v-if="e.erreur" class="error" role="alert">{{ e.erreur }}</p>
    <div class="rang jumeau-fin"><Bouton :disabled="e.occupe" @click="placement.abandonner()">Abandonner</Bouton><Bouton primaire ico="check" :occupe="e.occupe" :disabled="!e.xyz" @click="placement.enregistrer()">Enregistrer la position</Bouton></div>
  </Panneau>
  <Panneau v-else titre="Repères de la pièce" sous="Déplacez ou associez un repère dans la liste ci-dessous.">
    <form class="jumeau-ajout" @submit.prevent="ajouter"><input v-model="nom" class="champ" maxlength="60" aria-label="Nom du nouveau repère" placeholder="Nouveau repère, ex. Climatiseur"><Bouton type="submit" ico="plus" :disabled="!nom.trim()">Ajouter</Bouton></form>
    <p v-if="e.erreur" class="error" role="alert">{{ e.erreur }}</p>
    <div class="rang jumeau-fin"><Bouton v-if="aControler.length > 1" ico="check" :occupe="e.occupe" @click="placement.confirmer(aControler)">Toutes les positions sont correctes</Bouton><Bouton v-if="passe.length" ico="left" :occupe="e.occupe" :title="`Revenir sur : ${passe.at(-1).nom}`" @click="placement.annulerDernier()">Annuler la dernière modification</Bouton>
      <BoutonConfirme v-if="deplaces.length" ico="refresh" :danger="false" question="Rétablir toutes les positions ?" :occupe="e.occupe" @confirme="placement.toutInitial()">Positions initiales</BoutonConfirme>
      <Bouton v-if="fiche.marks.length" ico="download" @click="exporter">Exporter les repères</Bouton><Bouton ico="upload" @click="$emit('reperes')">Importer des repères</Bouton></div>
  </Panneau>
</template>
