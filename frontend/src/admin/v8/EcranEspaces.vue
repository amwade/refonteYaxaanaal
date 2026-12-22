<!-- Sites et espaces › Espaces et pièces (reference/index.html, page rooms) : une carte par pièce, puis l'état des sites -->
<script setup>
import { computed } from 'vue';
import { S } from '../etat.js';
import { habillage } from '../../commun/habillage.js';
import EnteteV8 from './EnteteV8.vue';
import PiecesV8 from './PiecesV8.vue';
import PanneauSitesV8 from './PanneauSitesV8.vue';
import { auSite, piecesDe } from './donnees.js';
import { nav, voirPiece } from './nav.js';

const actif = computed(() => S.page === 'devices' && nav.sous === 'rooms');
const devs = computed(() => S.devices.filter(auSite));
const pieces = computed(() => piecesDe(devs.value));
</script>

<template>
  <section class="page x-ecran" :class="habillage.ui" :hidden="!actif" aria-label="Espaces et pièces">
    <EnteteV8 titre="Sites et espaces" phrase="Sélectionnez un espace pour afficher ses équipements." />
    <PiecesV8 v-if="pieces.length" :pieces="pieces" @choisir="(r) => voirPiece(r.cle)" />
    <div v-else class="x-panel x-empty">Aucun équipement sur ce site. La pièce d'un équipement se renseigne dans sa fiche (Modifier).</div>
    <div class="x-bloc"><PanneauSitesV8 /></div>
  </section>
</template>
