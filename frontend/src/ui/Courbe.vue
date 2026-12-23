<!-- Courbe dans le temps, pour les mesures que la maquette ne montre pas (puissance, température, cumul) : mêmes couleurs, même
     hauteur que les barres. series : [{ nom, couleur, points: [[ts, valeur|null]], aire, tirets }] ; une valeur nulle coupe le trait.
     bandes : [{ de, a, titre }] (hors horaires, pointe) ; lignes : [{ v, nom, couleur }] (seuils). -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { hhmm, nf } from '../commun/outils.js';

const p = defineProps({
  series: { type: Array, required: true }, unite: { type: String, default: '' }, dec: { type: Number, default: 0 }, resume: { type: String, default: 'Courbe' },
  de: { type: Number, default: null }, a: { type: Number, default: null }, min: { type: Number, default: 0 }, max: { type: Number, default: null },
  bandes: { type: Array, default: () => [] }, lignes: { type: Array, default: () => [] }, hauteur: { type: Number, default: 205 }, legende: { type: Boolean, default: true },
  x: { type: Function, default: null }, // étiquette d'un instant ; sinon heure ou jour selon l'étendue
  precisions: { type: Function, default: null } // détail d'un instant ajouté à la bulle : [{ nom, v }]
});
const zone = ref(null), largeur = ref(600), survol = ref(null);
let ro = null;
onMounted(() => { largeur.value = zone.value?.clientWidth || 600; if (window.ResizeObserver) { ro = new ResizeObserver(([e]) => { if (e.contentRect.width) largeur.value = e.contentRect.width; }); ro.observe(zone.value); } });
onBeforeUnmount(() => ro?.disconnect());

const G = 44, D = 8, H = 10, B = 23; // marges : graduations à gauche, étiquettes dessous
const COULEURS = ['var(--accent)', '#528fe8', '#a3bd56', '#f59e0b'];
const couleur = (s, i) => s.couleur || COULEURS[i % COULEURS.length];
const tous = computed(() => p.series.flatMap((s) => s.points || []));
const t0 = computed(() => p.de ?? Math.min(...tous.value.map((q) => q[0])));
const t1 = computed(() => p.a ?? Math.max(...tous.value.map((q) => q[0])));
const mesure = computed(() => tous.value.some((q) => q[1] != null) && t1.value > t0.value);
// Échelle : quatre pas égaux sur des nombres lisibles
const echelle = computed(() => {
  const vs = [...tous.value.map((q) => q[1]).filter((v) => v != null), ...p.lignes.map((l) => l.v)];
  let bas = p.min ?? Math.min(...vs), haut = p.max ?? Math.max(...vs, bas);
  if (p.min == null || p.min > Math.min(...vs)) bas = Math.min(...vs);
  if (haut <= bas) haut = bas + 1;
  const brut = (haut - bas) / 4, dix = 10 ** Math.floor(Math.log10(brut)), pas = [1, 2, 2.5, 5, 10].map((k) => k * dix).find((k) => k >= brut);
  const b0 = Math.floor(bas / pas) * pas, n = Math.max(2, Math.ceil((haut - b0) / pas - 1e-9));
  return { bas: b0, haut: b0 + n * pas, grads: Array.from({ length: n + 1 }, (_, i) => b0 + i * pas), dec: pas < 1 ? Math.max(p.dec, Math.ceil(-Math.log10(pas) + (pas * 10 ** Math.ceil(-Math.log10(pas)) % 1 ? 1 : 0))) : p.dec && haut < 10 ? p.dec : pas % 1 ? 1 : 0 };
});
const px = (t) => G + ((t - t0.value) / (t1.value - t0.value)) * (largeur.value - G - D);
const py = (v) => H + (1 - (v - echelle.value.bas) / (echelle.value.haut - echelle.value.bas)) * (p.hauteur - H - B);
// Morceaux sans trou d'une série
function morceaux(pts) {
  const out = []; let c = [];
  for (const [t, v] of pts || []) { if (v == null) { if (c.length) out.push(c); c = []; } else if (t >= t0.value && t <= t1.value) c.push([px(t), py(v)]); }
  if (c.length) out.push(c);
  return out;
}
const trait = (c) => c.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') + (c.length === 1 ? 'h.01' : '');
const bas = computed(() => p.hauteur - B);
const traces = computed(() => (mesure.value ? p.series.map((s, i) => ({ s, c: couleur(s, i), m: morceaux(s.points) })) : []));
// Repères de temps : heures rondes sous 36 h, minuits au-delà, jamais plus serrés que 56 px
const reperes = computed(() => {
  if (!mesure.value) return [];
  const duree = t1.value - t0.value, H1 = 3600000, out = [], maxi = Math.max(2, Math.floor((largeur.value - G) / 56));
  if (duree <= 36 * H1) {
    const pas = [1, 2, 3, 4, 6, 12].find((h) => duree / (h * H1) <= maxi) || 12, d = new Date(t0.value); d.setMinutes(0, 0, 0);
    while (d.getTime() < t0.value || d.getHours() % pas) d.setHours(d.getHours() + 1);
    for (; d.getTime() <= t1.value; d.setHours(d.getHours() + pas)) out.push({ t: d.getTime(), l: p.x ? p.x(d.getTime()) : `${String(d.getHours()).padStart(2, '0')}h` });
  } else {
    const jours = duree / (24 * H1), pas = Math.max(1, Math.ceil(jours / maxi)), d = new Date(t0.value); d.setHours(0, 0, 0, 0);
    if (d.getTime() < t0.value) d.setDate(d.getDate() + 1);
    for (; d.getTime() <= t1.value; d.setDate(d.getDate() + pas)) out.push({ t: d.getTime(), l: p.x ? p.x(d.getTime()) : d.toLocaleDateString('fr-FR', jours <= 8 ? { weekday: 'short', day: 'numeric' } : { day: '2-digit', month: '2-digit' }) });
  }
  return out;
});
// Survol : la mesure la plus proche de chaque série
function suivre(e) {
  const r = zone.value.getBoundingClientRect(), t = t0.value + ((e.clientX - r.left - G) / (largeur.value - G - D)) * (t1.value - t0.value);
  if (!mesure.value || t < t0.value || t > t1.value) { survol.value = null; return; }
  let proche = null;
  for (const [ts, v] of tous.value) if (v != null && (proche == null || Math.abs(ts - t) < Math.abs(proche - t))) proche = ts;
  if (proche == null) return;
  const vals = p.series.map((s, i) => ({ nom: s.nom, c: couleur(s, i), v: (s.points || []).find(([ts]) => ts === proche)?.[1] })).filter((x) => x.v != null);
  const plus = p.precisions?.(proche) || [];
  survol.value = { t: proche, x: px(proche), vals, plus: plus.slice(0, 12), reste: Math.max(0, plus.length - 12) };
}
const quand = (t) => (t1.value - t0.value <= 36 * 3600000 ? hhmm(t) : new Date(t).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
</script>

<template>
  <div class="courbe">
    <div ref="zone" class="courbe-zone" :style="{ height: `${hauteur}px` }" @pointermove="suivre" @pointerleave="survol = null">
      <svg v-if="mesure" :width="largeur" :height="hauteur" role="img" :aria-label="resume">
        <rect v-for="(b, i) in bandes" :key="`b${i}`" class="courbe-bande" :x="px(Math.max(b.de, t0))" :y="H" :width="Math.max(0, px(Math.min(b.a, t1)) - px(Math.max(b.de, t0)))" :height="bas - H"><title>{{ b.titre }}</title></rect>
        <g v-for="g in echelle.grads" :key="g" class="courbe-grad"><line :x1="G" :x2="largeur - D" :y1="py(g)" :y2="py(g)" /><text :x="G - 6" :y="py(g) + 3">{{ nf(g, echelle.dec) }}</text></g>
        <text v-for="r in reperes" :key="r.t" class="courbe-x" :x="px(r.t)" :y="hauteur - 6">{{ r.l }}</text>
        <template v-for="(t, i) in traces" :key="`s${i}`">
          <template v-if="t.s.aire"><path v-for="(m, j) in t.m" :key="`a${j}`" :d="`${trait(m)}V${bas}H${m[0][0].toFixed(1)}Z`" :fill="t.c" opacity=".14" /></template>
          <path v-for="(m, j) in t.m" :key="`t${j}`" :d="trait(m)" fill="none" :stroke="t.c" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" :stroke-dasharray="t.s.tirets ? '5 5' : null" />
        </template>
        <g v-for="l in lignes" :key="l.nom" class="courbe-seuil"><line :x1="G" :x2="largeur - D" :y1="py(l.v)" :y2="py(l.v)" :stroke="l.couleur || '#f59e0b'" /><text :x="largeur - D" :y="py(l.v) - 4">{{ l.nom }}</text></g>
        <line v-if="survol" class="courbe-curseur" :x1="survol.x" :x2="survol.x" :y1="H" :y2="bas" />
      </svg>
      <div v-else class="empty"><slot>Aucune mesure sur cette période.</slot></div>
      <div v-if="survol" class="courbe-bulle" :style="survol.x > largeur / 2 ? { right: `${largeur - survol.x + 10}px` } : { left: `${survol.x + 10}px` }"><b>{{ quand(survol.t) }}</b><span v-for="v in survol.vals" :key="v.nom"><i :style="{ background: v.c }"></i>{{ v.nom }} <strong>{{ nf(v.v, dec) }} {{ unite }}</strong></span><span v-for="v in survol.plus" :key="v.nom" class="courbe-plus">{{ v.nom }} <strong>{{ nf(v.v, dec) }} {{ unite }}</strong></span><span v-if="survol.reste" class="courbe-plus">et {{ survol.reste }} autres</span></div>
    </div>
    <div v-if="legende && (series.length > 1 || bandes.length)" class="courbe-legende small"><span v-for="(s, i) in series" :key="s.nom"><i :style="{ background: couleur(s, i) }"></i>{{ s.nom }}</span><span v-if="bandes.length"><i class="bande"></i>{{ bandes[0].titre }}</span></div>
  </div>
</template>
