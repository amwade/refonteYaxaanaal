<!-- Une anomalie : constat chiffré, courbe, coût estimé, décisions -->
<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { can } from '../../commun/session.js';
import { nf } from '../../commun/outils.js';
import { S } from '../etat.js';
import { openModal } from '../ui.js';
import { post, enc } from '../api.js';
import { toast } from '../../commun/session.js';
import CourbeAnomalie from './CourbeAnomalie.vue';
import { chargerAnomalies } from './anomalies.js';

const p = defineProps({ a: Object, monnaie: String });
const emit = defineEmits(['voir']);
const dev = computed(() => S.devices.find((d) => d.id === p.a.target) || null);
const lieu = computed(() => [p.a.name, dev.value?.building, dev.value?.room].filter(Boolean).join(' · '));
const depuis = computed(() => new Date(p.a.since || p.a.openedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }));
const CONSIGNE = {
  puissance: 'À vérifier sur place : filtre, gaz, porte ou fenêtre ouverte, réglage de la consigne.',
  duree: 'À vérifier sur place : équipement oublié ou planning contourné.',
  sansconso: 'À vérifier sur place : ampoule, climatiseur éteint à la télécommande, relais seul.',
  fond: 'À vérifier sur place : un équipement non suivi par un module est peut-être resté allumé.',
  pic: 'Information : aucune action demandée.'
};
const STATUT = { open: 'Ouverte', ignored: 'Ignorée', resolved: 'Terminée' };
const statut = computed(() => {
  const a = p.a;
  if (a.status === 'open') return `Ouverte depuis le ${depuis.value}`;
  if (a.status === 'ignored') return a.ignoredUntil ? `Ignorée jusqu'au ${new Date(a.ignoredUntil).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : 'Ignorée définitivement';
  return `Terminée le ${new Date(a.resolvedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
});
async function rouvrir() {
  try { await post(`/anomalies/${enc(p.a.id)}/reopen`); toast('Anomalie rouverte'); } catch (e) { toast(e.message); }
  chargerAnomalies();
}
</script>

<template>
  <article class="card anom" :class="`anom-${a.status}`" :data-anom="a.id">
    <header class="anom-h">
      <h3>{{ a.label }}</h3>
      <span class="state" :class="a.status === 'open' ? (a.severity === 'info' ? '' : 'warn') : 'off'">{{ STATUT[a.status] }}</span>
      <span class="muted small anom-since">{{ statut }}</span>
    </header>
    <div class="anom-who">{{ lieu }}</div>
    <p class="anom-text">{{ a.text }}</p>
    <CourbeAnomalie v-if="a.rule !== 'sansconso'" :a="a" />
    <p v-if="a.monthlyKwh != null && a.status === 'open'" class="anom-cost num">
      Coût estimé si cela continue : <b>{{ nf(a.monthlyKwh, 0) }} kWh</b><template v-if="a.monthlyCost != null">, <b>{{ nf(a.monthlyCost, 0) }} {{ monnaie }}</b></template> par mois <span class="muted">(estimation prudente)</span>
    </p>
    <p v-if="a.status === 'ignored' && a.ignoreReason" class="muted small">Motif : {{ a.ignoreReason }}</p>
    <footer class="anom-f">
      <span class="muted small grow">{{ CONSIGNE[a.rule] }}</span>
      <button v-if="a.kind === 'device' && dev" type="button" class="btn-ghost sm" @click="emit('voir', a)"><Icone n="ext" />Voir l'équipement</button>
      <template v-if="can('manage')">
        <button v-if="a.status === 'open'" type="button" class="btn-ghost sm" :data-anom-ignore="a.id" @click="openModal('anomignore', { a })">Ignorer</button>
        <button v-if="a.status === 'ignored'" type="button" class="btn-ghost sm" :data-anom-reopen="a.id" @click="rouvrir">Rouvrir</button>
      </template>
    </footer>
  </article>
</template>
