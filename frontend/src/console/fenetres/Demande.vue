<!-- Confirmation ou courte saisie : un texte, des champs facultatifs, une action qui reçoit leurs valeurs -->
<script setup>
import { reactive } from 'vue';
import Cadre from '../briques/Cadre.vue';
import Champ from '../briques/Champ.vue';

const p = defineProps({ titre: { type: String, required: true }, texte: { type: String, default: '' }, bouton: { type: String, default: 'Enregistrer' }, champs: { type: Array, default: () => [] }, envoyer: { type: Function, required: true } });
const v = reactive(Object.fromEntries(p.champs.map((c) => [c.nom, c.valeur || ''])));
</script>

<template>
  <Cadre :titre="titre" :bouton="bouton" :envoyer="() => envoyer({ ...v })">
    <p v-if="texte">{{ texte }}</p>
    <Champ v-for="c in champs" :key="c.nom" v-model="v[c.nom]" :libelle="c.libelle" :nom="c.nom" :type="c.type" :max="c.max" :aide="c.aide" />
  </Cadre>
</template>
