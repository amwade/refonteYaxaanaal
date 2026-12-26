<!-- Compteur général en une ligne (fonction meterChip). Sans compteur : proposé à l'administrateur, rien pour les autres. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Ico from '../ui/Ico.vue';
import { nf } from '../commun/outils.js';
import { compteur } from '../etat/donnees.js';
import { heureMesure, typeCompteur } from '../etat/equipements.js';
import { droits } from '../etat/session.js';
import { aller } from '../coque/navigation.js';
import { ouvrir } from '../ui/fenetres.js';

const ETATS = { offline: 'hors ligne', waiting: 'en attente de raccordement', wait: 'en attente de mesure' };
const sous = computed(() => {
  const m = compteur.value, d = m.shed?.mode === 'on' && m.shed.count ? `délestage : ${m.shed.count} coupé${m.shed.count > 1 ? 's' : ''}` : '';
  return [typeCompteur(m), m.protocol, ETATS[m.state], heureMesure(m), d].filter(Boolean).join(' · ');
});
</script>

<template>
  <div v-if="compteur" class="panel meter-overview"><div class="meter-ident"><div class="kpi-icon energy"><Ico n="zap" :s="23" /></div><div><h2>{{ compteur.name }}</h2><p class="small no-margin">{{ sous }}</p></div></div>
    <div class="meter-overview-stat"><span class="small">Puissance totale</span><b>{{ compteur.powerKw != null ? `${nf(compteur.powerKw * 1000)} W` : '–' }}</b></div>
    <div class="meter-overview-stat"><span class="small">Énergie du jour</span><b>{{ compteur.today?.kwh != null ? `${nf(compteur.today.kwh, 2)} kWh` : '–' }}</b></div>
    <Bouton @click="aller('energy-meter')">Détails du compteur</Bouton></div>
  <div v-else-if="droits.administrer" class="panel meter-overview"><div class="meter-ident"><div class="kpi-icon energy"><Ico n="zap" :s="23" /></div><div><h2>Compteur principal</h2><p class="small no-margin">Aucun compteur général sur ce site : les chiffres viennent des équipements suivis.</p></div></div>
    <Bouton ico="plus" @click="ouvrir('compteur')">Ajouter le compteur</Bouton></div>
</template>
