<!-- Compteur général : puissance sur 24 h ou 7 jours (moyenne sur 10 min) face à la souscription, bande de la pointe ; profil par heure du mois -->
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { nf } from './outils.js';

// charger(chemin) : lecture de la route du compteur par l'écran qui l'héberge
const p = defineProps({ m: Object, charger: Function });
const mode = ref('24'), data = ref(null), erreur = ref(false);
const MODES = [['24', '24 h'], ['168', '7 jours'], ['profil', 'Profil par heure']];
let minuterie = null;
async function lire() {
  try {
    data.value = mode.value === 'profil' ? await p.charger(`/meters/${encodeURIComponent(p.m.id)}/profile?days=30`) : await p.charger(`/meters/${encodeURIComponent(p.m.id)}/curve?hours=${mode.value}`);
    erreur.value = false;
  } catch { erreur.value = true; }
}
onMounted(() => { lire(); minuterie = setInterval(() => { if (!document.hidden) lire(); }, 60000); });
onUnmounted(() => clearInterval(minuterie));
watch(mode, () => { data.value = null; lire(); });

const W = ref(640), boite = ref(null), H = 200, L = 44, R = 8, T = 8, B = 24;
let obs = null;
onMounted(() => { if (typeof ResizeObserver !== 'undefined' && boite.value) { obs = new ResizeObserver(() => { const w = Math.round(boite.value?.clientWidth || 0); if (w >= 200) W.value = w; }); obs.observe(boite.value); } });
onUnmounted(() => obs?.disconnect());
const min = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const profil = computed(() => mode.value === 'profil');
const serie = computed(() => (profil.value ? (data.value?.hours || []).map((x) => x.avgKw) : (data.value?.points || []).map((x) => x.avgKw)));
const maxS = computed(() => (profil.value ? (data.value?.hours || []).map((x) => x.maxKw) : (data.value?.points || []).map((x) => x.maxKw)));
const sub = computed(() => data.value?.subscribedKw || null);
const haut = computed(() => {
  const vals = [...serie.value, ...maxS.value, sub.value || 0].filter((x) => x != null);
  const top = Math.max(1, ...vals) * 1.1;
  const pas = top <= 10 ? 2 : top <= 50 ? 10 : top <= 200 ? 50 : 100;
  return Math.ceil(top / pas) * pas;
});
const y = (kw) => T + (H - T - B) * (1 - kw / haut.value);
const ticks = computed(() => [0, 0.5, 1].map((f) => ({ v: Math.round(haut.value * f), y: y(haut.value * f) })));
const t0 = computed(() => data.value?.from), t1 = computed(() => data.value?.to);
const x = (ts) => L + ((ts - t0.value) / (t1.value - t0.value)) * (W.value - L - R);
const xh = (h) => L + ((h + 0.5) / 24) * (W.value - L - R);
// Chemin en segments : une tranche non mesurée coupe la ligne
function chemin(vals, pos) {
  let d = '', ouvert = false;
  vals.forEach((v, i) => {
    if (v == null) { ouvert = false; return; }
    d += `${ouvert ? 'L' : 'M'}${pos(i).toFixed(1)} ${y(v).toFixed(1)}`;
    ouvert = true;
  });
  return d;
}
const ligne = computed(() => (data.value && !profil.value ? chemin(serie.value, (i) => x(data.value.points[i].ts)) : ''));
const ligneMax = computed(() => (data.value && !profil.value ? chemin(maxS.value, (i) => x(data.value.points[i].ts)) : ''));
const mesures = computed(() => serie.value.some((v) => v != null));
// Bandes de pointe sur la plage affichée
const bandes = computed(() => {
  if (!data.value || profil.value) return [];
  const a = min(data.value.peakStart), b = min(data.value.peakEnd), out = [];
  const jour0 = new Date(t0.value); jour0.setHours(0, 0, 0, 0);
  for (let d = jour0.getTime() - 86400000; d <= t1.value; d += 86400000) {
    const dd = new Date(d);
    const deb = new Date(dd.getFullYear(), dd.getMonth(), dd.getDate(), 0, a).getTime();
    const fin = new Date(dd.getFullYear(), dd.getMonth(), dd.getDate(), 0, b <= a ? b + 1440 : b).getTime();
    const s = Math.max(deb, t0.value), e = Math.min(fin, t1.value);
    if (e > s) out.push({ x: x(s), w: x(e) - x(s) });
  }
  return out;
});
const reperes = computed(() => {
  if (!data.value) return [];
  if (profil.value) return [0, 6, 12, 18].map((h) => ({ x: xh(h), t: `${h} h` }));
  const pas = mode.value === '24' ? 6 * 3600000 : 86400000, out = [];
  const d = new Date(t0.value); d.setMinutes(0, 0, 0);
  if (mode.value === '168') d.setHours(0);
  else d.setHours(Math.ceil(d.getHours() / 6) * 6);
  for (let t = d.getTime(); t <= t1.value; t += pas) {
    if (t < t0.value) continue;
    const dd = new Date(t);
    out.push({ x: x(t), t: mode.value === '24' ? `${dd.getHours()} h` : dd.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }) });
  }
  return out;
});
const barreL = computed(() => ((W.value - L - R) / 24) * 0.7);
const resume = computed(() => {
  if (!mesures.value) return 'Aucune mesure sur cette période.';
  const v = serie.value.filter((q) => q != null), mx = Math.max(...maxS.value.filter((q) => q != null));
  return `${profil.value ? 'Profil par heure du jour sur 30 jours' : 'Puissance'} : de ${nf(Math.min(...v), 1)} à ${nf(mx, 1)} kW${sub.value ? `, puissance souscrite ${nf(sub.value, 0)} kW` : ''}.`;
});
</script>

<template>
  <div class="cc stack" ref="boite">
    <div class="cc-h">
      <div class="seg" role="group" aria-label="Période de la courbe">
        <button v-for="[k, l] in MODES" :key="k" type="button" :aria-pressed="mode === k" @click="mode = k">{{ l }}</button>
      </div>
    </div>
    <p v-if="erreur && !data" class="muted small">Courbe indisponible pour le moment.</p>
    <p v-else-if="!data" class="muted small">Chargement de la courbe…</p>
    <template v-else>
      <svg class="cc-svg" :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="resume">
        <g class="cc-grille"><template v-for="t in ticks" :key="t.v"><line :x1="L" :x2="W - R" :y1="t.y" :y2="t.y" /><text :x="L - 6" :y="t.y + 4" text-anchor="end">{{ t.v }}</text></template></g>
        <rect v-for="(b, i) in bandes" :key="i" class="cc-pointe" :x="b.x" :y="T" :width="b.w" :height="H - T - B" />
        <template v-if="profil">
          <g class="cc-barres"><template v-for="(q, i) in serie" :key="i"><rect v-if="q != null" :x="xh(i) - barreL / 2" :y="y(q)" :width="barreL" :height="y(0) - y(q)" /></template></g>
          <path class="cc-max" :d="chemin(maxS, (i) => xh(i))" />
        </template>
        <template v-else><path class="cc-max" :d="ligneMax" /><path class="cc-ligne" :d="ligne" /></template>
        <line v-if="sub" class="cc-sub" :x1="L" :x2="W - R" :y1="y(sub)" :y2="y(sub)" />
        <text v-if="sub" class="cc-sub-t" :x="W - R - 2" :y="y(sub) - 4" text-anchor="end">souscrite {{ nf(sub, 0) }} kW</text>
        <g class="cc-reperes"><text v-for="r in reperes" :key="r.t + r.x" :x="r.x" :y="H - 6" text-anchor="middle">{{ r.t }}</text></g>
      </svg>
      <p class="muted small cc-leg"><span class="cc-k cc-k-l"></span>{{ profil ? 'Moyenne par heure' : 'Moyenne sur 10 min' }} <span class="cc-k cc-k-m"></span>{{ profil ? 'Maximum' : 'Maximum de la tranche' }}<template v-if="!profil"> <span class="cc-k cc-k-p"></span>Heures de pointe</template><template v-if="sub"> <span class="cc-k cc-k-s"></span>Puissance souscrite</template> · kW</p>
      <p v-if="!mesures" class="muted small">Aucune mesure sur cette période.</p>
    </template>
  </div>
</template>
