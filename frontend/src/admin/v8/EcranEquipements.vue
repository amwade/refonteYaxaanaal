<!-- Domotique › Équipements (reference/index.html, devicesPage) : recherche, pièce, état, cartes ou tableau -->
<script setup>
import { computed, watch } from 'vue';
import { S } from '../etat.js';
import { can } from '../../commun/session.js';
import { nf, plural } from '../../commun/outils.js';
import { habillage } from '../../commun/habillage.js';
import { openModal } from '../ui.js';
import EnteteV8 from './EnteteV8.vue';
import IconeV8 from './IconeV8.vue';
import CarteEquipementV8 from './CarteEquipementV8.vue';
import TableEquipementsV8 from './TableEquipementsV8.vue';
import { ETATS, auSite, clePiece, correspond, ordreLieu, piecesDe, selonEtat } from './donnees.js';
import { filtres, nav, ouvrir } from './nav.js';

const ui = computed(() => habillage.ui);
const actif = computed(() => S.page === 'devices' && nav.sous === 'devices');
const devs = computed(() => S.devices.filter(auSite));
const pieces = computed(() => piecesDe(devs.value));
const plusieursBatiments = computed(() => new Set(pieces.value.map((p) => p.batiment)).size > 1);
const nomPiece = (p) => (plusieursBatiments.value ? `${p.batiment || 'Sans bâtiment'} · ${p.nom}` : p.nom);
const liste = computed(() => devs.value.filter((d) => (!filtres.piece || clePiece(d) === filtres.piece) && selonEtat(d, filtres.etat) && correspond(d, filtres.recherche)).sort(ordreLieu));
// Pièce d'un autre site (changement de site dans la barre du haut) : filtre retiré
watch(pieces, (ps) => { if (filtres.piece && !ps.some((p) => p.cle === filtres.piece)) filtres.piece = ''; });
</script>

<template>
  <section class="page x-ecran" :class="ui" :hidden="!actif" aria-label="Équipements">
    <EnteteV8 titre="Équipements" phrase="Allumez, éteignez et programmez les équipements du site.">
      <button type="button" class="x-btn" @click="ouvrir('energy-meter')"><IconeV8 n="zap" :s="16" />Compteur principal</button>
      <button v-if="can('admin')" type="button" class="x-btn x-primary" @click="openModal('add')"><IconeV8 n="plus" :s="16" />Ajouter un appareil</button>
    </EnteteV8>
    <div class="x-filterbar" role="search" aria-label="Filtrer les équipements">
      <input v-model="filtres.recherche" type="search" placeholder="Rechercher un équipement ou une pièce…" aria-label="Rechercher un équipement" maxlength="60">
      <select v-model="filtres.piece" aria-label="Espace"><option value="">Toutes</option><option v-for="p in pieces" :key="p.cle" :value="p.cle">{{ nomPiece(p) }}</option></select>
      <select v-model="filtres.etat" aria-label="État"><option v-for="[k, l] in ETATS" :key="k" :value="k">{{ l }}</option></select>
    </div>
    <p class="sr" aria-live="polite">{{ nf(liste.length) }} {{ plural(liste.length, 'équipement affiché', 'équipements affichés') }}</p>
    <div v-if="!liste.length" class="x-panel x-empty">{{ devs.length ? 'Aucun équipement correspondant.' : 'Aucun équipement sur ce site.' }}</div>
    <TableEquipementsV8 v-else-if="ui === 'business'" :liste="liste" />
    <div v-else class="x-devices-grid"><CarteEquipementV8 v-for="d in liste" :key="d.id" :d="d" /></div>
  </section>
</template>
