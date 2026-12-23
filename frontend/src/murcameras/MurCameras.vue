<!-- Mur de caméras : plusieurs caméras à l'écran, disposition gardée sur le poste. Mêmes données que la supervision,
     aucune commande, aucune adresse. -->
<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Ico from '../ui/Ico.vue';
import { hhmm } from '../commun/outils.js';
import { api, siSessionPerdue } from '../etat/api.js';
import { lireEnDirect } from '../etat/images.js';
import { S } from '../etat/magasin.js';
import { DEFILEMENTS, DISPOSITIONS, echanger, garderChoix, lireChoix, ranger } from './disposition.js';
import Vignette from './Vignette.vue';

const choix = reactive(lireChoix());
watch(choix, () => garderChoix({ ...choix }));

// Poste extérieur au site : connexion exigée
siSessionPerdue(() => { location.href = '/connexion?retour=supervision'; });
const cameras = computed(() => S.tous.cameras), video = computed(() => S.video), sites = ref([]);
const lu = ref(false), coupe = ref(null);
const peutRegler = ref(false);
const page = ref(0), agrandie = ref(null), placement = ref(false), pleinEcran = ref(false);
const PLEIN = Boolean(document.documentElement.requestFullscreen);

const site = computed(() => (sites.value.some((s) => s.id === choix.site) ? choix.site : ''));
const rangees = computed(() => ranger(cameras.value, choix.ordre));
const visibles = computed(() => rangees.value.filter((c) => !site.value || c.site === site.value));
const pages = computed(() => Math.max(1, Math.ceil(visibles.value.length / choix.cases)));
const numero = computed(() => Math.min(page.value, pages.value - 1));
const seule = computed(() => cameras.value.find((c) => c.id === agrandie.value) || null);
const cases = computed(() => {
  if (seule.value) return [{ cle: seule.value.id, c: seule.value }];
  const debut = numero.value * choix.cases;
  return Array.from({ length: choix.cases }, (_, i) => {
    const c = visibles.value[debut + i];
    return { cle: c ? c.id : `libre-${i}`, c };
  });
});
const disposition = computed(() => (seule.value ? 1 : choix.cases));

// Flux principal pour la grande case (une caméra, ou la première des six), secondaire ailleurs
const grande = (i) => disposition.value === 1 || (disposition.value === 6 && i === 0);
function flux(c, i) {
  if (choix.mode !== 'live' || !lireEnDirect(c)) return '';
  return grande(i) || !c.hasSubStream ? 'main' : 'sub';
}
const note = computed(() => {
  if (!lu.value || !cameras.value.length || choix.mode !== 'live' || video.value.running) return '';
  const raison = !video.value.installed ? "go2rtc n'est pas installé sur la passerelle" : video.value.error || 'service arrêté';
  return `Vidéo en continu indisponible (${raison}) : images fixes actualisées toutes les 2 secondes.`;
});

function allerPage(n) { page.value = (n + pages.value) % pages.value; attente = 0; }
function disposer(n) { choix.cases = n; agrandie.value = null; allerPage(0); }
function choisirSite(v) { choix.site = v; agrandie.value = null; allerPage(0); }
function placer(i, id) {
  const ancienne = visibles.value[numero.value * choix.cases + i];
  if (ancienne) choix.ordre = echanger(rangees.value.map((c) => c.id), ancienne.id, id);
}
function basculerPlacement() { placement.value = !placement.value; agrandie.value = null; }
async function basculerPlein() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { /* refusé par le navigateur */ }
}

// ---------- Lecture ----------
let chargement = false;
async function chargerLecteur() {
  if (S.lecteur || chargement) return;
  chargement = true;
  try {
    const [{ VideoRTC }, { defineYaxVideo }] = await Promise.all([import(/* @vite-ignore */ `${location.origin}/go2rtc/video-rtc.js?v=${Date.now()}`), import('../commun/live.js')]);
    defineYaxVideo(VideoRTC);
    S.lecteur = true;
  } catch (e) { console.warn('Lecteur vidéo indisponible', e); }
  finally { chargement = false; }
}
async function relever() {
  try {
    const [cams, vid] = await Promise.all([api('/cameras'), api('/video')]);
    S.tous = { ...S.tous, cameras: cams }; S.video = vid; lu.value = true; coupe.value = null;
    if (agrandie.value && !cams.some((c) => c.id === agrandie.value)) agrandie.value = null;
    if (vid.running) chargerLecteur();
  } catch { coupe.value ||= Date.now(); }
}
// Poste connecté (gestionnaire ou administrateur) : lien vers les réglages, dans l'espace client
async function lireCompte() {
  try { peutRegler.value = ['admin', 'manager'].includes((await api('/auth/me')).user?.role); }
  catch { /* gardé : dernière réponse */ }
}
async function lireSites() {
  try {
    const c = await api('/config');
    sites.value = c.sites?.length > 1 ? c.sites.map((s) => ({ id: s.id, name: s.name })) : [];
  } catch { /* gardé : dernier réglage connu */ }
}
let attente = 0;
function defiler() {
  if (!choix.defilement || pages.value < 2 || placement.value || agrandie.value || document.hidden) { attente = 0; return; }
  attente += 1;
  if (attente >= choix.defilement) allerPage(numero.value + 1);
}
function touche(e) {
  if (e.target.closest?.('select, input')) return;
  if (e.key === 'Escape') { if (agrandie.value) agrandie.value = null; else if (placement.value) placement.value = false; }
  else if (e.key === 'ArrowRight' && !agrandie.value) allerPage(numero.value + 1);
  else if (e.key === 'ArrowLeft' && !agrandie.value) allerPage(numero.value - 1);
}
const surPlein = () => (pleinEcran.value = Boolean(document.fullscreenElement));

const minuteurs = [];
onMounted(async () => {
  document.addEventListener('keydown', touche);
  document.addEventListener('fullscreenchange', surPlein);
  lireSites();
  lireCompte();
  await relever();
  minuteurs.push(setInterval(relever, 5000), setInterval(defiler, 1000), setInterval(lireSites, 300000), setInterval(lireCompte, 60000));
});
onUnmounted(() => {
  document.removeEventListener('keydown', touche);
  document.removeEventListener('fullscreenchange', surPlein);
  minuteurs.forEach(clearInterval);
});
</script>

<template>
  <main class="shell nexus mur">
    <header class="mur-h">
      <Bouton ico="left" href="/#cameras">Vidéosurveillance</Bouton>
      <h1>Mur de caméras</h1>
      <div class="legend" role="group" aria-label="Disposition"><button v-for="[n, nom] in DISPOSITIONS" :key="n" type="button" class="segment" :class="{ active: choix.cases === n }" :data-cases="n" :aria-label="nom" :title="nom" :aria-pressed="choix.cases === n" @click="disposer(n)">{{ n }}</button></div>
      <div v-if="pages > 1 && !seule" class="mur-pages"><Bouton class="btn-ico" ico="left" data-page="-1" aria-label="Page précédente" @click="allerPage(numero - 1)" /><span data-page-n>Page {{ numero + 1 }}/{{ pages }}</span><Bouton class="btn-ico" ico="right" data-page="1" aria-label="Page suivante" @click="allerPage(numero + 1)" /></div>
      <label v-if="pages > 1" class="mur-champ">Défilement<select class="champ" name="defilement" :value="choix.defilement" @change="choix.defilement = Number($event.target.value)"><option v-for="s in DEFILEMENTS" :key="s" :value="s">{{ s ? `toutes les ${s} s` : 'arrêté' }}</option></select></label>
      <label v-if="sites.length" class="mur-champ">Site<select class="champ" name="site" :value="site" @change="choisirSite($event.target.value)"><option value="">Tous les sites</option><option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option></select></label>
      <span class="pousse"></span>
      <Bouton v-if="seule && peutRegler" ico="sun" data-reglages :href="`/admin/#cameras/${encodeURIComponent(seule.id)}`" target="_blank" rel="noopener">Réglages de la caméra</Bouton>
      <div v-if="video.running" class="legend" role="group" aria-label="Vidéo ou images"><button v-for="[m, l] in [['live', 'Vidéo en direct'], ['snap', 'Images fixes']]" :key="m" type="button" class="segment" :class="{ active: choix.mode === m }" :data-mode="m" :aria-pressed="choix.mode === m" @click="choix.mode = m">{{ l }}</button></div>
      <Bouton v-if="visibles.length > 1" ico="move" data-placer :aria-pressed="placement" title="Placer les caméras" @click="basculerPlacement">Placement</Bouton>
      <Bouton v-if="PLEIN" ico="screen" data-plein :aria-pressed="pleinEcran" @click="basculerPlein">Plein écran</Bouton>
    </header>
    <div v-if="coupe" class="offline-banner" role="status"><Ico n="warning" :s="18" /><span>Passerelle injoignable depuis {{ hhmm(coupe) }} : nouvel essai toutes les 5 s.</span></div>
    <p v-if="note" class="mur-avis" role="status">{{ note }}</p>

    <p v-if="!lu" class="mur-vide">Chargement des caméras…</p>
    <p v-else-if="!visibles.length" class="mur-vide">{{ cameras.length ? 'Aucune caméra sur ce site.' : "Aucune caméra. Les caméras s'ajoutent dans l'espace client." }}</p>
    <div v-else class="mur-grille" :data-disposition="disposition">
      <div v-for="(k, i) in cases" :key="k.cle" class="camera mur-case" :data-cam="k.c?.id">
        <template v-if="k.c">
          <Vignette :c="k.c" :flux="flux(k.c, i)" :rythme="disposition === 1 ? 1000 : 2000" />
          <select v-if="placement" class="champ mur-choix" :aria-label="`Caméra de la case ${i + 1}`" :value="k.c.id" @change="placer(i, $event.target.value)"><option v-for="c in visibles" :key="c.id" :value="c.id">{{ c.name }}</option></select>
          <button v-else type="button" class="mur-zoom" :aria-label="seule ? 'Revenir au mur' : `Agrandir ${k.c.name}`" @click="agrandie = seule ? null : k.c.id"></button>
        </template>
        <span v-else class="cam-center">Case libre</span>
      </div>
    </div>
  </main>
</template>
