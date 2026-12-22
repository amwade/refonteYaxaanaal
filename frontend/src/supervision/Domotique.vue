<script setup>
import { computed } from 'vue';
import HistoriqueEnergie from './HistoriqueEnergie.vue';
import RepartitionEnergie from './RepartitionEnergie.vue';
import CourbeTotale from './CourbeTotale.vue';
import CourantCarte from './CourantCarte.vue';
import CompteurDetail from './CompteurDetail.vue';
import BarreLieux from './BarreLieux.vue';
import FicheEquipement from './FicheEquipement.vue';
import FicheCapteur from './FicheCapteur.vue';
import BoutonEteindre from './BoutonEteindre.vue';
import FiltreEtat from './FiltreEtat.vue';
import Icone from '../commun/Icone.vue';
import { BACK, S, place } from './etat.js';
import { aucunIci, montre, placeGroups, placeSum } from './lieux.js';

const groupes = computed(() => placeGroups(S.devices)?.map((g) => {
  const vus = g.items.filter(montre);
  return { ...g, cache: !vus.length, total: vus.length ? placeSum(vus) : '' };
}));
</script>

<template>
  <section class="page" id="page-devices" :hidden="S.page !== 'devices'">
    <CompteurDetail />
    <HistoriqueEnergie />
    <RepartitionEnergie />
    <CourbeTotale />
    <CourantCarte />
    <BarreLieux />
    <FiltreEtat />
    <div id="dev-detail" class="stack-lg">
      <template v-if="S.built">
        <div v-if="!S.devices.length" class="card muted">Aucun équipement mesuré. Les équipements s'ajoutent dans le <a :href="`${BACK}#devices`">back-office</a>.</div>
        <template v-else-if="groupes">
          <section v-for="g in groupes" :key="g.k" class="place-group" :data-ids="g.items.map((d) => d.id).join(' ')" :hidden="g.cache">
            <div class="place-h"><h3><Icone :n="place.group === 'building' ? 'building' : 'pin'" /><span>{{ g.label }}</span></h3><span class="muted small num" data-g-sum>{{ g.total }}</span><BoutonEteindre :devs="g.items" :lieu="g.label" /></div>
            <div class="stack-lg"><FicheEquipement v-for="d in g.items" :key="d.id" :d="d" /></div>
          </section>
        </template>
        <div v-else class="stack-lg"><FicheEquipement v-for="d in S.devices" :key="d.id" :d="d" /></div>
        <div class="card muted small" data-place-none :hidden="!aucunIci()">Aucun équipement à cet endroit. Choisissez un autre bâtiment ou une autre pièce, ou effacez la recherche.</div>
      </template>
    </div>
    <section class="sen-sec" id="sen-sec" aria-labelledby="sen-h" :hidden="!S.built || !S.sensors.length">
      <h2 class="sen-sec-t" id="sen-h">Capteurs</h2>
      <div id="sen-detail" class="stack-lg"><template v-if="S.built"><FicheCapteur v-for="s in S.sensors" :key="s.id" :s="s" /></template></div>
    </section>
  </section>
</template>
