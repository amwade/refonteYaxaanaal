<!-- Image d'une caméra dans le cadre de la maquette (camera, camera-tag, cam-center) : vidéo en direct si possible, sinon image fixe,
     sinon le message qui dit pourquoi. rythme : ms entre deux images fixes. -->
<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import Ico from '../ui/Ico.vue';
import { hhmmss } from '../commun/outils.js';
import { enc } from '../etat/api.js';
import { IMAGES, enPause, lireEnDirect, useImage } from '../etat/images.js';
import { quand } from '../etat/equipements.js';

const p = defineProps({ c: { type: Object, required: true }, no: { type: Number, default: 0 }, direct: { type: String, default: 'sub' }, rythme: { type: Number, default: 2000 }, commandes: Boolean });
const live = computed(() => (p.direct && lireEnDirect(p.c) ? p.direct : ''));
const src = computed(() => `/api/cameras/${enc(p.c.id)}/live?stream=${live.value === 'sub' && !p.c.hasSubStream ? 'main' : live.value}`);
const mode = ref(''); // WebRTC ou MSE pendant la lecture
watch(src, () => { mode.value = ''; });
const url = computed(() => IMAGES.url.get(p.c.id)), erreur = computed(() => IMAGES.erreur.get(p.c.id));
const cadencer = useImage(p.c.id);
onMounted(() => watch([live, () => p.rythme], () => cadencer(live.value ? 0 : p.rythme), { immediate: true }));

const message = computed(() => {
  if (p.c.restricted) return 'Contenu non autorisé depuis Internet';
  if (p.c.online === false) return `Hors ligne${p.c.lastSeen ? ` depuis ${quand(p.c.lastSeen)}` : ''}`;
  if (live.value) return '';
  if (enPause(p.c)) return erreur.value || 'Mot de passe refusé : aperçu suspendu';
  if (!p.c.hasSnapshot) return "Pas d'image fixe pour cette caméra";
  if (erreur.value && !url.value) return `Image indisponible : ${erreur.value}`;
  return url.value ? '' : "Chargement de l'image…";
});
const etiquette = computed(() => {
  const etat = p.c.online === false ? 'Hors ligne' : mode.value ? `En direct · ${mode.value}` : !live.value && url.value && !message.value ? `Image de ${hhmmss(IMAGES.a.get(p.c.id))}` : live.value ? 'Connexion au flux' : '';
  return [p.no && `CAM ${String(p.no).padStart(2, '0')}`, etat].filter(Boolean).join(' · ');
});
</script>

<template>
  <div class="camera" @yax-live="mode = $event.detail.state === 'playing' ? $event.detail.mode : ''">
    <yax-video v-if="live" :key="src" :src.attr="src" :controls.attr="commandes ? '' : undefined" :aria-label="`Vidéo en direct de ${c.name}`"></yax-video>
    <img v-else-if="url && !message" :src="url" :alt="`Image de la caméra ${c.name}`">
    <span v-if="etiquette" class="camera-tag">{{ etiquette }}</span>
    <div v-if="message" class="cam-center"><Ico n="camera" :s="35" />{{ message }}</div>
  </div>
</template>
