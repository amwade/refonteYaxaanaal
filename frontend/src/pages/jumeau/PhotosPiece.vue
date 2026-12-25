<!-- Photos de la pièce : lues avec la session, jamais par une adresse publique ; une miniature ouvre la photo en grand -->
<script setup>
import { reactive, watch } from 'vue';
import Ico from '../../ui/Ico.vue';
import Panneau from '../../ui/Panneau.vue';
import { enc } from '../../etat/api.js';
import { ouvrir } from '../../ui/fenetres.js';
import { plural } from '../../commun/outils.js';

const p = defineProps({ fiche: { type: Object, required: true } });
const absentes = reactive(new Set());
watch(() => p.fiche.id, () => absentes.clear());
</script>

<template>
  <Panneau :titre="fiche.photos.length ? `Photos de la pièce (${fiche.photos.length})` : 'Photos de la pièce'" :sous="fiche.photos.length ? `${plural(fiche.photos.length, 'Réservée')} aux comptes autorisés sur ce site` : ''"><template #tete><slot /></template>
    <div v-if="fiche.photos.length" class="jumeau-photos"><button v-for="(x, i) in fiche.photos" :key="x.id" type="button" class="jumeau-photo" :aria-label="`Ouvrir la photo ${i + 1} : ${x.title || 'sans titre'}`" @click="ouvrir('jumeau-photo', { fiche, i })">
      <span v-if="absentes.has(x.id)" class="jumeau-absente"><Ico n="image" />Photo indisponible</span><img v-else :src="`/api/twins/${enc(fiche.id)}/photos/${enc(x.id)}/thumb`" alt="" loading="lazy" @error="absentes.add(x.id)"><small>{{ x.title || `Photo ${i + 1}` }}</small></button></div>
    <div v-else class="empty">Aucune photo pour cette pièce.</div>
  </Panneau>
</template>
