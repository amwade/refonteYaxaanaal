<!-- Bâtiment et pièce, avec les noms déjà saisis proposés. v-model:batiment, v-model:piece -->
<script setup>
import { computed, useId } from 'vue';
import Champ from '../ui/Champ.vue';
import { S } from '../etat/magasin.js';

const batiment = defineModel('batiment', { type: String, default: '' });
const piece = defineModel('piece', { type: String, default: '' });
const id = useId();
const uniques = (xs) => [...new Set(xs.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
const tous = computed(() => [...S.tous.devices, ...S.tous.sensors, ...S.tous.cameras]);
</script>

<template>
  <div class="champs"><Champ v-slot="c" libelle="Bâtiment (facultatif)"><input :id="c.id" v-model="batiment" maxlength="60" placeholder="Ex. Bâtiment A" :list="`${id}-b`" autocomplete="off"></Champ>
    <Champ v-slot="c" libelle="Espace"><input :id="c.id" v-model="piece" maxlength="60" placeholder="Ex. Salon" :list="`${id}-p`" autocomplete="off"></Champ>
    <datalist :id="`${id}-b`"><option v-for="x in uniques(tous.map((d) => d.building))" :key="x" :value="x" /></datalist><datalist :id="`${id}-p`"><option v-for="x in uniques(tous.map((d) => d.room))" :key="x" :value="x" /></datalist></div>
</template>
