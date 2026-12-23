<!-- Qualité électrique (« energy-quality » de la maquette) : compteur par phase et événements. Dessous : état du courant, coupures et
     tensions, qualité des mesures, redémarrage échelonné et seuils. -->
<script setup>
import { computed } from 'vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Evenements from '../../blocs/Evenements.vue';
import PanneauCompteur from '../../blocs/PanneauCompteur.vue';
import { compteur } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { compteLimite, droits } from '../../etat/session.js';
import { avecSite } from '../../etat/site.js';
import EtatCourant from './EtatCourant.vue';
import JournalCourant from './JournalCourant.vue';
import QualiteMesures from './QualiteMesures.vue';
import Redemarrage from './Redemarrage.vue';
import SansCompteur from './SansCompteur.vue';
import SeuilsCourant from './SeuilsCourant.vue';

const courant = useLecture(() => avecSite('/power'), 10000);
const reglable = computed(() => droits.gerer && !compteLimite.value); // les seuils valent pour toute la passerelle
const deQualite = (e) => e.kind === 'power' || (compteur.value && e.deviceId === compteur.value.id);
</script>

<template>
  <Entete titre="Qualité électrique" sous="Surveillance des phases et des événements de qualité." />
  <PanneauCompteur v-if="compteur" :m="compteur" /><SansCompteur v-else />
  <Evenements :limite="5" :filtre="deQualite" />
  <Etat v-if="!courant.v" class="espace-haut" :charge="courant.charge" :erreur="courant.erreur" @essayer="courant.recharger()" />
  <template v-else>
    <EtatCourant class="espace-haut" :p="courant.v" />
    <div class="dash-grid espace-haut" :class="{ seul: !compteur }"><JournalCourant :p="courant.v" /><QualiteMesures v-if="compteur" :m="compteur" /></div>
    <div v-if="courant.v.restart" class="dash-grid espace-haut" :class="{ seul: !reglable }"><Redemarrage :p="courant.v" /><SeuilsCourant v-if="reglable" :limites="courant.v.limits" /></div>
  </template>
</template>
