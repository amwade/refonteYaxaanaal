<!-- Courbe de consommation du site : période, série (total ou un équipement), hors horaires -->
<script setup>
import { computed, nextTick, ref } from 'vue';
import { calDescribe } from '../commun/outils.js';
import { can, session } from '../commun/session.js';
import { S, loadHistory, siteCal } from './etat.js';
import { dessinerPrincipale } from './graphiques.js';

const series = computed(() => (S.built ? [['total', 'Total'], ...S.devices.map((d) => [d.id, d.name])] : []));
const occupation = computed(() => {
  if (!S.cfgLu) return '';
  const o = S.cfg.occupancy, c = siteCal();
  const always = c?.week?.length === 7 && c.week.every((d) => d.length === 1 && d[0][0] === '00:00' && d[0][1] === '24:00') && !c.periods?.length;
  if (always) return c.holidays?.length ? 'les jours fériés seulement, le site est occupé jour et nuit' : 'aucun, le site est occupé jour et nuit';
  if (c?.week) return `en dehors de ${calDescribe(c.week)}${c.holidays?.length ? ', les jours fériés' : ''}${c.periods?.length ? ' et selon les horaires des périodes particulières (ex. ramadan)' : ''}`;
  return `avant ${o.start}, après ${o.end}, et les jours non ouvrés`;
});
const choisie = ref(false);
async function periode(h) {
  choisie.value = true; S.range = h;
  if (h > S.histHours) await loadHistory(); else { await nextTick(); dessinerPrincipale(); }
}
async function serie(v) { S.series = v; await nextTick(); dessinerPrincipale(); }
</script>

<template>
  <section class="card chart-card">
    <div class="card-h">
      <div><h2>Consommation électrique</h2><p class="muted small" id="chart-sub">{{ S.chartSub }}</p></div>
      <div class="seg" role="group" aria-label="Période" id="range">
        <button v-for="[h, l] in [[6, '6 h'], [24, '24 h'], [168, '7 jours'], [720, '30 jours']]" :key="h" type="button" :data-h="h"
          :aria-pressed="S.range === h ? true : choisie ? false : undefined" @click="periode(h)">{{ l }}</button>
      </div>
    </div>
    <div class="chips" id="series" role="group" aria-label="Série affichée">
      <button v-for="[v, l] in series" :key="v" type="button" :data-series="v" :aria-pressed="v === S.series" @click="serie(v)"><span v-if="v === S.series" class="ln"></span>{{ l }}</button>
    </div>
    <div class="chart-wrap"><canvas id="chart" aria-label="Courbe de consommation" role="img"></canvas></div>
    <div class="chart-foot">
      <span class="legend"><span class="sw sw-off"></span>Hors horaires d'occupation : <span id="occ">{{ occupation }}</span></span>
      <span class="legend"><span class="sw sw-warn"></span>Équipement en marche hors horaires</span>
      <a class="chart-dl" id="chart-dl" href="/admin/#reports" :hidden="!(S.lu && session.control && can('manage'))"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>Télécharger les mesures</a>
    </div>
    <p class="empty muted small" id="chart-empty" :hidden="!S.chartVide">Pas encore de tranche de 5 min complète : la courbe se remplit au fil de la collecte.</p>
  </section>
</template>
