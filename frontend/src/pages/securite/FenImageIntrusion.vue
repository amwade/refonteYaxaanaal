<!-- Image gardée d'une intrusion, avec les autres images du même événement. ctx : { e, n } -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Fenetre from '../../ui/Fenetre.vue';
import { fermer } from '../../ui/fenetres.js';
import { image, instant } from './intrusions.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const lisibles = p.ctx.e.shots.filter((s) => s.ok), i = ref(Math.max(0, lisibles.findIndex((s) => s.n === p.ctx.n))), perdue = ref(false);
const s = computed(() => lisibles[i.value]);
const passer = (d) => { i.value = (i.value + d + lisibles.length) % lisibles.length; perdue.value = false; };
</script>

<template>
  <Fenetre large :titre="`Intrusion · ${ctx.e.zones.map((z) => z.name).join(', ')}`" :texte="`${s.camName}, ${s.at ? `${s.at} s après le déclenchement` : 'au déclenchement'} · ${instant(ctx.e.ts)}`">
    <p v-if="perdue" class="empty" role="alert">Image introuvable : elle a peut-être été supprimée.</p>
    <img v-else class="sec-grande" :src="image(ctx.e, s.n)" :alt="`Image de ${s.camName}`" @error="perdue = true">
    <template #actions><template v-if="lisibles.length > 1"><Bouton ico="left" @click="passer(-1)">Précédente</Bouton><Bouton ico="right" @click="passer(1)">Suivante</Bouton></template><Bouton @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
