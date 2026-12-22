<!-- Pointage : arrivées, départs, retards et absences d'un jour ou d'un mois ; correction et export -->
<script setup>
import { computed, onUnmounted, watch } from 'vue';
import { nf } from '../../commun/outils.js';
import { S, can } from '../etat.js';
import { openModal } from '../ui.js';
import { ACC } from './acces.js';
import { PT, ptAujourdhui, ptCharger, ptDate, ptDuree, ptEtat, ptExporter, ptPrecisions } from './pointage.js';

const affiche = computed(() => S.page === 'access' && ACC.tab === 'pointage' && can('manage'));
let minuterie = null;
watch(affiche, (on) => {
  clearInterval(minuterie);
  if (on) { ptCharger(); minuterie = setInterval(() => { if (!document.hidden) ptCharger(); }, 15000); }
}, { immediate: true });
onUnmounted(() => clearInterval(minuterie));
watch(() => [PT.vue, PT.date, PT.mois], () => { if (affiche.value && PT.date && PT.mois) ptCharger(); });

const q = computed(() => (S.page === 'access' ? S.search : ''));
const trouve = (r) => !q.value || [r.name, r.id, r.department].join(' ').toLowerCase().includes(q.value);
const lignes = computed(() => (PT.jour?.date === PT.date ? PT.jour.rows.filter(trouve) : []));
const personnes = computed(() => (PT.bilan?.month === PT.mois ? PT.bilan.people.filter(trouve) : []));
const t = computed(() => (PT.jour?.date === PT.date ? PT.jour.totals : null));
const videJour = computed(() => (q.value ? 'Aucune personne ne correspond à la recherche.' : 'Aucune personne à pointer ce jour-là : ajoutez-les dans l’onglet Personnes.'));
const heures = (m) => nf(Math.round(m / 6) / 10);
</script>

<template>
  <div class="acc-panel stack-lg" id="acc-p-pointage" role="tabpanel" aria-labelledby="acc-tab-pointage" :hidden="ACC.tab !== 'pointage'">
    <div class="acc-bar">
      <div class="seg" role="group" aria-label="Période du pointage">
        <button type="button" :aria-pressed="PT.vue === 'jour'" @click="PT.vue = 'jour'">Jour</button>
        <button type="button" :aria-pressed="PT.vue === 'mois'" @click="PT.vue = 'mois'">Mois</button>
      </div>
      <label v-if="PT.vue === 'jour'"><span class="sr">Jour</span><input type="date" id="pt-date" v-model="PT.date" :max="ptAujourdhui()"></label>
      <label v-else><span class="sr">Mois</span><input type="month" id="pt-mois" v-model="PT.mois" :max="ptAujourdhui().slice(0, 7)"></label>
      <span class="grow"></span>
      <button type="button" class="btn-ghost" id="pt-horaires" @click="openModal('att-hours')">Horaires de pointage</button>
      <button type="button" class="btn-ghost" id="pt-export" @click="ptExporter($event.currentTarget)">Exporter le mois en Excel</button>
    </div>
    <p class="form-err" :hidden="!PT.erreur">{{ PT.erreur }}</p>

    <div class="card" v-if="PT.vue === 'jour'">
      <p class="muted small" v-if="!t">Chargement du pointage…</p>
      <template v-else>
        <p class="hint" v-if="PT.jour.holiday">Jour férié : {{ PT.jour.holiday }}</p>
        <dl class="acc-stats num">
          <div><dt>Présents</dt><dd>{{ nf(t.present) }}</dd></div>
          <div><dt>En retard</dt><dd :class="t.late ? 'warn' : ''">{{ nf(t.late) }}</dd></div>
          <div><dt>Absents</dt><dd>{{ nf(t.absent) }}</dd></div>
          <div><dt>Absences justifiées</dt><dd>{{ nf(t.excused) }}</dd></div>
          <div><dt>Attendus</dt><dd>{{ nf(t.expected) }}</dd></div>
        </dl>
        <div class="zone-wrap"><table class="zones acc-table">
          <thead><tr><th scope="col">Personne</th><th scope="col">Horaire prévu</th><th scope="col">Arrivée</th><th scope="col">Départ</th><th scope="col">Durée</th><th scope="col">État</th><th scope="col"><span class="sr">Action</span></th></tr></thead>
          <tbody id="pt-jour">
            <tr v-for="r in lignes" :key="r.id">
              <td><b>{{ r.name }}</b><small>{{ [r.department, `matricule ${r.id}`].filter(Boolean).join(' · ') }}</small></td>
              <td class="num">{{ r.expected || '–' }}</td>
              <td class="num">{{ r.arrival || '–' }}</td>
              <td class="num">{{ r.departure || '–' }}</td>
              <td class="num">{{ ptDuree(r.minutes) }}</td>
              <td><span class="acc-res" :class="ptEtat(r)">{{ r.stateLabel }}</span><small>{{ ptPrecisions(r) }}<template v-if="r.corrected"> · corrigé</template></small></td>
              <td><button type="button" class="btn-ghost sm" data-pt-fix @click="openModal('att-fix', r)">Corriger<span class="sr"> le pointage de {{ r.name }}</span></button></td>
            </tr>
          </tbody>
        </table></div>
        <p class="muted small acc-empty" v-if="!lignes.length">{{ videJour }}</p>
        <p class="hint acc-foot">Arrivée : premier passage accepté du jour. Départ : dernier passage, affiché après la fin de l'horaire.</p>
      </template>
    </div>

    <div class="card" v-else>
      <p class="muted small" v-if="PT.bilan?.month !== PT.mois">Chargement du pointage…</p>
      <template v-else>
        <div class="zone-wrap"><table class="zones acc-table">
          <thead><tr><th scope="col">Personne</th><th scope="col">Jours présents</th><th scope="col">Absences</th><th scope="col">Justifiées</th><th scope="col">Retards</th><th scope="col">Départs anticipés</th><th scope="col">Départs non pointés</th><th scope="col">Heures</th></tr></thead>
          <tbody id="pt-bilan">
            <tr v-for="p in personnes" :key="p.id">
              <td><b>{{ p.name }}</b><small>{{ [p.department, `matricule ${p.id}`].filter(Boolean).join(' · ') }}</small></td>
              <td class="num">{{ nf(p.present) }} <span class="muted">sur {{ nf(p.workDays) }}</span></td>
              <td class="num">{{ nf(p.absent) }}</td>
              <td class="num">{{ nf(p.excused) }}</td>
              <td class="num">{{ nf(p.late) }}<small v-if="p.late">{{ nf(p.lateMinutes) }} min</small></td>
              <td class="num">{{ nf(p.early) }}</td>
              <td class="num">{{ nf(p.missingOut) }}</td>
              <td class="num">{{ heures(p.minutes) }} h</td>
            </tr>
          </tbody>
        </table></div>
        <p class="muted small acc-empty" v-if="!personnes.length">Aucun pointage en {{ ptDate(PT.mois) }}.</p>
        <p class="hint acc-foot">Mois compté jusqu'à aujourd'hui. Les heures vont de l'arrivée au départ, pauses comprises.</p>
      </template>
    </div>
  </div>
</template>
