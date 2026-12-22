<script setup>
import { computed } from 'vue';
import { accResult, accWhen, nf } from '../../commun/outils.js';
import { S } from '../etat.js';
import { ACC, accTerm, accWho, filtrerPassages } from './acces.js';

const terms = computed(() => ACC.st?.terminals || []);
const q = computed(() => (S.page === 'access' ? S.search : ''));
const liste = computed(() => ACC.events.filter((e) => !q.value || [e.name, e.userId, e.department, e.terminalName, e.card].join(' ').toLowerCase().includes(q.value)));
const vide = computed(() => (!terms.value.length ? 'Ajoutez un terminal (onglet Terminaux) : ses passages apparaîtront ici.'
  : q.value ? 'Aucun passage ne correspond à la recherche.' : ACC.evFilter === 'refused' ? 'Aucun refus ni alarme de porte.' : 'Aucun passage enregistré pour l’instant.'));
const sous = (e) => [e.userId && `matricule ${e.userId}`, e.department, e.reason, e.by && `par ${e.by}`].filter(Boolean).join(' · ');
const porte = (e) => (accTerm(e.terminal)?.doors > 1 ? e.door : null);
</script>

<template>
  <div class="acc-panel stack-lg" id="acc-p-passages" role="tabpanel" aria-labelledby="acc-tab-passages" :hidden="ACC.tab !== 'passages'">
    <div class="acc-bar">
      <div class="seg" role="group" aria-label="Filtrer les passages">
        <button type="button" data-acc-ev="all" :aria-pressed="ACC.evFilter === 'all'" @click="filtrerPassages({ evFilter: 'all' })">Tous</button>
        <button type="button" data-acc-ev="refused" :aria-pressed="ACC.evFilter === 'refused'" @click="filtrerPassages({ evFilter: 'refused' })">Refus et alarmes de porte</button>
      </div>
      <label><span class="sr">Terminal</span><select id="acc-ev-term" :value="ACC.evTerminal" @change="filtrerPassages({ evTerminal: $event.target.value })"><option value="">Tous les terminaux</option><option v-for="t in terms" :key="t.id" :value="t.id">{{ t.name }}</option></select></label>
      <span class="grow"></span>
      <a class="btn-ghost" href="#reports" data-page-link="reports" data-need="manage"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>Exporter en Excel</a>
    </div>
    <div class="card">
      <div class="zone-wrap"><table class="zones acc-table">
        <thead><tr><th scope="col">Heure</th><th scope="col">Personne</th><th scope="col">Terminal</th><th scope="col">Mode</th><th scope="col">Résultat</th></tr></thead>
        <tbody id="acc-ev-body">
          <tr v-for="(e, i) in liste" :key="`${e.ts}-${i}`" :class="accResult(e)[0] === 'warn' ? 'is-alarm' : ''">
            <td class="num" :title="new Date(e.ts).toLocaleString('fr-FR')">{{ accWhen(e.ts) }}</td>
            <td><b v-if="accWho(e)">{{ accWho(e) }}</b><span v-else class="muted">–</span><small v-if="sous(e)">{{ sous(e) }}</small></td>
            <td>{{ e.terminalName }}<template v-if="porte(e) != null"> <span class="muted">· porte {{ nf(porte(e)) }}</span></template></td>
            <td>{{ e.methodLabel || '–' }}</td>
            <td><span class="acc-res" :class="accResult(e)[0]">{{ accResult(e)[1].split(' · ')[0] }}</span></td>
          </tr>
        </tbody>
      </table></div>
      <p class="muted small acc-empty" id="acc-ev-empty" :hidden="!ACC.st || liste.length > 0">{{ vide }}</p>
      <p class="hint acc-foot">Les 200 derniers passages, actualisés toutes les 3 secondes. L'export Excel contient tout le journal de la période et la liste des personnes (sans aucune donnée biométrique).</p>
    </div>
  </div>
</template>
