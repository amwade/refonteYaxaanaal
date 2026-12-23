<!-- Une détection en grand : l'image, avec le cadre de ce qui a été reconnu -->
<script setup>
import Bouton from '../../ui/Bouton.vue';
import Fenetre from '../../ui/Fenetre.vue';
import Pastille from '../../ui/Pastille.vue';
import { fermer } from '../../ui/fenetres.js';
import { quand } from '../../etat/equipements.js';
import { imageDetection, plaqueConnue, titreDetection } from './detection.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const e = p.ctx.e;
const cadre = ([x, y, l, h]) => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${l * 100}%`, height: `${h * 100}%` });
</script>

<template>
  <Fenetre large :titre="titreDetection(e)" :texte="`${e.nom} · ${quand(e.ts)}`">
    <div v-if="e.image" class="vid-detection"><img :src="imageDetection(e)" :alt="`${titreDetection(e)}, caméra ${e.nom}`"><span v-for="(b, i) in e.boites || []" :key="i" :style="cadre(b)" aria-hidden="true"></span></div>
    <p v-else class="aide">Pas d'image gardée pour cette détection.</p>
    <div v-if="e.genre === 'plaque' || e.hors" class="rang espace-haut"><Pastille v-if="e.genre === 'plaque'" :ton="e.connu ? 'good' : 'warn'">{{ plaqueConnue(e) }}</Pastille><Pastille v-if="e.hors" ton="warn">Hors horaires</Pastille></div>
    <template #actions><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
