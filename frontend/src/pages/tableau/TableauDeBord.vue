<!-- Tableau de bord (fonctions dashboard et lecture) : une composition par interface, dans l'ordre de la maquette -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Kpi from '../../ui/Kpi.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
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
import { SUPERVISION } from '../../etat/api.js';
import { calTodayText, nf, plural } from '../../commun/outils.js';
import { compteur, equipements } from '../../etat/donnees.js';
import { batimentChoisi, dansBatiment, enMarche, parAttention, puissance, sourceMesure, temperature, totalKwh as kwhSite, totalW as wSite, typeCompteur } from '../../etat/equipements.js';
import { compteLimite, droits, niveau } from '../../etat/session.js';
import { calendrier, site } from '../../etat/site.js';
import { ui } from '../../coque/interface.js';
import { aller } from '../../coque/navigation.js';
import { ouvrir } from '../../ui/fenetres.js';
import { useSecurite } from './securite.js';

// Bâtiment choisi : listes et chiffres des équipements le suivent ; le compteur général mesure tout le site, et le dit
const duLieu = computed(() => equipements.value.filter(dansBatiment));
const enLigne = computed(() => duLieu.value.filter((d) => d.online).length);
const tries = computed(() => [...duLieu.value].sort(parAttention));
const eclairages = computed(() => duLieu.value.filter((d) => d.type === 'light'));
const horsLigne = computed(() => duLieu.value.length - enLigne.value);
const suivis = computed(() => Boolean(batimentChoisi.value) && !compteur.value);
const totalW = computed(() => (suivis.value ? (duLieu.value.length ? duLieu.value.reduce((a, d) => a + (puissance(d) || 0), 0) : null) : wSite.value));
const totalKwh = computed(() => (suivis.value ? (duLieu.value.length ? duLieu.value.reduce((a, d) => a + (d.todayWh || 0), 0) / 1000 : null) : kwhSite.value));
const toutLeSite = computed(() => (batimentChoisi.value && compteur.value ? ' · tout le site' : ''));
const jour = computed(() => calTodayText(calendrier.value)); // jour férié ou période particulière aujourd'hui
const avecJour = (t) => [t, jour.value].filter(Boolean).join(' · ');
const w = computed(() => (totalW.value == null ? '–' : `${nf(totalW.value)} W`));
const kwh = computed(() => (totalKwh.value == null ? '–' : `${nf(totalKwh.value, 2)} kWh`));
const securite = useSecurite();
const scenes = ref(null);
const scenesPermises = computed(() => droits.gerer && !compteLimite.value);
// La supervision montre tous les équipements ; l'espace client, un extrait de la maquette
const extrait = (n) => (SUPERVISION ? tries.value : tries.value.slice(0, n));
</script>

<template>
  <!-- Supervision, lecture seule -->
  <template v-if="!niveau">
    <Entete :titre="site.name" :sous="avecJour(`Supervision en lecture seule · ${enLigne} ${plural(enLigne, 'équipement')} en ligne`)" />
    <BandesEtat />
    <div class="kpis"><Kpi ico="zap" libelle="Puissance" :valeur="w" :detail="compteur ? `${typeCompteur(compteur)}${toutLeSite}` : 'Équipements suivis'" /><Kpi ico="activity" libelle="Aujourd’hui" :valeur="kwh" :detail="compteur ? `Compteur principal${toutLeSite}` : 'Équipements suivis'" /><Kpi ico="shield" libelle="Alarme" :valeur="securite.etat" detail="État du site" /></div>
    <Graphique />
    <SectionTitre titre="Équipements"><button type="button" class="text-btn" @click="aller('devices')">Rechercher et filtrer</button></SectionTitre>
    <ListeEquipements :liste="tries" vide="Aucun équipement sur ce site." />
    <BilanSite class="espace-haut" />
  </template>

  <template v-else>
    <div v-if="ui === 'home'" class="home-hero"><div><span class="small">{{ avecJour(`Bienvenue chez vous · ${site.name}`) }}</span><h1>Votre maison, sous contrôle.</h1><p>Confort, énergie et tranquillité au quotidien.</p><Bouton v-if="scenesPermises" ico="leaf" primaire @click="scenes?.appliquer('eco')">Activer le mode éco</Bouton></div>
      <div class="hero-metric"><template v-if="temperature != null"><strong>{{ nf(temperature) }}°</strong><small>Température intérieure</small></template><template v-else><strong>{{ totalKwh == null ? '–' : nf(totalKwh, 1) }}</strong><small>kWh consommés aujourd’hui</small></template></div></div>
    <Entete v-else :titre="ui === 'business' ? 'Supervision des bâtiments' : 'Tableau de bord'" :sous="avecJour(`${ui === 'business' ? 'Vue opérationnelle' : 'Supervision intelligente'} · ${site.name}`)"><Bouton v-if="droits.administrer" ico="plus" primaire @click="ouvrir('ajouter-equipement')">{{ ui === 'business' ? 'Ajouter un équipement' : 'Ajouter un appareil' }}</Bouton></Entete>
    <BandesEtat />

    <div class="kpis"><Kpi ico="zap" ton="energy" libelle="Puissance actuelle" :valeur="w" :detail="`${kwh} · ${sourceMesure}${toutLeSite}`" /><Kpi ico="devices" libelle="Équipements" :valeur="`${enLigne}/${duLieu.length}`" :detail="`En ligne · ${horsLigne} hors ligne`" />
      <Kpi ico="light" libelle="Éclairages actifs" :valeur="`${eclairages.filter(enMarche).length}/${eclairages.length}`" :detail="SUPERVISION ? 'Lecture seule' : 'Commandes locales disponibles'" /><Kpi v-if="ui !== 'home'" ico="shield" libelle="Sécurité" :valeur="securite.etat" :detail="securite.acces" /></div>
    <BlocCompteur />

    <template v-if="ui === 'home'">
      <SectionTitre titre="Mes espaces"><button type="button" class="text-btn" @click="aller('rooms')">Tous les espaces</button></SectionTitre>
      <Espaces :limite="4" batiment />
      <div class="dash-grid" :class="{ seul: !scenesPermises }"><ScenesRapides ref="scenes" /><Graphique /></div>
      <SectionTitre :titre="SUPERVISION ? 'Équipements' : 'Contrôles favoris'"><button type="button" class="text-btn" @click="aller('devices')">Tous les appareils</button></SectionTitre>
      <ListeEquipements :liste="extrait(3)" vide="Aucun équipement sur ce site." />
    </template>
    <template v-else-if="ui === 'business'">
      <div class="dash-grid"><Graphique /><EtatSites /></div>
      <SectionTitre titre="État des équipements"><button type="button" class="text-btn" @click="aller('devices')">Inventaire complet</button></SectionTitre>
      <TableEquipements v-if="tries.length" :liste="extrait(6)" /><div v-else class="panel empty">Aucun équipement sur ce site.</div>
      <div class="dash-grid espace-haut" :class="{ seul: !scenesPermises }"><Evenements /><ScenesRapides ref="scenes" /></div>
    </template>
    <template v-else>
      <div class="dash-grid" :class="{ seul: !scenesPermises }"><Graphique /><ScenesRapides ref="scenes" /></div>
      <SectionTitre titre="Équipements en temps réel"><button type="button" class="text-btn" @click="aller('devices')">Tous les équipements</button></SectionTitre>
      <ListeEquipements :liste="extrait(6)" vide="Aucun équipement sur ce site." />
      <Evenements class="espace-haut" />
    </template>
    <BilanSite class="espace-haut" />
  </template>
</template>
