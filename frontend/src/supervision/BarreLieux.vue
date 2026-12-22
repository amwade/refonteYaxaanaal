<!-- Pièce et regroupement : affichée dès qu'il y a au moins deux lieux -->
<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import BoutonEteindre from './BoutonEteindre.vue';
import { NO_PLACE, S, bOf, inBuilding, matches, place, placeChanged, places, rOf, uniqSorted, barreUtile } from './etat.js';
import { placeSum } from './lieux.js';

const visible = computed(() => S.built && barreUtile());
const inB = computed(() => places().filter(inBuilding));
const rs = computed(() => uniqSorted(inB.value.map(rOf)));
const sans = computed(() => inB.value.filter((d) => !rOf(d)).length);
const combien = (r) => inB.value.filter((d) => rOf(d) === r).length;
const groupes = computed(() => [['none', 'Sans regroupement'], ...(uniqSorted(places().map(bOf)).length ? [['building', 'Par bâtiment']] : []), ['room', 'Par pièce']]);
const total = computed(() => {
  const vus = S.devices.filter(matches);
  return S.devices.length ? `${vus.length} équipement${vus.length > 1 ? 's' : ''} · ${placeSum(vus).replace(/^\d+ en marche sur \d+ · /, '')}` : '';
});
// Sans regroupement il n'y a pas de titre de groupe : le bouton du lieu choisi est dans la barre
const choisi = computed(() => {
  if (place.group !== 'none' || !(place.room || place.building)) return null;
  const v = place.room || place.building;
  return { lieu: v === NO_PLACE ? (place.room ? 'Sans pièce' : 'Sans bâtiment') : v, texte: place.room ? 'Éteindre la pièce' : 'Éteindre le bâtiment' };
});
function piece(e) { place.room = e.target.value; placeChanged(false); }
function grouper(g) { if (place.group !== g) { place.group = g; placeChanged(true); } }
</script>

<template>
  <div class="place-bar" data-place-bar :hidden="!visible">
    <template v-if="visible">
      <label class="place-sel"><Icone n="pin" /><span class="sr">Pièce</span><select data-place="room" :value="place.room" @change="piece">
        <option value="">Toutes les pièces ({{ inB.length }})</option>
        <option v-for="r in rs" :key="r" :value="r">{{ r }} ({{ combien(r) }})</option>
        <option v-if="sans && rs.length" :value="NO_PLACE">Sans pièce ({{ sans }})</option></select></label>
      <div class="seg" role="group" aria-label="Regrouper les équipements">
        <button v-for="[v, l] in groupes" :key="v" type="button" :data-place-group="v" :aria-pressed="place.group === v" @click="grouper(v)">{{ l }}</button>
      </div>
      <span class="muted small num place-sum" data-place-sum>{{ total }}</span>
      <BoutonEteindre v-if="choisi" :devs="S.devices" :lieu="choisi.lieu" :texte="choisi.texte" />
    </template>
  </div>
</template>
