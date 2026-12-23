<!-- Écran de hall ou de poste de garde : chiffres du site lus de loin, aucune commande, aucun nom de personne. -->
<script setup>
import { computed, onMounted, onUnmounted, ref, watch, watchEffect } from 'vue';
import { cap1, hhmm } from '../commun/outils.js';
import { stocke } from '../etat/magasin.js';
import { lire } from './outils.js';
import Chiffres from './Chiffres.vue';
import HorsHoraires from './HorsHoraires.vue';
import ProfilJour from './ProfilJour.vue';

// /mural?site=<identifiant> : un seul site de la passerelle (sans paramètre, comme avant)
const SITE = new URLSearchParams(location.search).get('site') || '';
// Apparence : ?ui=home|nexus|business, sinon le choix de ce poste, sinon celui de la passerelle, sinon Nexus (sombre, pour un écran de salle)
const INTERFACES = ['home', 'nexus', 'business'];
const choix = new URLSearchParams(location.search).get('ui') || stocke('yax.ui');
const ui = computed(() => (INTERFACES.includes(choix) ? choix : INTERFACES.includes(brut.value.ui) ? brut.value.ui : 'nexus'));
const brut = ref({}), tous = ref([]);
const cfg = computed(() => {
  const s = SITE && (brut.value.sites || []).find((x) => x.id === SITE);
  if (!s) return brut.value;
  return { ...brut.value, siteName: s.name, tariffPerKwh: s.tariffPerKwh, calendar: s.calendar, today: s.today };
});
const inconnu = computed(() => Boolean(SITE) && Boolean(brut.value.sites) && !brut.value.sites.some((x) => x.id === SITE));
const devices = computed(() => (SITE ? tous.value.filter((d) => (d.site || 'principal') === SITE) : tous.value));
const energy = ref(null), savings = ref(null);
const loaded = ref(false), siteLoaded = ref(false), downSince = ref(null), now = ref(new Date());

const date = computed(() => cap1(now.value.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })));
// Les totaux s'affichent dès que les réglages ou les équipements ont été lus.
const ready = computed(() => loaded.value || siteLoaded.value);
const hours = computed(() => [cfg.value.calendar?.weekText && `Horaires : ${cfg.value.calendar.weekText}`, cfg.value.today?.text].filter(Boolean).join(' · '));

watchEffect(() => {
  document.documentElement.dataset.ui = ui.value;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', ui.value === 'nexus' ? '#152239' : '#ffffff');
});
// Passerelle muette : bandeau, dernières valeurs en gris, nouvel essai au prochain passage (10 s)
watch(downSince, (v) => document.documentElement.classList.toggle('is-stale', Boolean(v)));

async function loadDevices() {
  try { tous.value = await lire('devices'); loaded.value = true; downSince.value = null; }
  catch { downSince.value ||= Date.now(); }
}
const q = SITE ? `?site=${encodeURIComponent(SITE)}` : '';
async function loadSlow() {
  const [e, s] = await Promise.all([lire(`energy/today${q}`).catch(() => null), lire(`savings/summary${q}`).catch(() => null)]);
  if (e) energy.value = e;
  if (s) savings.value = s;
}
async function loadSite() {
  try { brut.value = await lire('config'); siteLoaded.value = true; } catch { /* gardé : dernier réglage connu */ }
}

const timers = [];
onMounted(async () => {
  await loadSite();
  await loadDevices();
  loadSlow();
  timers.push(setInterval(() => { now.value = new Date(); }, 5000), setInterval(loadDevices, 10000),
    setInterval(loadSlow, 60000), setInterval(loadSite, 300000));
});
onUnmounted(() => timers.forEach(clearInterval));
</script>

<template>
  <div class="shell seule mural" :class="ui">
    <div class="area">
      <header class="topbar">
        <div class="logo"><img src="/img/logo-160.png" srcset="/img/logo-320.png 2x" width="56" height="56" alt="Yaxaanaal"><h1 id="w-site">{{ cfg.siteName || 'Yaxaanaal' }}</h1></div>
        <div class="top-right"><span class="mural-l" id="w-date">{{ date }}</span><span class="mural-heure" id="w-time">{{ hhmm(now) }}</span></div>
      </header>
      <main class="main">
        <div class="offline-banner" id="w-down" role="status" :hidden="!downSince">{{ downSince ? `Passerelle injoignable depuis ${hhmm(downSince)} : dernières valeurs affichées.` : '' }}</div>
        <div class="offline-banner" id="w-unknown" role="alert" :hidden="!inconnu">Site inconnu : vérifiez l'adresse de cet affichage.</div>
        <Chiffres :devices="devices" :ready="ready" :cfg="cfg" :savings="savings" />
        <div class="dash-grid">
          <ProfilJour :energy="energy" />
          <HorsHoraires :devices="devices" :ready="ready" />
        </div>
        <p class="notice"><span id="w-hours">{{ hours }}</span><span>Actualisé toutes les 10 s</span></p>
      </main>
    </div>
  </div>
</template>
