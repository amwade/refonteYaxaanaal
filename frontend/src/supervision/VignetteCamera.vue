<!-- live : null (image fixe), 'sub' (vignette) ou 'main' (vue agrandie). Les images passent par la passerelle. -->
<script setup>
import { computed, ref, watch } from 'vue';
import { hhmmss } from '../commun/outils.js';
import { SNAP, camPaused, openView, when } from './etat.js';

const p = defineProps({ c: Object, zoomable: { type: Boolean, default: true }, live: { type: String, default: null }, mini: Boolean });
const horsLigne = computed(() => p.mini && p.c.online === false);
const bouton = computed(() => p.zoomable && !p.c.restricted && !horsLigne.value && Boolean(p.c.hasSnapshot || p.live));
const url = computed(() => SNAP.url.get(p.c.id));
const err = computed(() => SNAP.err.get(p.c.id));
const ts = computed(() => SNAP.ts.get(p.c.id));
const src = computed(() => `/api/cameras/${encodeURIComponent(p.c.id)}/live?stream=${p.live}`);
const lecture = ref(null); // mode du lecteur pendant la lecture
watch(src, () => (lecture.value = null));
const surEtat = (e) => (lecture.value = e.detail.state === 'playing' ? e.detail.mode : null);
// En petit : un message court à la place de l'image
const message = computed(() => {
  if (p.c.restricted) return p.mini ? 'Contenu non autorisé' : 'Contenu non autorisé depuis Internet';
  if (horsLigne.value) return `Hors ligne${p.c.lastSeen ? ` depuis ${when(p.c.lastSeen)}` : ''}`;
  if (err.value) return p.mini ? (camPaused(p.c) ? 'Mot de passe refusé' : 'Image indisponible') : `Image indisponible : ${err.value}`;
  if (!p.c.hasSnapshot) return 'Pas d’image fixe pour cette caméra';
  return url.value ? '' : p.mini ? 'Chargement…' : 'Chargement de l’image…';
});
const agrandir = () => { if (bouton.value) openView(p.c.id); };
</script>

<template>
  <component :is="bouton ? 'button' : 'div'" class="cam" :class="{ 'is-live': live }" :type="bouton ? 'button' : undefined" :data-view="bouton ? c.id : undefined"
    :aria-label="bouton ? `Agrandir ${live ? 'la vidéo' : 'l\'image'} de ${c.name}` : undefined" @click="agrandir" @yax-live="surEtat">
    <template v-if="live">
      <yax-video :key="src" :src.attr="src" :controls.attr="zoomable ? undefined : ''" :aria-label="`Vidéo en direct de ${c.name}`"></yax-video>
      <span class="cam-t num" data-live-t :hidden="!lecture"><template v-if="lecture"><span class="dot-live"></span>En direct · {{ lecture }}</template></span>
    </template>
    <template v-else>
      <img :data-snap-img="c.id" :src="url" :alt="`Image de la caméra ${c.name}`" :hidden="!url || horsLigne">
      <span class="cam-msg" :class="{ bad: err || horsLigne }" :data-snap-msg="c.id" :hidden="!message">{{ message }}</span>
      <span class="cam-t num" :data-snap-t="c.id" :hidden="!ts || horsLigne">{{ ts ? `Image de ${hhmmss(ts)}` : '' }}</span>
    </template><span class="cam-n">{{ c.name }}</span>
  </component>
</template>
