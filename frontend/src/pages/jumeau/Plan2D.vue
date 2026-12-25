<!-- Plan vu de dessus, dessiné d'après les éléments du scan : vue à part entière, et repli d'un poste sans affichage 3D -->
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { nf } from '../../commun/outils.js';
import { creerEtiquettes } from './etiquettes.js';
import { LIBELLES, redresser, versEcran, versScan } from './plan.js';
import Repere from './Repere.vue';

const p = defineProps({ fiche: { type: Object, required: true }, reperes: { type: Array, required: true }, masquer: Boolean, vise: Boolean });
const emit = defineEmits(['choisir', 'viser']);
const ORDRE = ['floor', 'stairs', 'other', 'fixture', 'storage', 'bed', 'sofa', 'table', 'chair', 'television', 'wall', 'opening', 'door', 'window'];
const angle = computed(() => redresser(p.fiche.model.parts));
const formes = computed(() => p.fiche.model.parts.filter((x) => x.kind !== 'ceiling' && x.kind !== 'floor' && x.hull.length > 1).sort((a, b) => ORDRE.indexOf(a.kind) - ORDRE.indexOf(b.kind)).map((x) => ({ id: x.node, kind: x.kind, pts: x.hull.map((q) => versEcran(q, angle.value)) })));
const sols = computed(() => { const c = p.fiche.model.floor?.contour; return (c ? [c] : p.fiche.model.parts.filter((x) => x.kind === 'floor').map((x) => x.hull)).map((s) => s.map((q) => versEcran(q, angle.value))); });
// Cadre : la pièce et une marge, en mètres
const cadre = computed(() => {
  const pts = [...sols.value.flat(), ...formes.value.flatMap((f) => f.pts)], { min, max } = p.fiche.model.bounds;
  if (!pts.length) for (const x of [min[0], max[0]]) for (const z of [min[2], max[2]]) pts.push(versEcran([x, z], angle.value));
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), m = 0.45, x = Math.min(...xs) - m, y = Math.min(...ys) - m;
  return { x, y, l: Math.max(...xs) + m - x, h: Math.max(...ys) + m - y };
});
const trace = (pts) => pts.map((q) => `${q[0].toFixed(3)},${q[1].toFixed(3)}`).join(' ');
const place = (xyz) => { const [x, y] = versEcran([xyz[0], xyz[2]], angle.value), c = cadre.value; return { left: `${(x - c.x) / c.l * 100}%`, top: `${(y - c.y) / c.h * 100}%` }; };
const feuille = ref(null), balises = new Map(), noms = creerEtiquettes();
const relier = (id) => (c) => { if (c?.$el) balises.set(id, c.$el); else { balises.delete(id); noms.oublier(id); } };
function ranger() {
  const r = feuille.value?.getBoundingClientRect(), c = cadre.value;
  if (!r?.width || p.masquer) return;
  noms.ranger(r.width, p.reperes.filter((q) => balises.has(q.id)).map((q) => { const [x, y] = versEcran([q.xyz[0], q.xyz[2]], angle.value); return { id: q.id, b: balises.get(q.id), x: (x - c.x) / c.l * r.width, y: (y - c.y) / c.h * r.height, choisi: q.choisi }; }));
}
const observateur = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(ranger);
onMounted(() => { observateur?.observe(feuille.value); ranger(); });
onBeforeUnmount(() => { observateur?.disconnect(); balises.clear(); });
watch(() => [p.reperes, p.masquer, cadre.value], async () => { await nextTick(); ranger(); }, { deep: true });
// Le plan ne donne pas la hauteur : la position garde la sienne (y : null)
function viser(clientX, clientY) {
  const r = feuille.value.getBoundingClientRect(), c = cadre.value;
  if (!r.width) return;
  const [x, z] = versScan([c.x + (clientX - r.left) / r.width * c.l, c.y + (clientY - r.top) / r.height * c.h], angle.value);
  emit('viser', [Math.round(x * 1000) / 1000, null, Math.round(z * 1000) / 1000]);
}
const legende = computed(() => [...new Set(formes.value.map((f) => f.kind))].filter((k) => ['wall', 'door', 'window', 'opening'].includes(k)));
</script>

<template>
  <div class="jumeau-plan" :class="{ vise }"><div ref="feuille" class="jumeau-feuille" :style="{ aspectRatio: `${cadre.l} / ${cadre.h}`, '--rapport': cadre.l / cadre.h }" @click="vise && $event.target.closest('svg') && viser($event.clientX, $event.clientY)">
      <svg :viewBox="`${cadre.x} ${cadre.y} ${cadre.l} ${cadre.h}`" role="img" :aria-label="`Plan 2D de ${fiche.name}, vu de dessus`"><polygon v-for="(s, i) in sols" :key="`s${i}`" class="p-floor" :points="trace(s)" /><polygon v-for="f in formes" :key="f.id" :class="`p-${f.kind}`" :points="trace(f.pts)"><title>{{ LIBELLES[f.kind] }}</title></polygon></svg><span class="jumeau-echelle" :style="{ width: `${100 / cadre.l}%` }">1 m</span>
      <template v-if="!masquer"><Repere v-for="r in reperes" :key="r.id" :ref="relier(r.id)" :r="r" class="fixe" :style="place(r.xyz)" @choisir="emit('choisir', r.id)" @glisser="viser" /></template></div>
    <div class="jumeau-legende"><span v-for="k in legende" :key="k"><i :class="`p-${k}`"></i>{{ LIBELLES[k] }}</span><span v-if="fiche.model.floor?.area" class="pousse">≈ {{ nf(fiche.model.floor.area, 1) }} m² au sol</span></div></div>
</template>
