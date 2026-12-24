<!-- Une case du mur : image entière (jamais rognée), état en haut, nom en bas. flux : '' (image fixe), 'sub' (petite case) ou 'main'
     (grande case) ; rythme : ms entre deux images fixes. -->
<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import Ico from '../ui/Ico.vue';
import { hhmm, hhmmss } from '../commun/outils.js';
import { enc } from '../etat/api.js';
import { IMAGES, enPause, useImage } from '../etat/images.js';

const p = defineProps({ c: { type: Object, required: true }, flux: { type: String, default: '' }, rythme: { type: Number, default: 2000 } });
const src = computed(() => `/api/cameras/${enc(p.c.id)}/live?stream=${p.flux}`);
const lecture = ref(''); // mode du lecteur pendant la lecture
watch(src, () => { lecture.value = ''; });
const url = computed(() => IMAGES.url.get(p.c.id)), horsLigne = computed(() => p.c.online === false);
const cadencer = useImage(p.c.id);
onMounted(() => watch(() => (p.flux ? 0 : p.rythme), cadencer, { immediate: true }));
const message = computed(() => {
  if (p.c.restricted) return { texte: 'Contenu non autorisé depuis Internet' };
  if (horsLigne.value) return { bad: true, texte: 'Caméra hors ligne' };
  if (enPause(p.c)) return { bad: true, texte: `Mot de passe refusé : aperçu suspendu jusqu'à ${hhmm(p.c.snapshotPausedUntil)}` };
  if (p.flux) return null;
  const e = IMAGES.erreur.get(p.c.id);
  if (e) return { bad: true, texte: `Image indisponible : ${e}` };
  return url.value ? null : { texte: p.c.hasSnapshot ? "Chargement de l'image…" : "Pas d'image fixe pour cette caméra" };
});
</script>

<template>
  <yax-video v-if="flux" :key="src" :src.attr="src" :aria-label="`Vidéo en direct de ${c.name}`" @yax-live="lecture = $event.detail.state === 'playing' ? $event.detail.mode : ''"></yax-video>
  <img v-else-if="url && !horsLigne && !c.restricted" :src="url" :alt="`Image de la caméra ${c.name}`">
  <div v-if="message" class="cam-center" :class="{ bad: message.bad }"><Ico :n="message.bad ? 'warning' : 'camera'" :s="28" />{{ message.texte }}</div>
  <span v-if="flux && lecture" class="camera-tag">En direct · {{ lecture }}</span>
  <span v-else-if="!flux && url && !message" class="camera-tag">Image de {{ hhmmss(IMAGES.a.get(c.id)) }}</span>
  <span class="camera-tag mur-n">{{ [c.name, c.room].filter(Boolean).join(' · ') }}</span>
</template>
