<!-- Tableau de bord (fonctions dashboard et lecture) : une composition par interface, dans l'ordre de la maquette -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Kpi from '../../ui/Kpi.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import ApercuSecurite from '../../blocs/ApercuSecurite.vue';
import BandesEtat from '../../blocs/BandesEtat.vue';
import BilanSite from '../../blocs/BilanSite.vue';
import BlocCompteur from '../../blocs/BlocCompteur.vue';
import Espaces from '../../blocs/Espaces.vue';
import EtatSites from '../../blocs/EtatSites.vue';
import Evenements from '../../blocs/Evenements.vue';
import Graphique from '../../blocs/Graphique.vue';
import ListeEquipements from '../../blocs/ListeEquipements.vue';
import ScenesRapides from '../../blocs/ScenesRapides.vue';
import TableEquipements from '../../blocs/TableEquipements.vue';
import { nf, plural } from '../../commun/outils.js';
import { compteur, equipements } from '../../etat/donnees.js';
import { enLigne, enMarche, etatLong, lieuCourt, parAttention, sourceMesure, temperature, totalKwh, totalW, typeCompteur } from '../../etat/equipements.js';
import { compteLimite, droits, niveau } from '../../etat/session.js';
import { site } from '../../etat/site.js';
import { ui } from '../../coque/interface.js';
import { aller } from '../../coque/navigation.js';
import { ouvrir } from '../../ui/fenetres.js';
import { useSecurite } from './securite.js';

const tries = computed(() => [...equipements.value].sort(parAttention));
const eclairages = computed(() => equipements.value.filter((d) => d.type === 'light'));
const horsLigne = computed(() => equipements.value.length - enLigne.value);
const w = computed(() => (totalW.value == null ? '–' : `${nf(totalW.value)} W`));
const kwh = computed(() => (totalKwh.value == null ? '–' : `${nf(totalKwh.value, 2)} kWh`));
const securite = useSecurite();
const scenes = ref(null);
const scenesPermises = computed(() => droits.gerer && !compteLimite.value);
const lignes = computed(() => tries.value.map((d) => [d.name, lieuCourt(d) || '–', etatLong(d)]));
</script>

<template>
  <!-- Supervision, lecture seule -->
  <template v-if="!niveau">
    <Entete :titre="site.name" :sous="`Supervision en lecture seule · ${enLigne} ${plural(enLigne, 'équipement')} en ligne`" />
    <BandesEtat />
    <div class="kpis"><Kpi ico="zap" libelle="Puissance" :valeur="w" :detail="compteur ? typeCompteur(compteur) : 'Équipements suivis'" /><Kpi ico="activity" libelle="Aujourd’hui" :valeur="kwh" :detail="compteur ? 'Compteur principal' : 'Équipements suivis'" /><Kpi ico="shield" libelle="Alarme" :valeur="securite.etat" detail="État du site" /></div>
    <Graphique />
    <Tableau class="espace-haut" :cols="['Équipement', 'Pièce', 'État']" :lignes="lignes" vide="Aucun équipement sur ce site." />
    <BilanSite class="espace-haut" />
    <ApercuSecurite />
  </template>

  <template v-else>
    <div v-if="ui === 'home'" class="home-hero"><div><span class="small">Bienvenue chez vous · {{ site.name }}</span><h1>Votre maison, sous contrôle.</h1><p>Confort, énergie et tranquillité au quotidien.</p><Bouton v-if="scenesPermises" ico="leaf" primaire @click="scenes?.appliquer('eco')">Activer le mode éco</Bouton></div>
      <div class="hero-metric"><template v-if="temperature != null"><strong>{{ nf(temperature) }}°</strong><small>Température intérieure</small></template><template v-else><strong>{{ totalKwh == null ? '–' : nf(totalKwh, 1) }}</strong><small>kWh consommés aujourd’hui</small></template></div></div>
    <Entete v-else :titre="ui === 'business' ? 'Supervision des bâtiments' : 'Tableau de bord'" :sous="`${ui === 'business' ? 'Vue opérationnelle' : 'Supervision intelligente'} · ${site.name}`"><Bouton v-if="droits.administrer" ico="plus" primaire @click="ouvrir('ajouter-equipement')">{{ ui === 'business' ? 'Ajouter un équipement' : 'Ajouter un appareil' }}</Bouton></Entete>
    <BandesEtat />

    <div class="kpis"><Kpi ico="zap" ton="energy" libelle="Puissance actuelle" :valeur="w" :detail="`${kwh} · ${sourceMesure}`" /><Kpi ico="devices" libelle="Équipements" :valeur="`${enLigne}/${equipements.length}`" :detail="`En ligne · ${horsLigne} hors ligne`" />
      <Kpi ico="light" libelle="Éclairages actifs" :valeur="`${eclairages.filter(enMarche).length}/${eclairages.length}`" detail="Commandes locales disponibles" /><Kpi v-if="ui !== 'home'" ico="shield" libelle="Sécurité" :valeur="securite.etat" :detail="securite.acces" /></div>
    <BlocCompteur />

    <template v-if="ui === 'home'">
      <SectionTitre titre="Mes espaces"><button type="button" class="text-btn" @click="aller('rooms')">Tous les espaces</button></SectionTitre>
      <Espaces :limite="4" />
      <div class="dash-grid" :class="{ seul: !scenesPermises }"><ScenesRapides ref="scenes" /><Graphique /></div>
      <SectionTitre titre="Contrôles favoris"><button type="button" class="text-btn" @click="aller('devices')">Tous les appareils</button></SectionTitre>
      <ListeEquipements :liste="tries.slice(0, 3)" vide="Aucun équipement sur ce site." />
    </template>
    <template v-else-if="ui === 'business'">
      <div class="dash-grid"><Graphique /><EtatSites /></div>
      <SectionTitre titre="État des équipements"><button type="button" class="text-btn" @click="aller('devices')">Inventaire complet</button></SectionTitre>
      <TableEquipements v-if="tries.length" :liste="tries.slice(0, 6)" /><div v-else class="panel empty">Aucun équipement sur ce site.</div>
      <div class="dash-grid espace-haut" :class="{ seul: !scenesPermises }"><Evenements /><ScenesRapides ref="scenes" /></div>
    </template>
    <template v-else>
      <div class="dash-grid" :class="{ seul: !scenesPermises }"><Graphique /><ScenesRapides ref="scenes" /></div>
      <SectionTitre titre="Équipements en temps réel"><button type="button" class="text-btn" @click="aller('devices')">Tous les équipements</button></SectionTitre>
      <ListeEquipements :liste="tries.slice(0, 6)" vide="Aucun équipement sur ce site." />
      <Evenements class="espace-haut" />
    </template>
    <BilanSite class="espace-haut" />
    <ApercuSecurite />
  </template>
</template>
