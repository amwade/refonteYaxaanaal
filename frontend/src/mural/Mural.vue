<!-- Écran de hall ou de poste de garde : chiffres du site lus de loin, aucune commande, aucun nom de personne. -->
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { lireSupervision } from '../commun/api.js';
import { cap1, hhmm } from '../commun/format.js';
import Chiffres from './Chiffres.vue';
import HorsHoraires from './HorsHoraires.vue';
import ProfilJour from './ProfilJour.vue';

// /mural?site=<identifiant> : un seul site de la passerelle (sans paramètre, comme avant)
const SITE = new URLSearchParams(location.search).get('site') || '';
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

// Passerelle muette : bandeau, dernières valeurs en gris, nouvel essai au prochain passage (10 s)
watch(downSince, (v) => document.documentElement.classList.toggle('is-stale', Boolean(v)));

async function loadDevices() {
  try { tous.value = await lireSupervision('devices'); loaded.value = true; downSince.value = null; }
  catch { downSince.value ||= Date.now(); }
}
const q = SITE ? `?site=${encodeURIComponent(SITE)}` : '';
async function loadSlow() {
  const [e, s] = await Promise.all([lireSupervision(`energy/today${q}`).catch(() => null), lireSupervision(`savings/summary${q}`).catch(() => null)]);
  if (e) energy.value = e;
  if (s) savings.value = s;
}
async function loadSite() {
  try { brut.value = await lireSupervision('config'); siteLoaded.value = true; } catch { /* gardé : dernier réglage connu */ }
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
  <main class="wall">
    <header class="wall-h">
      <img src="/img/mark-120.png" width="56" height="56" alt="Yaxaanaal">
      <h1 id="w-site">{{ cfg.siteName || 'Yaxaanaal' }}</h1>
      <span class="wall-date" id="w-date">{{ date }}</span>
      <span class="wall-time num" id="w-time">{{ hhmm(now) }}</span>
    </header>
    <p class="wall-down" id="w-down" role="status" :hidden="!downSince">{{ downSince ? `Passerelle injoignable depuis ${hhmm(downSince)} : dernières valeurs affichées.` : '' }}</p>

    <p class="wall-down" id="w-unknown" role="alert" :hidden="!inconnu">Site inconnu : vérifiez l'adresse de cet affichage.</p>
    <Chiffres :devices="devices" :ready="ready" :cfg="cfg" :savings="savings" />

    <div class="wall-m">
      <ProfilJour :energy="energy" />
      <HorsHoraires :devices="devices" :ready="ready" />
    </div>

    <footer class="wall-f"><span id="w-hours">{{ hours }}</span><span>Actualisé toutes les 10 s</span></footer>
  </main>
</template>
