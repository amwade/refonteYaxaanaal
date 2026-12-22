<!-- Contrôle d'accès, pointage : chiffres du jour pour tous ; tableau nominatif d'un jour ou d'un mois seulement avec une session
     gestionnaire ou administrateur (lecture seule : corrections, horaires et export restent dans le back-office) -->
<script setup>
import { computed, onMounted, onUnmounted, reactive, watch } from 'vue';
import { nf } from '../commun/outils.js';
import { api, can, session } from '../commun/session.js';
import { BACK, S } from './etat.js';

const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const P = reactive({ vue: 'jour', date: iso(), mois: iso().slice(0, 7), jour: null, bilan: null, chiffres: null, erreur: '' });
const nominatif = computed(() => session.control && can('manage'));
const affiche = computed(() => S.page === 'access');
const duree = (m) => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : '–');
const heures = (m) => nf(Math.round(m / 6) / 10);
const etat = (r) => ({ present: 'ok', extra: 'ok', late: 'warn', absent: 'no', excused: 'm', expected: 'm', rest: 'm' })[r.state];
const precisions = (r) => [r.late && `${nf(r.late)} min de retard`, r.early && `parti ${nf(r.early)} min avant`, r.missingOut && 'départ non pointé', r.reasonLabel && `${r.reasonLabel}${r.note ? ` : ${r.note}` : ''}`].filter(Boolean).join(' · ');
const q = computed(() => S.search || '');
const trouve = (r) => !q.value || [r.name, r.id, r.department].join(' ').toLowerCase().includes(q.value);
const lignes = computed(() => (P.jour?.date === P.date ? P.jour.rows.filter(trouve) : []));
const personnes = computed(() => (P.bilan?.month === P.mois ? P.bilan.people.filter(trouve) : []));
const t = computed(() => (nominatif.value ? (P.jour?.date === P.date ? P.jour.totals : null) : P.chiffres?.totals));
const ferie = computed(() => (nominatif.value ? P.jour?.holiday : P.chiffres?.holiday));

async function charger() {
  try {
    P.erreur = '';
    if (!nominatif.value) { P.chiffres = await api('/access/attendance-today'); return; }
    if (P.vue === 'jour') P.jour = await api(`/access/attendance?date=${P.date}`);
    else P.bilan = await api(`/access/attendance/month?ym=${P.mois}`);
  } catch (e) { P.erreur = e.message; }
}
let minuterie = null;
watch([affiche, nominatif, () => P.vue, () => P.date, () => P.mois], () => { if (affiche.value && P.date && P.mois) charger(); }, { immediate: true });
onMounted(() => { minuterie = setInterval(() => { if (affiche.value && !document.hidden) charger(); }, 15000); });
onUnmounted(() => clearInterval(minuterie));
</script>

<template>
  <div class="acc-pointage-sup stack-lg" id="acc-pointage-sup">
    <div class="acc-bar">
      <h2 class="grow">Pointage</h2>
      <template v-if="nominatif">
        <div class="seg" role="group" aria-label="Période du pointage">
          <button type="button" :aria-pressed="P.vue === 'jour'" @click="P.vue = 'jour'">Jour</button>
          <button type="button" :aria-pressed="P.vue === 'mois'" @click="P.vue = 'mois'">Mois</button>
        </div>
        <label v-if="P.vue === 'jour'"><span class="sr">Jour</span><input type="date" id="ptf-date" v-model="P.date" :max="iso()"></label>
        <label v-else><span class="sr">Mois</span><input type="month" id="ptf-mois" v-model="P.mois" :max="iso().slice(0, 7)"></label>
      </template>
    </div>
    <p class="form-err" :hidden="!P.erreur">{{ P.erreur }}</p>
    <div class="card" v-if="(!nominatif || P.vue === 'jour') && !(P.erreur && !t)">
      <p class="muted small" v-if="!t && !P.erreur">Chargement du pointage…</p>
      <template v-else-if="t">
        <p class="hint" v-if="ferie">Jour férié : {{ ferie }}</p>
        <dl class="acc-stats num">
          <div><dt>Présents</dt><dd>{{ nf(t.present) }}</dd></div>
          <div><dt>En retard</dt><dd :class="t.late ? 'warn' : ''">{{ nf(t.late) }}</dd></div>
          <div><dt>Absents</dt><dd>{{ nf(t.absent) }}</dd></div>
          <div><dt>Absences justifiées</dt><dd>{{ nf(t.excused) }}</dd></div>
          <div><dt>Attendus</dt><dd>{{ nf(t.expected) }}</dd></div>
        </dl>
        <template v-if="nominatif">
          <div class="zone-wrap"><table class="zones acc-table">
            <thead><tr><th scope="col">Personne</th><th scope="col">Horaire prévu</th><th scope="col">Arrivée</th><th scope="col">Départ</th><th scope="col">Durée</th><th scope="col">État</th></tr></thead>
            <tbody id="ptf-jour">
              <tr v-for="r in lignes" :key="r.id">
                <td><b>{{ r.name }}</b><small>{{ [r.department, `matricule ${r.id}`].filter(Boolean).join(' · ') }}</small></td>
                <td class="num">{{ r.expected || '–' }}</td>
                <td class="num">{{ r.arrival || '–' }}</td>
                <td class="num">{{ r.departure || '–' }}</td>
                <td class="num">{{ duree(r.minutes) }}</td>
                <td><span class="acc-res" :class="etat(r)">{{ r.stateLabel }}</span><small>{{ precisions(r) }}<template v-if="r.corrected"> · corrigé</template></small></td>
              </tr>
            </tbody>
          </table></div>
          <p class="muted small acc-empty" v-if="!lignes.length">{{ q ? 'Aucune personne ne correspond à la recherche.' : 'Aucune personne à pointer ce jour-là.' }}</p>
          <p class="hint acc-foot">Arrivée : premier passage accepté du jour. Départ : dernier passage, affiché après la fin de l'horaire. Corrections, horaires et export : <a :href="`${BACK}#access`">back-office</a>.</p>
        </template>
        <p v-else class="hint acc-foot">Chiffres du jour, sans nom. Les noms, les arrivées et les départs s'affichent avec une session de gestionnaire ou d'administrateur.</p>
      </template>
    </div>
    <div class="card" v-else>
      <p class="muted small" v-if="P.bilan?.month !== P.mois">Chargement du pointage…</p>
      <template v-else>
        <div class="zone-wrap"><table class="zones acc-table">
          <thead><tr><th scope="col">Personne</th><th scope="col">Jours présents</th><th scope="col">Absences</th><th scope="col">Justifiées</th><th scope="col">Retards</th><th scope="col">Départs anticipés</th><th scope="col">Départs non pointés</th><th scope="col">Heures</th></tr></thead>
          <tbody id="ptf-bilan">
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
        <p class="muted small acc-empty" v-if="!personnes.length">{{ q ? 'Aucune personne ne correspond à la recherche.' : 'Aucun pointage ce mois-ci.' }}</p>
      </template>
    </div>
  </div>
</template>
