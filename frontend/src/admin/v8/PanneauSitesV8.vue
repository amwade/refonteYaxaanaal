<!-- État des sites de cette passerelle (reference/index.html, sitePanel) : équipements en ligne, site affiché -->
<script setup>
import { computed } from 'vue';
import { nf, plural } from '../../commun/outils.js';
import { S } from '../etat.js';
import { LS, lsOf, lsPick, lsSites } from '../parametres/sites-locaux.js';
import IconeV8 from './IconeV8.vue';

const sites = computed(() => lsSites().map((x) => {
  const ds = S.devices.filter((d) => lsOf(d) === x.id);
  return { ...x, total: ds.length, enLigne: ds.filter((d) => d.online).length };
}));
</script>

<template>
  <div class="x-panel">
    <div class="x-panel-head"><h2>État des sites</h2><span class="x-pill good">{{ nf(sites.length) }} {{ plural(sites.length, 'site') }}</span></div>
    <div v-for="x in sites" :key="x.id" class="x-site-row">
      <div class="x-cell-flex"><span class="x-device-logo"><IconeV8 n="building" /></span>
        <div><b>{{ x.name }}</b><span class="x-small">{{ x.total ? `${nf(x.enLigne)}/${nf(x.total)} équipements en ligne` : 'Aucun équipement' }}</span></div></div>
      <button type="button" class="x-btn" :disabled="x.id === LS.site" :aria-label="x.id === LS.site ? `${x.name} : site affiché` : `Ouvrir ${x.name}`" @click="lsPick(x.id)">{{ x.id === LS.site ? 'Actuel' : 'Ouvrir' }}</button>
    </div>
  </div>
</template>
