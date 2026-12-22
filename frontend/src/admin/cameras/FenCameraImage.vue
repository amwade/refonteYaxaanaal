<!-- Réglages d'image d'une caméra ONVIF, avec aperçu. Ils modifient la caméra elle-même. -->
<script setup>
import { computed, onUnmounted, reactive, ref } from 'vue';
import { SNAP, camPaused, chargerImage } from '../../commun/cameras.js';
import { toast } from '../../commun/session.js';
import { api, enc, post } from '../api.js';
import { S } from '../etat.js';
import { closeModal, fenetre, openModal, ouverture, useEnvoi, useFenetre } from '../ui.js';

const LIBELLES = { brightness: 'Luminosité', contrast: 'Contraste', saturation: 'Saturation', sharpness: 'Netteté' };
const MODES = { AUTO: 'Automatique', ON: 'Jour', OFF: 'Nuit' };

const id = ref(null), lu = ref(null), echec = ref(''), saisie = reactive({});
const envoi = useEnvoi('camimg');
const camera = computed(() => S.cameras.find((c) => c.id === id.value));
const change = computed(() => {
  if (!lu.value) return {};
  const v = Object.fromEntries(lu.value.niveaux.filter((n) => Number(saisie[n.key]) !== n.value).map((n) => [n.key, Number(saisie[n.key])]));
  if (lu.value.irCut && saisie.irCut !== lu.value.irCut.value) v.irCut = saisie.irCut;
  return v;
});

function reprendre(r) {
  lu.value = r;
  for (const n of r.niveaux) saisie[n.key] = n.value;
  if (r.irCut) saisie.irCut = r.irCut.value;
  SNAP.at.set(id.value, 0);
}
let minuteur = null;
function apercu() {
  if (fenetre.nom !== 'camimg') { clearInterval(minuteur); minuteur = null; return; }
  const c = camera.value;
  if (!c || !c.hasSnapshot || c.online === false || camPaused(c) || SNAP.busy.has(c.id) || document.hidden) return;
  if (Date.now() - (SNAP.at.get(c.id) || 0) >= 1000) chargerImage(c.id);
}
useFenetre('camimg', async (ctx) => {
  id.value = ctx.id; lu.value = null; echec.value = '';
  minuteur ||= setInterval(apercu, 500);
  try {
    const r = await api(`/cameras/${enc(ctx.id)}/image`);
    if (id.value === ctx.id) reprendre(r);
  } catch (e) { if (id.value === ctx.id) echec.value = e.message; }
});
onUnmounted(() => clearInterval(minuteur));

const appliquer = () => envoi.envoyer('Envoi à la caméra…', async () => {
  if (!Object.keys(change.value).length) return;
  reprendre(await post(`/cameras/${enc(ouverture.ctx.id)}/image`, change.value));
  toast('Réglages appliqués à la caméra');
});
const retablir = () => envoi.envoyer('Rétablissement…', async () => {
  reprendre(await post(`/cameras/${enc(ouverture.ctx.id)}/image/restore`));
  toast('Anciens réglages rétablis');
});
</script>

<template>
  <form class="modal" id="m-camimg" :hidden="fenetre.nom !== 'camimg'" @submit.prevent="appliquer">
    <h3>Réglages d'image</h3>
    <p class="muted small">{{ camera ? camera.name : '' }}</p>
    <template v-if="fenetre.nom === 'camimg' && camera?.hasSnapshot">
      <div class="cam cam-apercu">
        <img v-if="SNAP.url.get(camera.id)" :src="SNAP.url.get(camera.id)" :alt="`Image de la caméra ${camera.name}`">
        <span v-else class="cam-msg">{{ camera.online === false ? 'Caméra hors ligne : pas d’aperçu' : SNAP.err.get(camera.id) || 'Chargement de l’image…' }}</span>
      </div>
    </template>
    <p v-if="echec" class="form-err">{{ echec }}</p>
    <p v-else-if="!lu" class="muted small" data-img-attente>Lecture des réglages de la caméra…</p>
    <div v-else class="img-reg">
      <label v-for="n in lu.niveaux" :key="n.key">
        <span class="img-lib">{{ LIBELLES[n.key] }}<b class="num">{{ saisie[n.key] }}</b></span>
        <input v-model="saisie[n.key]" type="range" :data-img="n.key" :min="n.min" :max="n.max" :step="n.max - n.min > 10 ? 1 : 'any'">
      </label>
      <label v-if="lu.irCut">Jour ou nuit
        <select v-model="saisie.irCut" data-img="irCut"><option v-for="m in lu.irCut.modes" :key="m" :value="m">{{ MODES[m] }}</option></select>
      </label>
      <p class="muted small">Ces réglages modifient la caméra elle-même : l'enregistreur et les autres écrans voient la même image.</p>
      <button v-if="lu.avant" type="button" class="btn-ghost sm img-retablir" data-img-retablir :disabled="Boolean(envoi.attente)" @click="retablir">Rétablir les anciens réglages</button>
    </div>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a">
      <button type="button" class="btn-ghost" data-img-fiche @click="openModal('camedit', { id })">Nom et emplacement</button>
      <span class="grow"></span>
      <button type="button" class="btn-ghost" data-close @click="closeModal">Fermer</button>
      <button v-if="lu" class="btn-primary" :disabled="Boolean(envoi.attente) || !Object.keys(change).length">{{ envoi.attente || 'Appliquer' }}</button>
    </div>
  </form>
</template>
