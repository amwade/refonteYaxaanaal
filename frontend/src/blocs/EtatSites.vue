<!-- État des sites (fonction sitePanel) : ceux de cette passerelle, puis ceux des autres passerelles suivies par la console centrale -->
<script setup>
import { computed } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Ico from '../ui/Ico.vue';
import Pastille from '../ui/Pastille.vue';
import { plural } from '../commun/outils.js';
import { SUPERVISION } from '../etat/api.js';
import { S } from '../etat/magasin.js';
import { useLecture } from '../etat/lecture.js';
import { compteDistant, droits } from '../etat/session.js';
import { choisirSite, iconeSite, siteDe, siteId, sites } from '../etat/site.js';
import { ouvrir } from '../ui/fenetres.js';
import { aller } from '../coque/navigation.js';

const autres = useLecture(() => (!SUPERVISION && droits.operer ? '/sites' : ''), 15000);
const ici = computed(() => (compteDistant.value ? [] : sites.value.map((s) => { const ds = S.tous.devices.filter((d) => siteDe(d) === s.id); return { ...s, n: ds.length, ok: ds.filter((d) => d.online).length }; })));
const distants = computed(() => (autres.v?.sites || []).map((s) => { const ds = s.report?.devices || []; return { id: s.id, name: s.name, etat: s.state, n: ds.length, ok: ds.filter((d) => d.online).length }; }));
const total = computed(() => ici.value.length + distants.value.length);
const ETATS = { down: 'injoignable', invited: 'en attente de rattachement', expired: 'clé expirée', detached: 'détaché' };
function voir(s) { choisirSite(s.id); aller('dashboard'); }
</script>

<template>
  <div class="panel"><div class="panel-head"><h2>État des sites</h2><Pastille ton="good">{{ total }} {{ plural(total, 'site') }}</Pastille></div>
    <div v-for="s in ici" :key="s.id" class="site-row"><div class="cell-flex"><span class="device-logo"><Ico :n="iconeSite(s)" /></span><div><b>{{ s.name }}</b><span class="small">{{ s.ok }}/{{ s.n }} {{ plural(s.n, 'équipement') }} en ligne</span></div></div><Bouton @click="voir(s)">{{ s.id === siteId ? 'Actuel' : 'Ouvrir' }}</Bouton></div>
    <div v-for="s in distants" :key="`d-${s.id}`" class="site-row"><div class="cell-flex"><span class="device-logo"><Ico n="building" /></span><div><b>{{ s.name }}</b><span class="small">Autre passerelle · {{ ETATS[s.etat] || `${s.ok}/${s.n} ${plural(s.n, 'équipement')} en ligne` }}</span></div></div><Bouton @click="ouvrir('site-distant', { id: s.id })">Ouvrir</Bouton></div>
    <p v-if="autres.erreur && !autres.v" class="small">Autres passerelles : {{ autres.erreur }}</p></div>
</template>
