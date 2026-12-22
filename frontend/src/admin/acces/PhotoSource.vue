<!-- Appareil qui prend la photo du visage : le lecteur d'accès, l'ordinateur (webcam ou fichier) ou un téléphone (QR code) -->
<script setup>
import { nextTick, onUnmounted, ref, watch } from 'vue';
import { enc } from '../api.js';
import { fenetre } from '../ui.js';
import { accLoad, accPost } from './acces.js';

const props = defineProps({ u: Object, lecteurs: { type: Array, required: true }, libelle: { type: Function, required: true }, occupe: String });
const emit = defineEmits(['fichier', 'image', 'capturer', 'attendre']);

const source = ref('ordinateur'), lecteur = ref(''), erreur = ref('');
watch(() => props.lecteurs, (l) => { if (!l.some((t) => t.id === lecteur.value)) lecteur.value = l[0]?.id || ''; }, { immediate: true });

// ---------- Webcam ----------
const video = ref(null), boutons = ref(null), webcam = ref(false);
let flux = null;
function arreter() {
  flux?.getTracks().forEach((p) => p.stop());
  flux = null; webcam.value = false;
}
async function ouvrir() {
  erreur.value = '';
  if (!navigator.mediaDevices?.getUserMedia) { erreur.value = 'La webcam demande une adresse en https. Importez un fichier ou utilisez le téléphone.'; return; }
  try { flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } }); }
  catch (e) {
    erreur.value = e.name === 'NotAllowedError' ? "Le navigateur n'a pas le droit d'utiliser la webcam : autorisez-la puis réessayez." : 'Aucune webcam utilisable sur cet ordinateur.';
    return;
  }
  webcam.value = true;
  await nextTick();
  video.value.srcObject = flux;
  await video.value.play().catch(() => {});
  boutons.value?.scrollIntoView({ block: 'nearest' }); // « Prendre la photo » reste visible
}
function prendre() {
  const v = video.value, W = v.videoWidth, H = v.videoHeight;
  if (!W || !H) return;
  // Cadrage portrait 3/4 au centre, comme la vignette
  const w = Math.min(W, Math.round(H * 3 / 4)), h = Math.min(H, Math.round(w * 4 / 3));
  const c = document.createElement('canvas');
  c.width = Math.min(480, w); c.height = Math.round(c.width * h / w);
  c.getContext('2d').drawImage(v, (W - w) / 2, (H - h) / 2, w, h, 0, 0, c.width, c.height);
  arreter();
  emit('image', c.toDataURL('image/jpeg', 0.85));
}

// ---------- Téléphone ----------
const lien = ref(null), demande = ref(false);
let suivi = null;
function oublierLien() { clearInterval(suivi); lien.value = null; }
async function afficherCode() {
  erreur.value = ''; demande.value = true;
  try {
    lien.value = await accPost(`/users/${enc(props.u.id)}/face/link`, {});
    emit('attendre', 'En attente de la photo du téléphone…');
    clearInterval(suivi);
    suivi = setInterval(() => { if (Date.now() > lien.value.expiresAt) oublierLien(); else accLoad(); }, 3000);
  } catch (e) { erreur.value = e.message; }
  finally { demande.value = false; }
}
watch(() => props.u?.face?.at, (at, avant) => { if (at && at !== avant) oublierLien(); });

watch(source, () => { arreter(); erreur.value = ''; });
watch(() => fenetre.nom, (nom) => { if (nom !== 'acc-user') { arreter(); oublierLien(); } });
onUnmounted(() => { arreter(); clearInterval(suivi); });
</script>

<template>
  <div class="acc-cap" id="acc-u-src">
    <fieldset class="acc-src">
      <legend>Prendre la photo avec</legend>
      <label class="check"><input type="radio" name="acc-src" value="ordinateur" v-model="source">Ordinateur</label>
      <label class="check"><input type="radio" name="acc-src" value="telephone" v-model="source">Téléphone</label>
      <label class="check"><input type="radio" name="acc-src" value="lecteur" v-model="source">Lecteur d'accès</label>
    </fieldset>

    <template v-if="source === 'ordinateur'">
      <video ref="video" class="acc-webcam" :hidden="!webcam" autoplay muted playsinline aria-label="Image de la webcam"></video>
      <template v-if="webcam">
        <div ref="boutons" class="acc-webcam-a">
          <button type="button" class="btn-primary sm" data-acc="webcam-shot" @click="prendre">Prendre la photo</button>
          <button type="button" class="btn-ghost sm" data-acc="webcam-stop" @click="arreter">Fermer la webcam</button>
        </div>
      </template>
      <template v-else>
        <button type="button" class="btn-ghost sm" data-acc="webcam-open" @click="ouvrir">Ouvrir la webcam</button>
        <button type="button" class="btn-ghost sm" data-acc="photo-pick" :disabled="occupe === 'photo'" @click="emit('fichier')">Importer un fichier</button>
      </template>
    </template>

    <template v-else-if="source === 'telephone'">
      <p class="hint" v-if="!u">Ajoutez d'abord la personne : le QR code s'affiche ensuite ici.</p>
      <template v-else-if="lien">
        <div class="tfa-qr" v-html="lien.qr"></div>
        <p class="hint">Scannez ce code avec l'appareil photo du téléphone, puis prenez la photo. Il sert une fois, pendant 10 minutes.</p>
        <p class="hint warn" v-if="lien.local">Vous avez ouvert Yaxaanaal par « localhost » : un téléphone ne peut pas suivre ce code. Ouvrez-le par son adresse réseau.</p>
      </template>
      <button v-else type="button" class="btn-ghost sm" data-acc="qr" :disabled="demande" @click="afficherCode">Afficher le QR code</button>
    </template>

    <template v-else>
      <p class="hint" v-if="!u">Ajoutez d'abord la personne : la capture se fait ensuite ici.</p>
      <p class="hint" v-else-if="!lecteurs.length">Aucun lecteur d'accès ne permet la capture depuis la plateforme.</p>
      <template v-else>
        <label>Lecteur<select id="acc-u-capt" v-model="lecteur" data-nofocus><option v-for="t in lecteurs" :key="t.id" :value="t.id">{{ libelle(t) }}</option></select></label>
        <button type="button" class="btn-ghost sm" data-acc="capture-face" :disabled="occupe === 'face'" @click="emit('capturer', lecteur)">{{ occupe === 'face' ? 'Capture en cours…' : 'Capturer le visage' }}</button>
      </template>
    </template>
    <p class="form-err" role="alert" :hidden="!erreur">{{ erreur }}</p>
  </div>
</template>
