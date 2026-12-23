<!-- Espaces du site (fonction roomsView) : une carte par pièce ; elle ouvre les équipements de la pièce -->
<script setup>
import { computed } from 'vue';
import Ico from '../ui/Ico.vue';
import { iconePiece, pieces, plusieursBatiments } from '../etat/equipements.js';
import { plural } from '../commun/outils.js';
import { aller } from '../coque/navigation.js';

const p = defineProps({ limite: { type: Number, default: 0 } });
const liste = computed(() => (p.limite ? pieces.value.slice(0, p.limite) : pieces.value));
const contenu = (x) => [`${x.n} ${plural(x.n, 'équipement')}`, x.capteurs && `${x.capteurs} ${plural(x.capteurs, 'capteur')}`, plusieursBatiments.value && x.batiment].filter(Boolean).join(' · ');
</script>

<template>
  <div v-if="liste.length" class="rooms"><button v-for="x in liste" :key="x.cle" type="button" class="room" @click="aller('devices', x.cle)"><Ico :n="iconePiece(x.nom)" :s="29" /><strong>{{ x.nom }}</strong><small>{{ contenu(x) }}</small><div class="room-foot"><span>{{ x.actifs }} {{ plural(x.actifs, 'actif') }}</span><Ico n="arrow" :s="15" /></div></button></div>
  <div v-else class="panel empty">Aucun équipement sur ce site.</div>
</template>
