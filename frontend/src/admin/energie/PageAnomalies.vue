<!-- Onglet Anomalies de Domotique et énergie : écarts constatés d'après les mesures, avec leurs preuves -->
<script setup>
import { computed, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import { can, toast } from '../../commun/session.js';
import { nf } from '../../commun/outils.js';
import { post } from '../api.js';
import { openModal } from '../ui.js';
import BandeauEtat from '../BandeauEtat.vue';
import FicheAnomalie from './FicheAnomalie.vue';
import { ANOM, chargerAnomalies } from './anomalies.js';

const emit = defineEmits(['voir']);
const filtre = ref('open'), calcul = ref(false);
const FILTRES = [['open', 'Ouvertes'], ['ignored', 'Ignorées'], ['resolved', 'Terminées']];
const items = computed(() => ANOM.data?.items || []);
const compte = (s) => items.value.filter((x) => x.status === s).length;
const liste = computed(() => items.value.filter((x) => x.status === filtre.value));
const monnaie = computed(() => ANOM.data?.currency || 'FCFA');
const coutMois = computed(() => items.value.filter((x) => x.status === 'open' && x.monthlyCost != null).reduce((a, x) => a + x.monthlyCost, 0));
const kwhMois = computed(() => items.value.filter((x) => x.status === 'open' && x.monthlyKwh != null).reduce((a, x) => a + x.monthlyKwh, 0));
const dernier = computed(() => {
  const k = ANOM.data?.lastRun;
  if (!k) return 'pas encore calculé';
  const [y, m, d] = k.split('-').map(Number), jour = new Date(y, m - 1, d);
  return jour.toDateString() === new Date().toDateString() ? "aujourd'hui" : jour.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
});
const dernierCourt = computed(() => {
  const k = ANOM.data?.lastRun;
  if (!k) return '–';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
});
const cellules = computed(() => [
  ['Ouvertes', ANOM.data ? String(compte('open')) : '–', compte('open') ? 'à vérifier sur place' : '', compte('open') ? 'warn' : ''],
  ['Ignorées', ANOM.data ? String(compte('ignored')) : '–', '', ''],
  ['Coût estimé si cela continue', ANOM.data && coutMois.value ? nf(coutMois.value, 0) : '–', ANOM.data && coutMois.value ? `${monnaie.value} par mois · ${nf(kwhMois.value, 0)} kWh` : 'aucune estimation', ''],
  ['Dernier calcul', dernierCourt.value, ANOM.data?.settings?.enabled === false ? 'détection coupée' : 'chaque jour dès 6 h', ANOM.data?.settings?.enabled === false ? 'warn' : '']
]);
async function recalculer() {
  calcul.value = true;
  try { ANOM.data = await post('/anomalies/run'); toast('Calcul terminé'); } catch (e) { toast(e.message); } finally { calcul.value = false; }
}
</script>

<template>
  <div id="anom-panel">
    <BandeauEtat :cellules="cellules" etiquette="Chiffres des anomalies" />
    <div class="anom-bar">
      <div class="seg" role="group" aria-label="État des anomalies">
        <button v-for="[k, l] in FILTRES" :key="k" type="button" :aria-pressed="filtre === k" @click="filtre = k">{{ l }} <span class="num">{{ compte(k) }}</span></button>
      </div>
      <span class="grow"></span>
      <template v-if="can('manage')">
        <button type="button" class="btn-ghost sm" :disabled="calcul" @click="recalculer">{{ calcul ? 'Calcul…' : 'Recalculer' }}</button>
        <button type="button" class="btn-ghost sm" @click="openModal('anomreglages', { s: ANOM.data?.settings })"><Icone n="edit" />Réglages</button>
      </template>
    </div>
    <p v-if="ANOM.erreur && !ANOM.data" class="empty" role="alert">Les anomalies ne sont pas disponibles : {{ ANOM.erreur }} <button type="button" class="btn-link" @click="chargerAnomalies">Réessayer</button></p>
    <p v-else-if="!ANOM.charge" class="muted">Chargement des anomalies…</p>
    <template v-else>
      <p v-if="ANOM.data?.settings?.enabled === false" class="dev-note warn"><Icone n="warn" />La détection est coupée : aucun calcul ni message. Réglages, case « Détection active ».</p>
      <div v-if="liste.length" class="anom-list">
        <FicheAnomalie v-for="a in liste" :key="a.id" :a="a" :monnaie="monnaie" @voir="emit('voir', $event)" />
      </div>
      <p v-else class="empty">{{ filtre === 'open' ? 'Aucune anomalie ouverte.' : filtre === 'ignored' ? 'Aucune anomalie ignorée.' : 'Aucune anomalie terminée.' }} Dernier calcul : {{ dernier }}.</p>
      <section v-if="ANOM.data?.waits?.length && filtre === 'open'" class="card anom-wait" aria-label="Règles sans assez de mesures">
        <h3>Pas assez de mesures ({{ ANOM.data.waits.length }})</h3>
        <ul><li v-for="w in ANOM.data.waits" :key="w.rule + w.target"><b>{{ w.name }}</b> : {{ w.text }}</li></ul>
      </section>
    </template>
  </div>
</template>
