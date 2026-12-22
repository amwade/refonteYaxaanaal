<!-- Classement de la consommation de la période par bâtiment, pièce ou équipement -->
<script setup>
import { computed } from 'vue';
import { kwh, nf } from '../commun/outils.js';
import { S } from './etat.js';
import { H, PERIODES, groupe, regroupements, repartition, vue } from './historique.js';

const VISIBLES = 8;
const lignes = computed(() => (H.tout ? repartition.value : repartition.value.slice(0, VISIBLES)));
const reste = computed(() => repartition.value.length - VISIBLES);
const pct = (p) => (p > 0 && p < 1 ? 'moins de 1' : nf(Math.round(p)));
</script>

<template>
  <section class="card rep" id="rep-card" aria-labelledby="rep-h" :hidden="!S.built || !S.devices.length || !repartition.length">
    <template v-if="repartition.length">
      <div class="card-h">
        <h2 id="rep-h">Répartition sur {{ PERIODES.find(([p]) => p === H.period)[1] }}</h2>
        <div v-if="regroupements.length > 1" class="seg" role="group" aria-label="Regroupement de la répartition">
          <button v-for="[g, l] in regroupements" :key="g" type="button" :aria-pressed="groupe === g" @click="H.group = g; H.tout = false">{{ l }}</button>
        </div>
      </div>
      <ul class="rep-l">
        <li v-for="l in lignes" :key="l.k">
          <div class="rep-t"><span class="rep-n"><b>{{ l.nom }}</b> <span v-if="l.ou" class="muted">{{ l.ou }}</span></span>
            <span class="num">{{ kwh(l.wh) }} kWh<template v-if="l.cout != null"> · {{ nf(l.cout) }} {{ vue && H.v.currency }}</template> · {{ pct(l.part) }} %<span v-if="l.off > 0" class="rep-off"> · {{ kwh(l.off) }} kWh hors horaires</span></span></div>
          <div class="rep-b" aria-hidden="true"><span :style="{ width: `${l.largeur}%` }"><i :style="{ width: `${100 - l.partOff}%` }"></i><i v-if="l.partOff > 0" class="o" :style="{ width: `${l.partOff}%` }"></i></span></div>
        </li>
      </ul>
      <button v-if="reste > 0" type="button" class="btn-ghost rep-plus" :aria-expanded="H.tout" @click="H.tout = !H.tout">{{ H.tout ? 'Réduire la liste' : `Afficher ${reste > 1 ? `les ${reste} autres` : "l'autre ligne"}` }}</button>
    </template>
  </section>
</template>
