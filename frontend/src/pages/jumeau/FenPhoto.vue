<!-- Photo en grand : précédente et suivante, au bouton ou aux flèches du clavier -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Fenetre from '../../ui/Fenetre.vue';
import { enc } from '../../etat/api.js';
import { fermer } from '../../ui/fenetres.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const photos = p.ctx.fiche.photos, i = ref(p.ctx.i || 0), etat = ref('charge');
const x = computed(() => photos[i.value]);
const aller = (n) => { i.value = (i.value + n + photos.length) % photos.length; };
watch(i, () => { etat.value = 'charge'; });
const touche = (e) => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n && photos.length > 1) { e.preventDefault(); aller(n); } };
onMounted(() => document.addEventListener('keydown', touche));
onBeforeUnmount(() => document.removeEventListener('keydown', touche));
</script>

<template>
  <Fenetre :titre="x.title || `Photo ${i + 1}`" :texte="`${ctx.fiche.name} · photo ${i + 1} sur ${photos.length}`" large>
    <div class="jumeau-grande" :style="{ aspectRatio: `${x.width} / ${x.height}` }"><img v-show="etat === 'lue'" :key="x.id" :src="`/api/twins/${enc(ctx.fiche.id)}/photos/${enc(x.id)}`" :alt="x.title || `Photo ${i + 1} de ${ctx.fiche.name}`" @load="etat = 'lue'" @error="etat = 'erreur'"><span v-if="etat !== 'lue'" role="status">{{ etat === 'erreur' ? 'Photo indisponible' : 'Chargement de la photo…' }}</span></div>
    <template #actions><template v-if="photos.length > 1"><Bouton ico="left" @click="aller(-1)">Précédente</Bouton><Bouton ico="right" @click="aller(1)">Suivante</Bouton></template><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
