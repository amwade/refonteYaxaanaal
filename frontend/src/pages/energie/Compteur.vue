<!-- Compteur principal (« energy-meter » de la maquette) : panneau par phase et consommation. Dessous, ce qu'elle ne montre pas :
     puissance souscrite, heures de pointe, courbes de puissance, mois en cours et qualité des mesures. -->
<script setup>
import { computed } from 'vue';
import Entete from '../../ui/Entete.vue';
import Graphique from '../../blocs/Graphique.vue';
import PanneauCompteur from '../../blocs/PanneauCompteur.vue';
import { compteur } from '../../etat/donnees.js';
import { typeCompteur } from '../../etat/equipements.js';
import { droits } from '../../etat/session.js';
import CourbesCompteur from './CourbesCompteur.vue';
import MoisCompteur from './MoisCompteur.vue';
import PointeJour from './PointeJour.vue';
import PuissanceSouscrite from './PuissanceSouscrite.vue';
import QualiteMesures from './QualiteMesures.vue';
import SansCompteur from './SansCompteur.vue';

const m = compteur;
const sous = computed(() => [m.value && typeCompteur(m.value), m.value?.modelLabel, "Mesure de l'arrivée électrique du site"].filter(Boolean).join(' · '));
</script>

<template>
  <Entete titre="Compteur principal" :sous="sous" />
  <PanneauCompteur v-if="m" :m="m" /><SansCompteur v-else />
  <Graphique />
  <template v-if="m">
    <div class="dash-grid espace-haut"><PuissanceSouscrite :m="m" /><PointeJour :m="m" /></div>
    <CourbesCompteur :key="m.id" :m="m" />
    <div class="dash-grid espace-haut" :class="{ seul: !droits.operer }"><MoisCompteur v-if="droits.operer" :m="m" /><QualiteMesures :m="m" /></div>
  </template>
</template>
