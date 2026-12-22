<!-- Cartes des espaces (reference/index.html, roomsView) : pièce, nombre d'équipements et d'équipements en marche -->
<script setup>
import { computed } from 'vue';
import { nf, plural } from '../../commun/outils.js';
import IconeV8 from './IconeV8.vue';
import { iconePiece } from './donnees.js';

const p = defineProps({ pieces: Array });
defineEmits(['choisir']);
// Le bâtiment n'est rappelé que si les pièces en ont plusieurs
const batiments = computed(() => new Set(p.pieces.map((x) => x.batiment)).size > 1);
</script>

<template>
  <div class="x-rooms">
    <button v-for="r in pieces" :key="r.cle" type="button" class="x-room" @click="$emit('choisir', r)">
      <IconeV8 :n="iconePiece(r.nom)" :s="29" />
      <strong>{{ r.nom }}</strong>
      <small>{{ batiments ? `${r.batiment || 'Sans bâtiment'} · ` : '' }}{{ nf(r.n) }} {{ plural(r.n, 'équipement') }}</small>
      <div class="x-room-foot"><span>{{ nf(r.actifs) }} {{ plural(r.actifs, 'actif') }}</span><IconeV8 n="arrow" :s="15" /></div>
    </button>
  </div>
</template>
