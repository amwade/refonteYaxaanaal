<!-- Vue d'ensemble de l'énergie (fonction energyOverview) ; supervision : compteur et consommation. Dessous, le compteur prépayé du site s'il en a un. -->
<script setup>
import { computed } from 'vue';
import Entete from '../../ui/Entete.vue';
import Ico from '../../ui/Ico.vue';
import Kpi from '../../ui/Kpi.vue';
import Panneau from '../../ui/Panneau.vue';
import BlocCompteur from '../../blocs/BlocCompteur.vue';
import Graphique from '../../blocs/Graphique.vue';
import PanneauCompteur from '../../blocs/PanneauCompteur.vue';
import ScenesRapides from '../../blocs/ScenesRapides.vue';
import { nf } from '../../commun/outils.js';
import { compteur } from '../../etat/donnees.js';
import { heureMesure, totalKwh, totalW, typeCompteur, watts } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { niveau } from '../../etat/session.js';
import { avecSite } from '../../etat/site.js';
import { aller, visible } from '../../coque/navigation.js';
import Prepaye from './Prepaye.vue';
import SansCompteur from './SansCompteur.vue';

// Le coût est celui du graphique du jour : un seul calcul, celui de la passerelle
const jour = useLecture(() => avecSite('/energy/chart?period=day&source=auto'), 60000);
const solaire = useLecture(() => (niveau.value ? avecSite('/solar') : ''), 60000);
const production = computed(() => {
  const s = solaire.v;
  return !s?.configured ? { v: '–', d: s ? 'Aucun compteur de production' : solaire.erreur ? 'Lecture impossible' : 'Lecture en cours' } : { v: s.todayKwh == null ? '–' : `${nf(s.todayKwh, 2)} kWh`, d: s.online ? "Aujourd'hui" : 'Compteur de production hors ligne' };
});
const cout = computed(() => (jour.v?.cost != null ? { v: `${nf(jour.v.cost)} ${jour.v.currency}`, d: "Aujourd'hui, au tarif du site" } : { v: '–', d: jour.v ? 'Tarif du site non renseigné' : jour.erreur ? 'Lecture impossible' : 'Lecture en cours' }));
const acces = computed(() => [['energy-tariffs', 'zap', 'Senelec et Woyofal'], ['energy-consumption', 'activity', 'Consommations'], ['energy-quality', 'warning', 'Qualité électrique'], ['energy-savings', 'leaf', 'Économies d’énergie']].filter(([p]) => visible(p)));
</script>

<template>
  <template v-if="!niveau"><Entete titre="Énergie" sous="Lecture seule" /><PanneauCompteur v-if="compteur" :m="compteur" /><SansCompteur v-else /><Graphique /></template>
  <template v-else>
    <Entete titre="Gestion énergétique" sous="Consommation du site et suivi des usages." />
    <div class="kpis"><Kpi ico="zap" ton="energy" libelle="Puissance totale" :valeur="watts(totalW)" :detail="compteur ? ['Compteur principal', heureMesure(compteur) || typeCompteur(compteur)].join(' · ') : 'Équipements suivis'" /><Kpi ico="activity" libelle="Énergie aujourd’hui" :valeur="totalKwh == null ? '–' : `${nf(totalKwh, 2)} kWh`" :detail="compteur ? 'Compteur principal' : 'Équipements suivis'" />
      <Kpi ico="leaf" libelle="Production solaire" :valeur="production.v" :detail="production.d" /><Kpi ico="zap" libelle="Coût estimé" :valeur="cout.v" :detail="cout.d" /></div>
    <BlocCompteur />
    <div class="dash-grid"><Graphique /><Panneau balise="div" titre="Accès rapides"><div class="quick-links"><button v-for="[p, i, t] in acces" :key="p" type="button" class="quick-link" @click="aller(p)"><Ico :n="i" :s="20" /><span>{{ t }}</span><Ico n="arrow" :s="14" /></button></div></Panneau></div>
    <ScenesRapides />
  </template>
  <Prepaye />
</template>
