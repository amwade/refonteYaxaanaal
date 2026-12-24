<!-- Mois en cours du compteur : montant estimé, énergie, puissance maximale, dépassements (sessions seulement) -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Panneau from '../../ui/Panneau.vue';
import { nf } from '../../commun/outils.js';
import { aller, visible } from '../../coque/navigation.js';
import { dateHeure, entier, kw, kwh } from './compteur.js';

const p = defineProps({ m: { type: Object, required: true } });
const j = computed(() => p.m.month), c = computed(() => p.m.contract);
const fcfa = (x) => `${nf(x)} ${p.m.currency}`;
const avec = (x, cout) => `${kwh(x)}${cout == null ? '' : `, ${fcfa(cout)}`}`;
</script>

<template>
  <Panneau titre="Mois en cours" :sous="`${new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })} · mesuré sur ${nf(j.coverage)} % du temps écoulé`"><template #tete><Bouton v-if="visible('reports')" ico="file" @click="aller('reports')">Rapports du compteur</Bouton></template>
    <div class="meter-totals bilan">
      <div><span>Montant estimé</span><strong>{{ j.cost == null ? '–' : `≈ ${fcfa(j.cost)}` }}</strong><span>{{ j.cost == null ? 'Abonnement à renseigner' : j.fixedCost != null ? `dont prime fixe ${fcfa(j.fixedCost)}` : 'hors prime fixe' }}</span></div>
      <div><span>Énergie</span><strong>{{ kwh(j.kwh) }}</strong><span>pointe {{ avec(j.peakKwh, j.peakCost) }}</span><span>hors pointe {{ avec(j.offKwh, j.offCost) }}</span></div>
      <div><span>Puissance maximale (10 min)</span><strong>{{ kw(j.maxKw) }}</strong><span v-if="j.maxTs">{{ dateHeure(j.maxTs) }}</span><span v-if="c.subscribedKw">sur {{ entier(c.subscribedKw) }} kW souscrits</span></div>
      <div><span>Dépassements</span><strong :class="{ warn: j.exceed > 0 }">{{ j.exceed == null ? '–' : nf(j.exceed) }}</strong><span>{{ j.exceed == null ? 'Souscription à renseigner' : 'tranches de 10 min au-dessus de la souscription' }}</span></div>
    </div>
    <p class="small meter-note">Estimation : le compteur Senelec fait foi pour la facture.</p>
  </Panneau>
</template>
