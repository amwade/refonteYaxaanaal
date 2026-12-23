<!-- Consommation électrique, Jour, Semaine ou Mois (fonction chart). Source : le compteur général du site, sinon les équipements
     suivis ; jamais l'addition des deux. L'écart n'est donné que si les deux périodes sont mesurées (calcul de la passerelle). -->
<script setup>
import { computed, ref } from 'vue';
import Barres from '../ui/Barres.vue';
import Etat from '../ui/Etat.vue';
import Panneau from '../ui/Panneau.vue';
import Segments from '../ui/Segments.vue';
import { nf } from '../commun/outils.js';
import { useLecture } from '../etat/lecture.js';
import { avecSite } from '../etat/site.js';

const p = defineProps({ source: { type: String, default: 'auto' }, titre: { type: String, default: 'Consommation électrique' } });
const PERIODES = [['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois']];
const periode = ref('day');
const g = useLecture(() => avecSite(`/energy/chart?period=${periode.value}&source=${p.source}`), 60000);
const JOURS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const etiquette = (ts) => { const d = new Date(ts); return periode.value === 'day' ? `${String(d.getHours()).padStart(2, '0')}h` : periode.value === 'week' ? JOURS[d.getDay()] : String(d.getDate()); };
const quand = (b) => { const d = new Date(b.ts); return periode.value === 'day' ? `${etiquette(b.ts)} à ${String(new Date(b.end).getHours()).padStart(2, '0')}h` : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); };
const barres = computed(() => (g.v?.bars || []).map((b) => ({ cle: b.ts, v: b.kwh, hors: b.offKwh, label: etiquette(b.ts),
  titre: b.kwh == null ? '' : `${quand(b)} : ${nf(b.kwh, 2)} kWh${b.offKwh > 0.005 ? `, dont ${nf(b.offKwh, 2)} hors horaires` : ''}` })));
const hors = computed(() => (g.v?.bars || []).reduce((a, b) => a + (b.offKwh || 0), 0));
const mesure = computed(() => barres.value.some((b) => b.v != null));
const ecart = computed(() => {
  const e = g.v?.cmpPct;
  if (e == null) return g.v?.since ? { t: `Mesures depuis le ${new Date(g.v.since).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`, c: 'small' } : null;
  return { t: `${e > 0 ? '+' : e < 0 ? '−' : ''}${nf(Math.abs(e))} % vs période précédente`, c: e > 0 ? 'hausse' : 'positive' };
});
const sous = computed(() => [g.v?.name, g.v?.cost != null && `≈ ${nf(g.v.cost)} ${g.v.currency}`, hors.value >= 0.005 && `${nf(hors.value, 2)} kWh hors horaires`].filter(Boolean).join(' · ') || 'Mesures de la passerelle');
</script>

<template>
  <Panneau balise="div">
    <div class="panel-head"><div><h2>{{ titre }}</h2><span class="small">{{ sous }}</span></div><Segments v-model="periode" :options="PERIODES" libelle="Période" /></div>
    <Etat v-if="!g.v" nu :charge="g.charge" :erreur="g.erreur" class="graphique-vide" @essayer="g.recharger()" />
    <template v-else>
      <div class="chart-summary"><strong>{{ mesure ? nf(g.v.kwh, 2) : '–' }} <span class="small">kWh</span></strong><span v-if="ecart" :class="ecart.c">{{ ecart.t }}</span></div>
      <Barres v-if="mesure" :barres="barres" :resume="`${titre}, ${g.v.name} : ${nf(g.v.kwh, 2)} kWh`" />
      <div v-else class="empty graphique-vide">Aucune {{ source === 'solar' ? 'production' : 'consommation' }} mesurée sur cette période.</div>
    </template>
  </Panneau>
</template>
