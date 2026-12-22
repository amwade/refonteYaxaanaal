<!-- Contrôle d'accès en consultation : état des terminaux et pointage (nominatif seulement avec une session de gestionnaire). Les derniers passages sont dans le back-office. -->
<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import CarteTerminal from './CarteTerminal.vue';
import Pointage from './Pointage.vue';
import { nf, plural } from '../commun/outils.js';
import { BACK, acc, S } from './etat.js';

const terms = computed(() => acc.st?.terminals || []);
const enLigne = computed(() => terms.value.filter((t) => t.online).length);
const c = computed(() => acc.st?.counts);
</script>

<template>
  <section class="page" id="page-access" :hidden="S.page !== 'access'">
    <dl class="card acc-stats acc-stats-front num" id="acc-stats">
      <p v-if="acc.st?.restricted" class="dev-note"><Icone n="info" /><span>Contenu non autorisé depuis Internet : seul l'état des terminaux est visible.</span></p>
      <p v-else-if="acc.st && !c" class="muted small">Les totaux ne sont pas donnés à ce compte.</p>
      <template v-else-if="acc.st">
        <div><dt>Passages aujourd'hui</dt><dd>{{ nf(c.today) }}<small>autorisés ou refusés</small></dd></div>
        <div><dt>Refus aujourd'hui</dt><dd :class="c.refusedToday ? 'warn' : undefined">{{ nf(c.refusedToday) }}<small>{{ c.today ? `${nf(Math.round((c.refusedToday / c.today) * 100))} % des passages` : '–' }}</small></dd></div>
        <div><dt>Terminaux en ligne</dt><dd>{{ nf(enLigne) }}<small>sur {{ nf(terms.length) }}</small></dd></div>
        <div><dt>Personnes enregistrées</dt><dd>{{ nf(c.users) }}<small>{{ nf(c.active) }} {{ plural(c.active, 'active') }}</small></dd></div>
      </template>
    </dl>
    <div class="dev-grid acc-terms" id="acc-term-grid">
      <template v-if="acc.st">
        <CarteTerminal v-for="t in terms" :key="t.id" :t="t" />
        <div v-if="!terms.length" class="card muted">Aucun terminal d'accès. Les terminaux s'ajoutent dans le <a :href="`${BACK}#access`">back-office</a>.</div>
      </template>
    </div>
    <Pointage />
  </section>
</template>
