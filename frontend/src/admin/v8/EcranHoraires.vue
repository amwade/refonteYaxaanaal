<!-- Domotique › Horaires et plannings (reference/index.html, page schedules) : plannings des équipements du site affiché,
     puis le résumé des horaires du site (modifiés dans Paramètres du site, onglet Horaires). -->
<script setup>
import { computed } from 'vue';
import { S } from '../etat.js';
import { calDate, calDescribe, calKey, calTodayText, cap1 } from '../../commun/outils.js';
import { habillage } from '../../commun/habillage.js';
import { openModal } from '../ui.js';
import { LS, lsCal, lsMulti, lsName } from '../parametres/sites-locaux.js';
import { copyState, planMode, planNext } from '../energie/commun.js';
import EnteteV8 from './EnteteV8.vue';
import IconeV8 from './IconeV8.vue';
import { auSite, lieu, ordreLieu } from './donnees.js';
import { nav, ouvrirOnglet } from './nav.js';

const actif = computed(() => S.page === 'settings' && nav.sous === 'schedules');
const plannings = computed(() => S.devices.filter((d) => auSite(d) && d.relay && (d.planning || d.autoOffAt)).sort(ordreLieu));
const cal = computed(() => lsCal(LS.site) || null);
const semaine = computed(() => cal.value?.weekText || (cal.value?.week ? calDescribe(cal.value.week) : ''));
const aujourdhui = computed(() => (cal.value ? calTodayText(cal.value) : ''));
const jour = computed(() => { S.tic; return calKey(Date.now()); }); // relu à chaque relevé : le jour change à minuit
const feries = computed(() => (cal.value?.holidays || []).filter((h) => h.date >= jour.value).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3));
const periodes = computed(() => (cal.value?.periods || []).filter((p) => p.to >= jour.value).sort((a, b) => a.from.localeCompare(b.from)).slice(0, 3));
const ferie = (h) => `${h.name}, ${calDate(h.date)}${h.estimated ? ' (date estimée)' : ''}`;
const periode = (p) => `${p.name}, du ${calDate(p.from, false)} au ${calDate(p.to)}${p.estimated ? ' (dates estimées)' : ''}`;
const modifierHoraires = () => ouvrirOnglet('settings', 'yax.parametres.onglet', 'horaires');
</script>

<template>
  <section class="page x-ecran" :class="habillage.ui" :hidden="!actif" aria-label="Horaires et plannings">
    <EnteteV8 titre="Horaires et plannings" phrase="Programmez les arrêts des équipements.">
      <button type="button" class="x-btn x-primary" @click="openModal('v8plan')"><IconeV8 n="plus" :s="16" />Nouveau planning</button>
    </EnteteV8>
    <div v-if="plannings.length" class="x-panel x-table-wrap x-module-table"><table>
      <thead><tr><th>Équipement</th><th>Planning</th><th>Prochaine action</th><th>Copie dans le module</th><th>Action</th></tr></thead>
      <tbody><tr v-for="d in plannings" :key="d.id">
        <td>{{ d.name }}<span v-if="lieu(d)" class="x-small x-block">{{ lieu(d) }}</span></td>
        <td>{{ planMode(d) }}</td>
        <td class="num">{{ d.nextAction ? cap1(planNext(d)) : '–' }}</td>
        <td :class="{ 'x-bad': copyState(d).bad }">{{ copyState(d).short || '–' }}</td>
        <td><button type="button" class="x-btn" :aria-label="`Modifier le planning de ${d.name}`" @click="openModal('plan', { id: d.id })">Modifier</button></td>
      </tr></tbody>
    </table></div>
    <div v-else class="x-panel x-empty">Aucun planning sur ce site. « Nouveau planning » programme les arrêts d'un équipement.</div>

    <div class="x-section-head"><h2>Horaires du site{{ lsMulti() ? ` · ${lsName(LS.site)}` : '' }}</h2><button type="button" class="x-text-btn" @click="modifierHoraires">Modifier les horaires du site</button></div>
    <div class="x-panel">
      <div class="x-setting-row"><div><b>Semaine type</b><p class="x-small">{{ semaine || 'Non renseignée' }}</p></div></div>
      <div class="x-setting-row"><div><b>Aujourd'hui</b><p class="x-small">{{ aujourdhui || 'Horaires de la semaine type' }}</p></div></div>
      <div class="x-setting-row"><div><b>Prochains jours fériés</b><p class="x-small">{{ feries.length ? feries.map(ferie).join(' · ') : 'Aucun jour férié à venir dans le calendrier du site' }}</p></div></div>
      <div class="x-setting-row"><div><b>Périodes particulières</b><p class="x-small">{{ periodes.length ? periodes.map(periode).join(' · ') : 'Aucune période particulière à venir' }}</p></div></div>
    </div>
  </section>
</template>
