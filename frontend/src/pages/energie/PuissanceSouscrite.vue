<!-- Puissance appelée face à la puissance souscrite : moyenne de la dernière minute, celle des alertes et du délestage
     (dernière mesure reçue pour un compteur lu après coup). Sans
     souscription renseignée, ni part ni jugement. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import { plural } from '../../commun/outils.js';
import { quand } from '../../etat/equipements.js';
import { droits } from '../../etat/session.js';
import { ouvrir } from '../../ui/fenetres.js';
import { dateHeure, entier, kw } from './compteur.js';

const p = defineProps({ m: { type: Object, required: true } });
const c = computed(() => p.m.contract);
const verdict = computed(() => (p.m.pct == null ? null : p.m.pct > 100 ? ['bad', 'Puissance souscrite dépassée', '#ef4444'] : p.m.pct >= c.value.alertPct ? ['warn', 'Proche de la puissance souscrite', '#f59e0b'] : ['good', "Sous le seuil d'alerte", '#16a6a0']));
// La jauge laisse voir un dépassement : son bout est à 120 % de la souscription, ou à la puissance appelée si elle est plus haute
const bout = computed(() => Math.max((c.value.subscribedKw || 0) * 1.2, p.m.avgKw || 0) || 1);
const part = (x) => `${Math.min(100, (x / bout.value) * 100)}%`;
const coupes = computed(() => (p.m.shed?.mode === 'on' ? p.m.shed.count : 0));
</script>

<template>
  <Panneau titre="Puissance souscrite" :sous="m.delayed ? `Dernière mesure reçue${m.lastSeen ? ` : ${quand(m.lastSeen)}` : ''}` : 'Moyenne de la dernière minute'"><template #tete><Bouton v-if="droits.gerer" ico="edit" @click="ouvrir('abonnement-compteur', { id: m.id })">Abonnement</Bouton></template>
    <template v-if="c.subscribedKw">
      <div class="chart-summary"><strong>{{ kw(m.avgKw, false) }} <span class="small">kW</span></strong><Pastille v-if="verdict" :ton="verdict[0]">{{ verdict[1] }}</Pastille></div>
      <div class="usage-row"><div class="control-row"><b>{{ m.pct == null ? '–' : `${m.pct} %` }}</b><span>{{ entier(c.subscribedKw) }} kW souscrits, alerte à {{ entier(c.alertPct) }} %</span></div>
        <div class="phase-gauge jauge-seuil" role="progressbar" aria-label="Part de la puissance souscrite" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.min(100, m.pct || 0)"><div :style="{ width: part(m.avgKw || 0), background: verdict?.[2] }"></div><i :style="{ left: part(c.subscribedKw) }" title="Puissance souscrite"></i></div></div>
    </template>
    <template v-else><div class="chart-summary"><strong>{{ kw(m.avgKw, false) }} <span class="small">kW</span></strong></div>
      <p class="small">Puissance souscrite non renseignée : la part de la souscription, les montants et les dépassements ne sont pas calculés.</p>
      <Bouton v-if="droits.gerer" primaire @click="ouvrir('abonnement-compteur', { id: m.id })">Renseigner l'abonnement</Bouton></template>
    <p v-if="coupes" class="small warn">Délestage : {{ coupes }} {{ plural(coupes, 'équipement') }} {{ plural(coupes, 'coupé') }}, {{ plural(coupes, 'rallumé') }} quand la puissance redescend.</p>
    <div class="meter-totals"><div><span>Maximum du mois</span><strong>{{ kw(m.month?.maxKw) }}</strong><span v-if="m.month?.maxTs">{{ dateHeure(m.month.maxTs) }}</span></div>
      <div><span>Maximum des 7 derniers jours</span><strong>{{ kw(m.week?.maxKw) }}</strong><span v-if="m.week?.maxTs">{{ dateHeure(m.week.maxTs) }}</span></div></div>
  </Panneau>
</template>
