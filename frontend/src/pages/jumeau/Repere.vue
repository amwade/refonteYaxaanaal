<!-- Repère d'un équipement sur la vue 3D ou le plan : numéro de la liste, nom et mesure du moment. En déplacement, il se fait glisser. -->
<script setup>
const p = defineProps({ r: { type: Object, required: true }, cache: Boolean });
const emit = defineEmits(['choisir', 'glisser']);
let tenu = false;
function prendre(e) { if (!p.r.provisoire) return; tenu = true; e.currentTarget.setPointerCapture?.(e.pointerId); e.preventDefault(); e.stopPropagation(); }
function suivre(e) { if (tenu) emit('glisser', e.clientX, e.clientY); }
function lacher() { tenu = false; }
</script>

<template>
  <button type="button" class="jumeau-repere" :class="[r.ton, { choisi: r.choisi, provisoire: r.provisoire, cache, allume: r.on }]" :aria-label="`${r.nom} : ${r.etat}`" :aria-pressed="r.choisi" @click="emit('choisir')"
    @pointerdown="prendre" @pointermove="suivre" @pointerup="lacher" @pointercancel="lacher"><span class="jumeau-pastille">{{ r.num }}</span><span class="jumeau-nom">{{ r.nom }}<small>{{ r.court }}</small></span></button>
</template>
