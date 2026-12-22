<!-- Une case du mur. flux : null (image fixe), 'sub' (petite case) ou 'main' (grande case). -->
<script setup>
import { computed, ref, watch } from 'vue';
import Icone from '../commun/Icone.vue';
import { SNAP, camPaused } from '../commun/cameras.js';
import { hhmm, hhmmss } from '../commun/outils.js';

const p = defineProps({ c: Object, flux: { type: String, default: null } });
const src = computed(() => `/api/cameras/${encodeURIComponent(p.c.id)}/live?stream=${p.flux}`);
const lecture = ref(null); // mode du lecteur pendant la lecture
watch(src, () => (lecture.value = null));
const horsLigne = computed(() => p.c.online === false);
const url = computed(() => SNAP.url.get(p.c.id));
const ts = computed(() => SNAP.ts.get(p.c.id));
const message = computed(() => {
  if (horsLigne.value) return { bad: true, text: 'Caméra hors ligne' };
  if (camPaused(p.c)) return { bad: true, text: `Mot de passe refusé : aperçu suspendu jusqu'à ${hhmm(p.c.snapshotPausedUntil)}` };
  if (p.flux) return null;
  const err = SNAP.err.get(p.c.id);
  if (err) return { bad: true, text: `Image indisponible : ${err}` };
  if (url.value) return null;
  return { bad: false, text: p.c.hasSnapshot ? 'Chargement de l’image…' : 'Pas d’image fixe pour cette caméra' };
});
</script>

<template>
  <div class="mur-vue" @yax-live="lecture = $event.detail.state === 'playing' ? $event.detail.mode : null">
    <yax-video v-if="flux" :key="src" :src.attr="src" :aria-label="`Vidéo en direct de ${c.name}`"></yax-video>
    <img v-else-if="url && !horsLigne" :src="url" :alt="`Image de la caméra ${c.name}`">
    <p v-if="message" class="mur-msg" :class="{ bad: message.bad }"><Icone v-if="message.bad" n="warn" />{{ message.text }}</p>
    <span v-if="flux && lecture" class="mur-t"><span class="dot-live"></span>En direct · {{ lecture }}</span>
    <span v-else-if="!flux && url && !horsLigne && ts" class="mur-t num">Image de {{ hhmmss(ts) }}</span>
    <span class="mur-n">{{ [c.name, c.room].filter(Boolean).join(' · ') }}</span>
  </div>
</template>
