<!-- Tableau de la maquette (fonction table). Textes simples par « lignes », ou des <tr> dans le contenu.
     cols : textes, ou { t, droite } pour une colonne de chiffres. nu : sans cadre (déjà dans un panneau). -->
<script setup>
import { computed } from 'vue';

const p = defineProps({ cols: { type: Array, required: true }, lignes: { type: Array, default: null }, vide: { type: String, default: 'Rien à afficher.' }, nombre: { type: Number, default: null }, titre: { type: String, default: '' }, nu: Boolean });
const tetes = computed(() => p.cols.map((c) => (typeof c === 'string' ? { t: c } : c)));
const n = computed(() => p.nombre ?? p.lignes?.length ?? null);
</script>

<template>
  <div class="table-wrap module-table" :class="{ panel: !nu }">
    <table>
      <caption v-if="titre" class="sr">{{ titre }}</caption>
      <thead><tr><th v-for="(c, i) in tetes" :key="i" scope="col" :class="{ droite: c.droite }"><span v-if="c.cache" class="sr">{{ c.t }}</span><template v-else>{{ c.t }}</template></th></tr></thead>
      <tbody>
        <slot><tr v-for="(l, i) in lignes" :key="i"><td v-for="(c, j) in l" :key="j" :class="{ droite: tetes[j]?.droite }">{{ c }}</td></tr></slot>
      </tbody>
    </table>
    <div v-if="n === 0" class="empty">{{ vide }}</div>
  </div>
</template>
