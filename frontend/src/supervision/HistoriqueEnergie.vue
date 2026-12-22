<!-- Énergie par jour (7 ou 30 jours) ou par mois (12 mois), coût et écart avec la période précédente -->
<script setup>
import { computed, onMounted, onUnmounted, watch } from 'vue';
import { kwh, nf, plural } from '../commun/outils.js';
import { S, siteQ } from './etat.js';
import CourbeCumul from './CourbeCumul.vue';
import { H, PERIODES, axe, chargerHistorique, choisirPeriode, hautAxe, lieu, vue } from './historique.js';

// relu à l'ouverture de la page, au changement de site et toutes les minutes
watch(() => `${S.page} ${siteQ('')}`, () => { H.tout = false; chargerHistorique(); });
let minuterie;
onMounted(() => { chargerHistorique(); minuterie = setInterval(chargerHistorique, 60000); });
onUnmounted(() => clearInterval(minuterie));

const par12 = computed(() => H.period === '12m');
const par1 = computed(() => H.period === '1d');
const heure = (ts) => `${String(new Date(ts).getHours()).padStart(2, '0')} h`;
const date = (ts, o) => new Date(ts).toLocaleDateString('fr-FR', o);
const jourLong = (ts) => (par1.value ? `${heure(ts)} à ${heure(ts + 3600000)}` : par12.value ? date(ts, { month: 'long', year: 'numeric' }) : date(ts, { weekday: 'long', day: 'numeric', month: 'long' }));
const court = (ts) => (par1.value ? heure(ts) : par12.value ? date(ts, { month: 'short' }) : H.period === '7d' ? date(ts, { weekday: 'short', day: 'numeric' }) : date(ts, { day: 'numeric', month: 'short' }));
const argent = (x) => (x == null ? '' : `≈ ${nf(x)} ${vue.value && H.v.currency}`);

const haut = computed(() => hautAxe(vue.value?.barres.map((b) => b.wh) || [0]));
const nom = (b) => `${jourLong(b.ts)} : ${b.mesure ? `${kwh(b.wh)} kWh${b.off > 0 ? `, dont ${kwh(b.off)} hors horaires` : ''}` : 'pas de mesure'}`;
const reperes = computed(() => {
  const n = vue.value?.barres.length || 0;
  return new Set(H.period === '30d' ? [0, 7, 14, 21, n - 1] : par1.value ? [...Array(n).keys()].filter((i) => i % 3 === 0) : [...Array(n).keys()]);
});
const lecture = computed(() => {
  const b = H.choisi == null ? null : vue.value?.barres[H.choisi];
  return b ? nom(b).replace(/^./, (c) => c.toUpperCase()) : '';
});
function fleches(e) {
  const n = vue.value.barres.length;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  H.choisi = H.choisi == null ? n - 1 : Math.min(n - 1, Math.max(0, H.choisi + (e.key === 'ArrowLeft' ? -1 : 1)));
}
const comparees = computed(() => (H.period === '7d' ? 6 : 29));
const depuis = computed(() => {
  const v = vue.value;
  return !par1.value && v?.debut && v.debut > v.barres[0].ts ? `Mesures à partir ${par12.value ? `de ${date(v.debut, { month: 'long', year: 'numeric' })}` : `du ${date(v.debut, { day: 'numeric', month: 'long' })}`}.` : '';
});
</script>

<template>
  <section class="card eh" id="hist-card" aria-labelledby="hist-h" :hidden="!S.built || !S.devices.length">
    <div class="card-h">
      <div><h2 id="hist-h">Énergie consommée</h2><p class="muted small" v-if="lieu">{{ lieu }}</p></div>
      <div class="seg" role="group" aria-label="Période de l'historique">
        <button v-for="[p, l] in PERIODES" :key="p" type="button" :aria-pressed="H.period === p" @click="choisirPeriode(p)">{{ l }}</button>
      </div>
    </div>
    <div v-if="!vue && H.erreur" class="eh-vide" role="alert">
      <p>L'historique n'a pas pu être lu.</p><button type="button" class="btn-ghost" @click="chargerHistorique">Réessayer</button>
    </div>
    <div v-else-if="!vue" class="eh-attente" aria-busy="true" aria-label="Chargement de l'historique"><span class="sk"></span><span class="sk"></span><span class="sk"></span></div>
    <p v-else-if="!vue.mesure" class="eh-vide muted">Aucune mesure sur cette période.</p>
    <template v-else>
      <dl class="eh-stats num">
        <div><dt>{{ par1 ? 'Depuis minuit' : `Sur ${PERIODES.find(([p]) => p === H.period)[1]}` }}</dt><dd>{{ kwh(vue.wh) }} <small>kWh</small></dd><dd class="eh-s">{{ argent(vue.cout) }}</dd></div>
        <div><dt>Dont hors horaires</dt><dd :class="{ warn: vue.off > 0 }">{{ kwh(vue.off) }} <small>kWh</small></dd><dd class="eh-s">{{ argent(vue.coutOff) }}</dd></div>
        <div v-if="!par12"><dt>{{ par1 ? 'Par rapport à hier' : 'Par rapport à la période précédente' }}</dt>
          <dd>{{ vue.ecart == null ? '–' : `${vue.ecart > 0 ? '+' : vue.ecart < 0 ? '−' : ''}${Math.abs(vue.ecart)} %` }}</dd>
          <dd class="eh-s">{{ vue.ecart == null ? 'Mesures incomplètes, pas de comparaison' : par1 ? 'Même durée que hier, depuis minuit' : `${comparees} ${plural(comparees, 'jour')} complets contre les ${comparees} d'avant` }}</dd></div>
      </dl>
      <div class="eh-deux">
      <div>
      <h3 class="eh-t">{{ par1 ? 'Par heure' : par12 ? 'Par mois' : 'Par jour' }}</h3>
      <div class="eh-g">
        <div class="eh-y num" aria-hidden="true"><span>{{ axe(haut) }} kWh</span><span>{{ axe(haut / 2) }}</span><span>0</span></div>
        <div class="eh-b" tabindex="0" role="group" :aria-label="`Énergie ${par1 ? 'par heure' : par12 ? 'par mois' : 'par jour'}. Flèches gauche et droite pour lire les valeurs.`" @keydown="fleches" @mouseleave="H.choisi = null">
          <span v-for="(b, i) in vue.barres" :key="b.key" :class="{ on: H.choisi === i }" :title="nom(b)" @mouseenter="H.choisi = i" @click="H.choisi = i">
            <span v-if="b.wh > 0" class="eh-c" :style="{ height: `${Math.max(1, (b.wh / 1000 / haut) * 100)}%` }"><i v-if="b.off > 0" class="o" :style="{ flexGrow: b.off }"></i><i v-if="b.wh - b.off > 0" :style="{ flexGrow: b.wh - b.off }"></i></span>
          </span>
        </div>
        <div class="eh-x num" :class="`eh-${H.period}`" aria-hidden="true"><span v-for="(b, i) in vue.barres" :key="b.key"><b v-if="reperes.has(i)">{{ court(b.ts) }}</b></span></div>
      </div>
      <p class="eh-lect small num" aria-live="polite">{{ lecture }}</p>
      <p class="muted eh-leg"><span><i class="eh-k"></i>Pendant les horaires</span><span><i class="eh-k o"></i>Hors horaires</span><span v-if="depuis">{{ depuis }}</span></p>
      </div>
      <CourbeCumul />
      </div>
    </template>
  </section>
</template>
