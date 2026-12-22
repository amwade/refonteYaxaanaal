<!-- Contrôle d'accès : chiffres clés et ses onglets (passages, pointage, personnes, terminaux) -->
<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { nf, plural } from '../../commun/outils.js';
import { S, can } from '../etat.js';
import { ACC, accPlural, accSetTab } from './acces.js';
import OngletPassages from './OngletPassages.vue';
import OngletPointage from './OngletPointage.vue';
import OngletPersonnes from './OngletPersonnes.vue';
import OngletTerminaux from './OngletTerminaux.vue';

const ONGLETS = [['passages', 'Passages'], ['pointage', 'Pointage'], ['users', 'Personnes'], ['terminals', 'Terminaux']];
const limite = computed(() => Boolean(ACC.st?.restricted));
const onglets = computed(() => ONGLETS.filter(([k]) => (k !== 'pointage' || can('manage')) && !(limite.value && (k === 'users' || k === 'pointage'))));
const c = computed(() => ACC.st?.counts);
const enLigne = computed(() => (ACC.st?.terminals || []).filter((t) => t.online).length);
const compte = (k) => { const n = !ACC.st ? 0 : k === 'users' ? ACC.st.counts?.users : k === 'terminals' ? ACC.st.terminals.length : 0; return n ? nf(n) : ''; };
function fleches(e, i) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const tabs = [...e.currentTarget.parentElement.querySelectorAll('[data-acc-tab]')];
  const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  accSetTab(n.dataset.accTab); n.focus();
}
</script>

<template>
  <section class="page" id="page-access" :hidden="S.page !== 'access'">
    <div class="card acc-head" id="acc-admin">
      <p v-if="limite" class="dev-note"><Icone n="info" /><span>Contenu non autorisé depuis Internet : seul l'état des terminaux est visible. Les passages, les personnes et les commandes ne sont pas disponibles.</span></p>
      <p v-else-if="!c" class="muted small">{{ ACC.st ? 'Les totaux ne sont pas donnés à ce compte.' : 'Chargement du contrôle d\'accès…' }}</p>
      <dl v-else class="acc-stats num">
        <div><dt>Personnes</dt><dd>{{ nf(c.users) }}<small>{{ accPlural(c.active, 'active') }}</small></dd></div>
        <div><dt>Visage enregistré</dt><dd>{{ nf(c.face) }}<small>{{ c.users ? `${nf(Math.round((c.face / c.users) * 100))} %` : '–' }}</small></dd></div>
        <div><dt>Empreintes</dt><dd>{{ nf(c.finger) }}<small>{{ plural(c.finger, 'personne') }}</small></dd></div>
        <div><dt>Terminaux en ligne</dt><dd>{{ nf(enLigne) }}<small>sur {{ nf(ACC.st.terminals.length) }}</small></dd></div>
        <div><dt>Passages aujourd'hui</dt><dd>{{ nf(c.today) }}<small>{{ accPlural(c.refusedToday, 'refus', 'refus') }}</small></dd></div>
      </dl>
    </div>
    <div class="acc-tabs" role="tablist" aria-label="Contrôle d'accès">
      <button v-for="([k, l], i) in onglets" :key="k" type="button" role="tab" :id="`acc-tab-${k}`" :aria-controls="`acc-p-${k}`" :data-acc-tab="k" :aria-selected="ACC.tab === k" :tabindex="ACC.tab === k ? 0 : -1"
        @click="accSetTab(k)" @keydown="fleches($event, i)">{{ l }} <span v-if="k === 'users' || k === 'terminals'" class="n num">{{ compte(k) }}</span></button>
    </div>
    <OngletPassages />
    <OngletPointage />
    <OngletPersonnes />
    <OngletTerminaux />
  </section>
</template>
