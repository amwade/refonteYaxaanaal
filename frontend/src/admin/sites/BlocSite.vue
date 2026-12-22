<!-- Site affiché dans le menu ; sur une console, liste des sites rattachés -->
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { nf } from '../../commun/outils.js';
import { openModal } from '../ui.js';
import { lsLabel } from '../parametres/sites-locaux.js';
import { ST, stAll, stAlerts, stEtat, stLinked, stRemoteOnly } from './sites.js';

const racine = ref(null);
const liste = computed(() => stAll().filter(stLinked));
const multi = computed(() => Boolean(ST.v && (ST.v.mode === 'console' || ST.v.restricted) && liste.value.length > 1));
// Compte limité à d'autres sites : le menu nomme ses sites, jamais cette passerelle qu'il ne voit pas
const nom = computed(() => {
  if (stRemoteOnly() && ST.v) { const mine = liste.value.filter((s) => !s.local); return mine.length === 1 ? mine[0].name : `${nf(mine.length)} sites`; }
  return lsLabel();
});
const alertes = (s) => { const a = stAlerts(s.report); return a.critical + a.warning; };
watch(multi, (m) => { if (!m) ST.menu = false; });

const bouton = () => racine.value.querySelector('#site-pick');
async function basculer() {
  if (!multi.value) return;
  ST.menu = !ST.menu;
  if (ST.menu) { await nextTick(); racine.value.querySelector('#site-menu button')?.focus(); }
}
function aller(id) {
  ST.menu = false;
  if (id === 'local') { location.hash = 'overview'; return; }
  location.hash = 'sites';
  openModal('site', { id });
}
const dehors = (e) => { if (ST.menu && !racine.value.contains(e.target)) ST.menu = false; };
const echap = (e) => { if (e.key === 'Escape' && ST.menu) { ST.menu = false; bouton().focus(); } };
onMounted(() => { document.addEventListener('click', dehors); document.addEventListener('keydown', echap); });
onBeforeUnmount(() => { document.removeEventListener('click', dehors); document.removeEventListener('keydown', echap); });
</script>

<template>
  <div class="site-w" id="site-w" ref="racine">
    <button type="button" class="site" :class="{ multi }" id="site-pick" aria-haspopup="menu" :aria-expanded="ST.menu" aria-controls="site-menu" :aria-disabled="!multi" @click="basculer"><svg class="site-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M2 21h20M8 8h2M8 12h2M8 16h2M17 13v.5M17 17v.5"/></svg><span class="site-l">Site</span><span class="site-n" id="site-name">{{ nom }}</span><svg class="site-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    <div class="site-menu" id="site-menu" role="menu" aria-label="Changer de site" :hidden="!ST.menu">
      <template v-if="multi">
        <button v-for="s in liste" :key="s.id" type="button" role="menuitem" :data-site-go="s.id" @click="aller(s.id)"><span class="dot" :class="stEtat(s)[0]"></span><span class="grow">{{ s.name }}<small v-if="s.local">ce site</small></span><span v-if="alertes(s)" class="chip warn">{{ nf(alertes(s)) }}</span></button>
        <a href="#sites" data-page-link="sites" class="site-menu-all" @click="ST.menu = false">Tous les sites</a>
      </template>
    </div>
  </div>
</template>
