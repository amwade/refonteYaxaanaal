<!-- Sécurité en bas du tableau de bord : partitions, terminaux, quatre premières caméras, derniers passages sans nom. Absent si le site
     n'a ni centrale, ni caméra, ni terminal. -->
<script setup>
import { computed } from 'vue';
import Cameras from './Cameras.vue';
import Panneau from '../ui/Panneau.vue';
import Pastille from '../ui/Pastille.vue';
import { accResult, accTermState, cap1, dayLabel, plural } from '../commun/outils.js';
import { cameras, centrales } from '../etat/donnees.js';
import { useLecture } from '../etat/lecture.js';
import { surSite } from '../etat/site.js';
import { aller } from '../coque/navigation.js';

const acces = useLecture('/access', 5000);
const passages = useLecture('/access/events?limit=30', 5000);
const terminaux = computed(() => (acces.v?.terminals || []).filter(surSite));
const ici = computed(() => new Set(terminaux.value.map((t) => t.id)));
const recents = computed(() => (Array.isArray(passages.v) ? passages.v : []).filter((e) => ici.value.has(e.terminal)).slice(0, 3));
const TON = { on: 'good', ok: 'good', bad: 'bad', warn: 'warn', off: '' };
const lignes = computed(() => [
  ...centrales.value.flatMap((a) => (a.online === false || a.pausedUntil ? [{ cle: a.id, nom: a.name, ton: 'bad', texte: a.pausedUntil ? 'Mot de passe refusé' : 'Hors ligne' }]
    : a.subsystems.map((s) => ({ cle: `${a.id}:${s.id}`, nom: centrales.value.length > 1 ? `${a.name} · ${s.name}` : s.name, ton: s.alarm ? 'bad' : s.arming === 'disarm' ? '' : 'good', texte: s.alarm ? 'Alarme en cours' : cap1(s.label) })))),
  ...terminaux.value.map((t) => { const [c, texte] = accTermState(t); return { cle: t.id, nom: t.name, ton: TON[c], texte }; })
]);
const horsLigne = computed(() => cameras.value.filter((c) => c.online === false).length);
</script>

<template>
  <template v-if="lignes.length || cameras.length">
    <div class="section-head"><h2>Sécurité du site</h2><button type="button" class="text-btn" @click="aller('security')">Tout voir</button></div>
    <div v-if="lignes.length" class="dash-grid" :class="{ seul: !recents.length }">
      <Panneau titre="Alarme et accès" balise="div"><div v-for="l in lignes" :key="l.cle" class="site-row"><b>{{ l.nom }}</b><Pastille :ton="l.ton">{{ l.texte }}</Pastille></div></Panneau>
      <Panneau v-if="recents.length" titre="Derniers passages" balise="div"><div v-for="(e, i) in recents" :key="i" class="event-row"><div><b>{{ e.terminalName }}</b><span class="small">{{ accResult(e)[1].split(' · ')[0] }}</span></div><span class="small">{{ dayLabel(e.ts) }}</span></div></Panneau>
    </div>
    <p v-if="cameras.length" class="small">{{ horsLigne ? `${cameras.length - horsLigne} ${plural(cameras.length - horsLigne, 'caméra')} sur ${cameras.length} en ligne` : `${cameras.length} ${plural(cameras.length, 'caméra')} en ligne` }}</p>
    <Cameras v-if="cameras.length" :limite="4" direct="" :rythme="10000" />
  </template>
</template>
