<!-- Pastille du site : choix du bâtiment sur le tableau de bord et Domotique et énergie, simple nom ailleurs.
     Plusieurs sites sur la passerelle : un groupe par site ; valeur [site, bâtiment] en JSON. -->
<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import { NO_PLACE, S, bOf, choisirSite, curSite, multiSite, place, placeChanged, places, siteList, siteOf, uniqSorted } from './etat.js';

const full = computed(() => ['dashboard', 'devices'].includes(S.page || 'dashboard'));
const bs = computed(() => uniqSorted(places().map(bOf)));
const noB = computed(() => places().some((d) => !bOf(d)));
const groupes = computed(() => {
  const items = [...S.all.devices, ...S.all.sensors];
  return siteList().map((st) => {
    const mine = items.filter((d) => siteOf(d) === st.id);
    const liste = full.value ? uniqSorted(mine.map(bOf)) : [], sans = mine.some((d) => !bOf(d));
    const o = (b, l) => ({ v: JSON.stringify([st.id, b]), l, choisi: st.id === curSite().id && b === (full.value ? place.building : '') });
    if (!liste.length) return { id: st.id, options: [o('', st.name)] };
    return { id: st.id, label: st.name, options: [o('', `${st.name}, tous les bâtiments`), ...liste.map((b) => o(b, b)), ...(sans ? [o(NO_PLACE, 'Sans bâtiment')] : [])] };
  });
});
const choisi = computed(() => groupes.value.flatMap((g) => g.options).find((o) => o.choisi)?.v);
function batiment(e) { place.building = e.target.value; place.room = ''; placeChanged(false); }
</script>

<template>
  <div class="site-pill-w" id="site-pill">
    <label v-if="multiSite()" class="site-pill"><Icone n="building" /><span class="sr">{{ full ? 'Site et bâtiment affichés' : 'Site affiché' }}</span>
      <select data-place="site" :value="choisi" @change="choisirSite($event.target.value)">
        <template v-for="g in groupes" :key="g.id">
          <optgroup v-if="g.label" :label="g.label"><option v-for="o in g.options" :key="o.v" :value="o.v">{{ o.l }}</option></optgroup>
          <option v-else :value="g.options[0].v">{{ g.options[0].l }}</option>
        </template>
      </select><Icone n="chev" class="pill-chev" /></label>
    <label v-else-if="bs.length && full" class="site-pill"><Icone n="building" /><span class="sr">Bâtiment affiché</span>
      <select data-place="building" :value="place.building" @change="batiment">
        <option value="">{{ S.cfg.siteName }}, tous les bâtiments</option>
        <option v-for="b in bs" :key="b" :value="b">{{ b }}</option>
        <option v-if="noB" :value="NO_PLACE">Sans bâtiment</option>
      </select><Icone n="chev" class="pill-chev" /></label>
    <span v-else class="site-pill"><Icone v-if="S.cfgLu" n="building" /><template v-if="!S.cfgLu">Site principal</template><span v-else>{{ S.cfg.siteName }}</span></span>
  </div>
</template>
