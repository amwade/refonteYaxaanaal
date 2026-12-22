<!-- Contrôle d'une caméra : image en direct, orientation et zoom tant que le bouton est tenu, positions enregistrées, photo -->
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import { SNAP, camPaused, chargerImage } from '../../commun/cameras.js';
import { toast } from '../../commun/session.js';
import { api, del, enc, post, saveFile } from '../api.js';
import { S, can, refresh } from '../etat.js';
import { closeModal, fenetre, openModal, useFenetre } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';

const id = ref(null), direct = ref(false), lecteur = ref(false), positions = ref(null), erreur = ref(''), nom = ref(''), vitesse = ref(0.5), tenu = ref('');
const camera = computed(() => S.cameras.find((c) => c.id === id.value));
const ouverte = computed(() => fenetre.nom === 'camctl');
const moteur = computed(() => camera.value?.controls?.driver);
const flux = computed(() => `/api/cameras/${enc(id.value)}/live?stream=${camera.value?.hasSubStream ? 'sub' : 'main'}`);
const attente = ref(false);

async function chargerLecteur() {
  if (lecteur.value) return;
  try {
    const [{ VideoRTC }, { defineYaxVideo }] = await Promise.all([import(/* @vite-ignore */ `/go2rtc/video-rtc.js?v=${Date.now()}`), import('../../commun/live.js')]);
    defineYaxVideo(VideoRTC);
    lecteur.value = true;
  } catch { direct.value = false; }
}
async function chargerPositions() {
  if (!moteur.value) return;
  const pour = id.value;
  try { const r = await api(`/cameras/${enc(pour)}/presets`); if (id.value === pour) positions.value = r; }
  catch (e) { if (id.value === pour) { positions.value = []; erreur.value = e.message; } }
}

// ---------- Mouvement : un ordre toutes les 400 ms tant que le bouton est tenu, puis l'arrêt ----------
let ordre = null, envoi = false;
const MOUVEMENTS = { haut: [0, 1, 0], bas: [0, -1, 0], gauche: [-1, 0, 0], droite: [1, 0, 0], avant: [0, 0, 1], arriere: [0, 0, -1] };
async function envoyer(corps) {
  try { await post(`/cameras/${enc(id.value)}/ptz`, corps); }
  catch (e) { erreur.value = e.message; lacher(); }
}
function tenir(sens) {
  if (tenu.value === sens) return;
  lacher();
  tenu.value = sens; erreur.value = '';
  const [pan, tilt, zoom] = MOUVEMENTS[sens].map((x) => x * Number(vitesse.value));
  const corps = { pan, tilt, zoom };
  const dire = async () => { if (envoi) return; envoi = true; await envoyer(corps); envoi = false; };
  dire();
  ordre = setInterval(dire, 400);
}
function lacher() {
  if (!tenu.value) return;
  clearInterval(ordre); ordre = null; tenu.value = '';
  envoyer({ pan: 0, tilt: 0, zoom: 0 });
}
const TOUCHES = { ArrowUp: 'haut', ArrowDown: 'bas', ArrowLeft: 'gauche', ArrowRight: 'droite', '+': 'avant', '-': 'arriere' };
function touche(e) {
  if (!ouverte.value || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  const bouton = (e.key === 'Enter' || e.key === ' ') && e.target.dataset?.ptz;
  const sens = bouton || TOUCHES[e.key];
  if (!sens || !moteur.value) return;
  const c = camera.value.controls;
  if (sens === 'avant' || sens === 'arriere' ? !c.zoom : !c.pan) return;
  e.preventDefault();
  if (e.type === 'keydown') tenir(sens); else lacher();
}

let minuteur = null;
function apercu() {
  const c = camera.value;
  if (!ouverte.value || direct.value || !c?.hasSnapshot || c.online === false || camPaused(c) || SNAP.busy.has(c.id) || document.hidden) return;
  if (Date.now() - (SNAP.at.get(c.id) || 0) >= 900) chargerImage(c.id);
}
onMounted(() => {
  document.addEventListener('keydown', touche); document.addEventListener('keyup', touche);
  window.addEventListener('pointerup', lacher); window.addEventListener('pointercancel', lacher); window.addEventListener('blur', lacher);
});
onUnmounted(() => {
  document.removeEventListener('keydown', touche); document.removeEventListener('keyup', touche);
  window.removeEventListener('pointerup', lacher); window.removeEventListener('pointercancel', lacher); window.removeEventListener('blur', lacher);
  clearInterval(minuteur);
});
watch(ouverte, (o) => { if (!o) { lacher(); clearInterval(minuteur); minuteur = null; direct.value = false; } });
useFenetre('camctl', async (ctx) => {
  id.value = ctx.id; positions.value = null; erreur.value = ''; nom.value = '';
  direct.value = Boolean(camera.value?.live && !camPaused(camera.value));
  if (direct.value) chargerLecteur();
  SNAP.at.set(ctx.id, 0);
  minuteur ||= setInterval(apercu, 300);
  chargerPositions();
  // Le clavier commande la caméra dès l'ouverture (et non la liste de vitesse)
  setTimeout(() => (document.querySelector('#m-camctl [data-ptz]') || document.querySelector('#m-camctl [data-close]'))?.focus(), 90);
});
function mode(v) { direct.value = v; if (v) chargerLecteur(); else SNAP.at.set(id.value, 0); }

async function aller(p) {
  erreur.value = '';
  try { await post(`/cameras/${enc(id.value)}/presets/${enc(p.id)}/goto`); toast(`Position « ${p.name} » demandée`); } catch (e) { erreur.value = e.message; }
}
async function enregistrer() {
  if (!nom.value.trim() || attente.value) return;
  attente.value = true; erreur.value = '';
  try { positions.value = await post(`/cameras/${enc(id.value)}/presets`, { name: nom.value }); nom.value = ''; toast('Position enregistrée dans la caméra'); }
  catch (e) { erreur.value = e.message; }
  attente.value = false;
}
async function effacer(p) {
  erreur.value = '';
  try { positions.value = await del(`/cameras/${enc(id.value)}/presets/${enc(p.id)}`); } catch (e) { erreur.value = e.message; }
}
async function photo() {
  erreur.value = '';
  try {
    const r = await fetch(`/api/cameras/${enc(id.value)}/snapshot`, { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    toast(`Photo téléchargée : ${await saveFile(r, `${id.value}-${stamp}.${r.headers.get('Content-Type') === 'image/png' ? 'png' : 'jpg'}`)}`);
  } catch (e) { erreur.value = e.message; }
}
async function detecter() {
  attente.value = true; erreur.value = '';
  try {
    await post(`/cameras/${enc(id.value)}/controls`);
    await refresh(true);
    positions.value = null;
    chargerPositions();
  } catch (e) { erreur.value = e.message; }
  attente.value = false;
}
</script>

<template>
  <div class="modal wide camctl" id="m-camctl" :hidden="!ouverte">
    <div class="card-h">
      <div><h3>{{ camera ? camera.name : 'Caméra' }}</h3><p class="muted small">{{ camera?.room }}</p></div>
      <div v-if="camera?.live && camera?.hasSnapshot" class="seg" role="group" aria-label="Affichage">
        <button type="button" :aria-pressed="direct" @click="mode(true)">Vidéo</button>
        <button type="button" :aria-pressed="!direct" @click="mode(false)">Images fixes</button>
      </div>
    </div>
    <template v-if="ouverte && camera">
      <div class="cam camctl-vue" :class="{ 'is-live': direct }">
        <yax-video v-if="direct && lecteur" :key="flux" :src.attr="flux" :aria-label="`Vidéo en direct de ${camera.name}`"></yax-video>
        <template v-else>
          <img v-if="SNAP.url.get(camera.id)" :src="SNAP.url.get(camera.id)" :alt="`Image de la caméra ${camera.name}`">
          <span v-else class="cam-msg">{{ camera.online === false ? 'Caméra hors ligne' : SNAP.err.get(camera.id) || (camera.hasSnapshot ? 'Chargement de l’image…' : 'Pas d’image fixe pour cette caméra') }}</span>
        </template>
      </div>

      <div class="camctl-bas">
        <div v-if="moteur" class="ptz">
          <div v-if="camera.controls.pan" class="ptz-croix" role="group" aria-label="Orienter la caméra">
            <button v-for="[s, l] in [['haut', 'Vers le haut'], ['gauche', 'Vers la gauche'], ['droite', 'Vers la droite'], ['bas', 'Vers le bas']]" :key="s" type="button" class="btn-ghost" :class="[`ptz-${s}`, { tenu: tenu === s }]" :data-ptz="s" :aria-label="l" :title="l" @pointerdown.prevent="tenir(s)" @contextmenu.prevent><Icone n="chev" /></button>
          </div>
          <div class="ptz-col">
            <div v-if="camera.controls.zoom" class="ptz-zoom" role="group" aria-label="Zoom">
              <button type="button" class="btn-ghost" :class="{ tenu: tenu === 'avant' }" data-ptz="avant" @pointerdown.prevent="tenir('avant')" @contextmenu.prevent>Zoom +</button>
              <button type="button" class="btn-ghost" :class="{ tenu: tenu === 'arriere' }" data-ptz="arriere" @pointerdown.prevent="tenir('arriere')" @contextmenu.prevent>Zoom −</button>
            </div>
            <label>Vitesse
              <select v-model="vitesse"><option :value="0.25">Lente</option><option :value="0.5">Normale</option><option :value="1">Rapide</option></select>
            </label>
            <p class="muted small">Maintenez un bouton, ou les flèches et + / − du clavier.</p>
          </div>
        </div>
        <p v-else class="muted small ptz-non">{{ camera.controls ? 'Caméra fixe : ni orientation ni zoom commandable.' : 'Capacités de la caméra pas encore lues.' }}</p>

        <div v-if="moteur" class="ptz-pos">
          <h4>Positions enregistrées</h4>
          <p v-if="positions === null" class="muted small">Lecture…</p>
          <p v-else-if="!positions.length" class="muted small">Aucune position. Orientez la caméra, puis enregistrez-la sous un nom.</p>
          <ul v-else>
            <li v-for="p in positions" :key="p.id">
              <span class="grow">{{ p.name }}</span>
              <button type="button" class="btn-ghost sm" @click="aller(p)">Aller</button>
              <BoutonConfirme v-if="can('manage')" class="btn-ghost sm btn-danger" confirm="Confirmer" @ok="effacer(p)">Effacer</BoutonConfirme>
            </li>
          </ul>
          <form v-if="can('manage')" class="ptz-ajout" @submit.prevent="enregistrer">
            <label class="grow">Nom de la position<input v-model="nom" maxlength="40" data-nofocus placeholder="Portail"></label>
            <button class="btn-ghost sm" :disabled="attente || !nom.trim()">Enregistrer la position</button>
          </form>
        </div>
      </div>
    </template>
    <p class="form-err" :hidden="!erreur" role="alert">{{ erreur }}</p>
    <div class="modal-a">
      <button v-if="camera?.hasSnapshot" type="button" class="btn-ghost" @click="photo"><Icone n="down" />Photo</button>
      <button v-if="camera?.controls?.image && can('manage')" type="button" class="btn-ghost" @click="openModal('camimg', { id })">Réglages d'image</button>
      <button v-if="can('admin')" type="button" class="btn-ghost" :disabled="attente" @click="detecter">Relire les capacités</button>
      <span class="grow"></span>
      <button type="button" class="btn-ghost" data-close @click="closeModal">Fermer</button>
    </div>
  </div>
</template>
