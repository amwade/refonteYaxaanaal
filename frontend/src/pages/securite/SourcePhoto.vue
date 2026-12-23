<!-- Appareil qui prend la photo du visage : l'ordinateur (webcam ou fichier), un téléphone (QR code) ou un lecteur d'accès.
     Émet image (photo réduite, en JPEG), capturer (lecteur choisi) et attendre (photo attendue du téléphone). -->
<script setup>
import { nextTick, onScopeDispose, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import CodeQr from '../../ui/CodeQr.vue';
import Segments from '../../ui/Segments.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { nomTerminal } from './acces.js';
import { photoDepuisFichier } from './photo.js';

const p = defineProps({ u: { type: Object, default: null }, lecteurs: { type: Array, required: true }, occupe: { type: String, default: '' } });
const emit = defineEmits(['image', 'capturer', 'attendre']);
const source = ref('ordinateur'), lecteur = ref(''), erreur = ref(''), fichier = ref(null);
watch(() => p.lecteurs, (l) => { if (!l.some((t) => t.id === lecteur.value)) lecteur.value = l[0]?.id || ''; }, { immediate: true });
async function choisir(e) {
  const f = e.target.files[0]; e.target.value = ''; erreur.value = '';
  try { emit('image', await photoDepuisFichier(f)); } catch (x) { erreur.value = x.message; }
}

// Webcam : arrêtée dès que la photo est prise, que la source change ou que la fenêtre se ferme
const video = ref(null), webcam = ref(false);
let flux = null, fini = false;
function arreter() { flux?.getTracks().forEach((x) => x.stop()); flux = null; webcam.value = false; }
async function demarrer() {
  erreur.value = '';
  if (!navigator.mediaDevices?.getUserMedia) { erreur.value = 'La webcam demande une adresse en https. Importez un fichier ou utilisez le téléphone.'; return; }
  let f;
  try { f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } }); }
  catch (e) { erreur.value = e.name === 'NotAllowedError' ? "Le navigateur n'a pas le droit d'utiliser la webcam : autorisez-la puis réessayez." : 'Aucune webcam utilisable sur cet ordinateur.'; return; }
  if (fini || source.value !== 'ordinateur') { f.getTracks().forEach((x) => x.stop()); return; }
  flux = f; webcam.value = true;
  await nextTick();
  video.value.srcObject = flux;
  await video.value.play().catch(() => {});
}
function prendre() {
  const v = video.value, W = v.videoWidth, H = v.videoHeight;
  if (!W || !H) return;
  // Cadrage portrait 3/4 au centre, comme la vignette
  const w = Math.min(W, Math.round(H * 3 / 4)), h = Math.min(H, Math.round(w * 4 / 3)), c = document.createElement('canvas');
  c.width = Math.min(480, w); c.height = Math.round(c.width * h / w);
  c.getContext('2d').drawImage(v, (W - w) / 2, (H - h) / 2, w, h, 0, 0, c.width, c.height);
  arreter();
  emit('image', c.toDataURL('image/jpeg', 0.85));
}

// Téléphone : le lien vaut dix minutes et une seule photo
const lien = ref(null), demande = ref(false);
let suivi = null;
function oublier() { clearInterval(suivi); lien.value = null; }
async function afficher() {
  erreur.value = ''; demande.value = true;
  try {
    const l = await post(`/access/users/${enc(p.u.id)}/face/link`);
    if (fini) return;
    lien.value = l;
    emit('attendre', 'En attente de la photo du téléphone…');
    clearInterval(suivi);
    suivi = setInterval(() => { if (Date.now() > lien.value.expiresAt) oublier(); else relire('/access/users'); }, 3000);
  } catch (e) { erreur.value = e.message; } finally { demande.value = false; }
}
watch(() => p.u?.face?.at, (a, avant) => { if (a && a !== avant) oublier(); });
watch(source, () => { arreter(); erreur.value = ''; });
onScopeDispose(() => { fini = true; arreter(); oublier(); });
</script>

<template>
  <div class="sec-source"><b class="sec-libelle">Prendre la photo avec</b>
    <Segments v-model="source" libelle="Appareil qui prend la photo" :options="[['ordinateur', 'Ordinateur'], ['telephone', 'Téléphone'], ['lecteur', 'Lecteur d’accès']]" />
    <template v-if="source === 'ordinateur'">
      <video v-show="webcam" ref="video" class="sec-webcam" autoplay muted playsinline aria-label="Image de la webcam"></video>
      <div class="rang"><template v-if="webcam"><Bouton ico="camera" primaire @click="prendre">Prendre la photo</Bouton><Bouton @click="arreter">Fermer la webcam</Bouton></template>
        <template v-else><Bouton ico="camera" @click="demarrer">Ouvrir la webcam</Bouton><Bouton ico="upload" :occupe="occupe === 'photo'" @click="fichier.click()">Importer un fichier</Bouton></template></div>
      <input ref="fichier" type="file" accept="image/*" hidden @change="choisir">
    </template>
    <template v-else-if="source === 'telephone'">
      <p v-if="!u" class="aide">Ajoutez d'abord la personne : le QR code s'affiche ensuite ici.</p>
      <template v-else-if="lien"><div class="sec-qr"><CodeQr :svg="lien.qr" libelle="QR code à scanner avec le téléphone" /></div>
        <p class="aide">Scannez ce code avec l'appareil photo du téléphone, puis prenez la photo. Il sert une fois, pendant 10 minutes.</p>
        <p v-if="lien.local" class="warn">Vous avez ouvert Yaxaanaal par « localhost » : un téléphone ne peut pas suivre ce code. Ouvrez-le par son adresse réseau.</p></template>
      <div v-else><Bouton ico="phone" :occupe="demande" @click="afficher">Afficher le QR code</Bouton></div>
    </template>
    <template v-else>
      <p v-if="!u" class="aide">Ajoutez d'abord la personne : la capture se fait ensuite ici.</p>
      <p v-else-if="!lecteurs.length" class="aide">Aucun lecteur d'accès ne permet la capture depuis la plateforme.</p>
      <template v-else><Champ v-slot="{ id }" libelle="Lecteur"><select :id="id" v-model="lecteur"><option v-for="t in lecteurs" :key="t.id" :value="t.id">{{ nomTerminal(t) }}</option></select></Champ>
        <div><Bouton ico="camera" :occupe="occupe === 'visage'" @click="emit('capturer', lecteur)">{{ occupe === 'visage' ? 'Capture en cours…' : 'Capturer le visage' }}</Bouton></div></template>
    </template>
    <p v-if="erreur" class="form-erreur" role="alert">{{ erreur }}</p>
  </div>
</template>
