<!-- Mur de caméras : plusieurs caméras à l'écran, disposition gardée sur le poste. Mêmes données que la supervision,
     aucune commande, aucune adresse. -->
<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import Icone from '../commun/Icone.vue';
import { lireSupervision } from '../commun/api.js';
import { chargerImage, camPaused, SNAP } from '../commun/cameras.js';
import { hhmm } from '../commun/outils.js';
import { DEFILEMENTS, DISPOSITIONS, echanger, garderChoix, lireChoix, ranger } from './disposition.js';
import Vignette from './Vignette.vue';

const choix = reactive(lireChoix());
watch(choix, () => garderChoix({ ...choix }));

const cameras = ref([]), sites = ref([]), video = ref({ installed: false, running: false, error: null });
const lu = ref(false), lecteur = ref(false), coupe = ref(null);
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
  if (choix.mode !== 'live' || !video.value.running || !lecteur.value || !c.live || camPaused(c) || c.online === false) return null;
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
  if (lecteur.value || chargement) return;
  chargement = true;
  try {
    const [{ VideoRTC }, { defineYaxVideo }] = await Promise.all([import(/* @vite-ignore */ `/go2rtc/video-rtc.js?v=${Date.now()}`), import('../commun/live.js')]);
    defineYaxVideo(VideoRTC);
    lecteur.value = true;
  } catch (e) { console.warn('Lecteur vidéo indisponible', e); }
  finally { chargement = false; }
}
async function relever() {
  try {
    const [cams, vid] = await Promise.all([lireSupervision('cameras'), lireSupervision('video')]);
    cameras.value = cams; video.value = vid; lu.value = true; coupe.value = null;
    if (agrandie.value && !cams.some((c) => c.id === agrandie.value)) agrandie.value = null;
    if (vid.running) chargerLecteur();
  } catch { coupe.value ||= Date.now(); }
}
// Poste connecté (gestionnaire ou administrateur) : lien vers les réglages, dans le back-office
async function lireCompte() {
  try { peutRegler.value = ['admin', 'manager'].includes((await lireSupervision('auth/me')).user?.role); }
  catch { /* gardé : dernière réponse */ }
}
async function lireSites() {
  try {
    const c = await lireSupervision('config');
    sites.value = c.sites?.length > 1 ? c.sites.map((s) => ({ id: s.id, name: s.name })) : [];
  } catch { /* gardé : dernier réglage connu */ }
}
// Images fixes des seules cases affichées, sans vidéo : 1 s pour une caméra seule, 2 s sinon
function imagesDues() {
  if (document.hidden) return;
  cases.value.forEach(({ c }, i) => {
    if (!c || !c.hasSnapshot || c.online === false || camPaused(c) || flux(c, i)) return;
    if (SNAP.busy.has(c.id) || Date.now() - (SNAP.at.get(c.id) || 0) < (disposition.value === 1 ? 1000 : 2000)) return;
    chargerImage(c.id);
  });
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
  imagesDues();
  minuteurs.push(setInterval(relever, 5000), setInterval(imagesDues, 500), setInterval(defiler, 1000), setInterval(lireSites, 300000), setInterval(lireCompte, 60000));
});
onUnmounted(() => {
  document.removeEventListener('keydown', touche);
  document.removeEventListener('fullscreenchange', surPlein);
  minuteurs.forEach(clearInterval);
});
</script>

<template>
  <main class="mur">
    <header class="mur-h">
      <a class="btn-ghost sm" href="/#cameras"><Icone n="chev" class="mur-retour" />Vidéosurveillance</a>
      <h1>Mur de caméras</h1>
      <div class="seg" role="group" aria-label="Disposition">
        <button v-for="[n, nom] in DISPOSITIONS" :key="n" type="button" :data-cases="n" :aria-label="nom" :title="nom" :aria-pressed="choix.cases === n" @click="disposer(n)">{{ n }}</button>
      </div>
      <div v-if="pages > 1 && !seule" class="mur-pages">
        <button type="button" class="btn-ghost sm" data-page="-1" aria-label="Page précédente" @click="allerPage(numero - 1)"><Icone n="chev" class="mur-prec" /></button>
        <span class="num" data-page-n>Page {{ numero + 1 }}/{{ pages }}</span>
        <button type="button" class="btn-ghost sm" data-page="1" aria-label="Page suivante" @click="allerPage(numero + 1)"><Icone n="chev" class="mur-suiv" /></button>
      </div>
      <label v-if="pages > 1" class="mur-champ">Défilement
        <select name="defilement" :value="choix.defilement" @change="choix.defilement = Number($event.target.value)">
          <option v-for="s in DEFILEMENTS" :key="s" :value="s">{{ s ? `toutes les ${s} s` : 'arrêté' }}</option>
        </select>
      </label>
      <label v-if="sites.length" class="mur-champ">Site
        <select name="site" :value="site" @change="choisirSite($event.target.value)">
          <option value="">Tous les sites</option>
          <option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </label>
      <span class="grow"></span>
      <a v-if="seule && peutRegler" class="btn-ghost sm" data-reglages :href="`/admin/#cameras/${encodeURIComponent(seule.id)}`" target="_blank" rel="noopener"><Icone n="edit" />Réglages de la caméra</a>
      <div v-if="video.running" class="seg" role="group" aria-label="Vidéo ou images">
        <button type="button" data-mode="live" :aria-pressed="choix.mode === 'live'" @click="choix.mode = 'live'">Vidéo en direct</button>
        <button type="button" data-mode="snap" :aria-pressed="choix.mode === 'snap'" @click="choix.mode = 'snap'">Images fixes</button>
      </div>
      <button v-if="visibles.length > 1" type="button" class="btn-ghost sm" data-placer :aria-pressed="placement" aria-label="Placer les caméras" title="Placer les caméras" @click="basculerPlacement"><Icone n="edit" />Placement</button>
      <button v-if="PLEIN" type="button" class="btn-ghost sm" data-plein :aria-pressed="pleinEcran" @click="basculerPlein"><Icone n="screen" />Plein écran</button>
    </header>
    <p v-if="coupe" class="mur-avis bad" role="status"><Icone n="warn" />Passerelle injoignable depuis {{ hhmm(coupe) }} : nouvel essai toutes les 5 s.</p>
    <p v-if="note" class="mur-avis" role="status"><Icone n="info" />{{ note }}</p>

    <p v-if="!lu" class="mur-vide">Chargement des caméras…</p>
    <p v-else-if="!visibles.length" class="mur-vide">{{ cameras.length ? 'Aucune caméra sur ce site.' : 'Aucune caméra. Les caméras s’ajoutent dans le back-office.' }}</p>
    <div v-else class="mur-grille" :data-disposition="disposition">
      <div v-for="(k, i) in cases" :key="k.cle" class="mur-case" :data-cam="k.c?.id">
        <template v-if="k.c">
          <Vignette :c="k.c" :flux="flux(k.c, i)" />
          <select v-if="placement" class="mur-choix" :aria-label="`Caméra de la case ${i + 1}`" :value="k.c.id" @change="placer(i, $event.target.value)">
            <option v-for="c in visibles" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
          <button v-else type="button" class="mur-zoom" :aria-label="seule ? 'Revenir au mur' : `Agrandir ${k.c.name}`" @click="agrandie = seule ? null : k.c.id"></button>
        </template>
        <span v-else class="mur-libre">Case libre</span>
      </div>
    </div>
  </main>
</template>
