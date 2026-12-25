<!-- Bâtiment et pièces d'un jumeau numérique : proposés d'après les équipements du site, ou saisis. v-model:batiment, v-model:pieces (liste) -->
<script setup>
import { computed, ref, useId } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import { S } from '../../etat/magasin.js';
import { siteDe } from '../../etat/site.js';

const p = defineProps({ site: { type: String, required: true } });
const batiment = defineModel('batiment', { type: String, default: '' });
const pieces = defineModel('pieces', { type: Array, default: () => [] });
const liste = useId(), autre = ref('');
const uniques = (xs) => [...new Set(xs.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
const ici = computed(() => [...S.tous.devices, ...S.tous.sensors, ...S.tous.cameras].filter((d) => siteDe(d) === p.site));
const connues = computed(() => uniques([...ici.value.filter((d) => !batiment.value || !d.building || d.building === batiment.value).map((d) => d.room), ...pieces.value]));
function basculer(x, on) { pieces.value = on ? [...pieces.value, x] : pieces.value.filter((y) => y !== x); }
function ajouter() { const x = autre.value.trim(); if (x && !pieces.value.includes(x)) pieces.value = [...pieces.value, x]; autre.value = ''; }
</script>

<template>
  <Champ v-slot="{ id }" libelle="Bâtiment (facultatif)"><input :id="id" v-model="batiment" maxlength="60" :list="liste" autocomplete="off" placeholder="Ex. Bâtiment A"></Champ>
  <datalist :id="liste"><option v-for="x in uniques(ici.map((d) => d.building))" :key="x" :value="x" /></datalist>
  <fieldset><legend>Pièces couvertes par le scan</legend>
    <div class="rang"><label v-for="x in connues" :key="x" class="coche"><input type="checkbox" :value="x" :checked="pieces.includes(x)" @change="basculer(x, $event.target.checked)"><span>{{ x }}</span></label></div>
    <div class="avec-bouton jumeau-placer"><input v-model="autre" class="champ" maxlength="60" aria-label="Autre pièce" placeholder="Autre pièce" @keydown.enter.prevent="ajouter"><Bouton ico="plus" :disabled="!autre.trim()" @click="ajouter">Ajouter</Bouton></div>
    <small class="aide">Seuls les équipements de ces pièces, ou sans pièce, peuvent être associés. Aucune pièce cochée : tous ceux du bâtiment.</small></fieldset>
</template>
