<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import { session } from '../commun/session.js';
import { calTodayText, cap1, hhmm, plural } from '../commun/outils.js';
import { useTheme } from './theme.js';
import PastilleSite from './PastilleSite.vue';
import { PAGES, S, acc, alertesVisibles, openAlerts, siteCal } from './etat.js';

const { libelle, icone, basculer } = useTheme();
const sousTitre = computed(() => {
  if (!S.lu) return '';
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const last = Math.max(0, ...S.devices.map((d) => d.lastSeen || 0));
  return [cap1(date), last ? `relevé à ${hhmm(last)}` : '', calTodayText(siteCal())].filter(Boolean).join(' · ');
});
const recherche = computed(() => (S.page === 'access' ? 'Rechercher un terminal' : 'Rechercher un équipement'));
const n = computed(() => alertesVisibles.value.length);
const chercher = (e) => (S.search = e.target.value.trim().toLowerCase());
</script>

<template>
  <header class="top">
    <img class="top-mark" src="/img/mark-40.png" srcset="/img/mark-80.png 2x, /img/mark-120.png 3x" width="32" height="32" alt="">
    <div class="top-t">
      <h1 id="title">{{ PAGES[S.page || 'dashboard'] }}</h1>
      <p id="subtitle" class="muted num">{{ sousTitre }}</p>
    </div>
    <PastilleSite />
    <label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <span class="sr">{{ recherche }}</span><input id="search" type="search" :placeholder="recherche" @input="chercher"></label>
    <button type="button" class="icon-btn top-theme" data-theme-toggle :aria-label="libelle" :title="libelle" @click="basculer"><Icone :n="icone" /></button>
    <a class="top-acc" :class="{ 'is-on': session.me }" id="top-acc" href="/admin/"><span id="top-acc-ic"><Icone v-if="session.known" :n="session.me ? 'lock' : 'login'" /></span><span class="top-acc-l" id="top-acc-l">{{ session.me ? 'Back-office' : 'Se connecter pour commander' }}</span></a>
    <a class="top-journal" id="top-journal" href="/admin/#overview" :hidden="!session.control">Journal</a>
    <button type="button" class="icon-btn bell" :class="{ 'has-alerts': n > 0 }" id="bell" :aria-label="!S.lu ? 'Alertes' : n ? `À traiter : ${n} ${plural(n, 'alerte')}` : 'À traiter : aucune alerte'"
      aria-haspopup="dialog" :aria-expanded="S.alertesOuvertes" aria-controls="alerts-pop" :hidden="!session.control" @click="openAlerts()">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"/></svg><span class="badge num" id="bell-n" :hidden="!n">{{ n || '' }}</span></button>
  </header>
</template>
