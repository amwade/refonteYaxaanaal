<!-- Photo de la pièce à côté de la vue 3D, pour comparer : la choisir recadre la vue qui lui correspond -->
<script setup>
import { computed, ref, watch } from 'vue';
import Ico from '../../ui/Ico.vue';
import { enc } from '../../etat/api.js';

const p = defineProps({ fiche: { type: Object, required: true }, photo: { type: String, required: true } });
const emit = defineEmits(['choisir']);
const i = computed(() => Math.max(0, p.fiche.photos.findIndex((x) => x.id === p.photo))), x = computed(() => p.fiche.photos[i.value]), absente = ref(false);
watch(x, () => { absente.value = false; });
const aller = (n) => emit('choisir', p.fiche.photos[(i.value + n + p.fiche.photos.length) % p.fiche.photos.length].id);
</script>

<template>
  <figure v-if="x" class="jumeau-photo-cote"><span v-if="absente" class="jumeau-absente"><Ico n="image" />Photo indisponible</span><img v-else :key="x.id" :src="`/api/twins/${enc(fiche.id)}/photos/${enc(x.id)}`" :alt="x.title || `Photo ${i + 1}`" @error="absente = true">
    <figcaption><button type="button" class="icon-btn" aria-label="Photo précédente" :disabled="fiche.photos.length < 2" @click="aller(-1)"><Ico n="left" :s="16" /></button><span>{{ x.title || `Photo ${i + 1}` }}<small>{{ i + 1 }} sur {{ fiche.photos.length }}</small></span><button type="button" class="icon-btn" aria-label="Photo suivante" :disabled="fiche.photos.length < 2" @click="aller(1)"><Ico n="right" :s="16" /></button></figcaption></figure>
</template>
