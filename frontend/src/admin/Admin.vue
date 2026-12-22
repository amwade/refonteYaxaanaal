<!-- Back-office : menu, en-tête, pages (une seule affichée) et fenêtres -->
<script setup>
import { computed, onMounted, ref } from 'vue';
import { message, session, suivreActivite } from '../commun/session.js';
import { surveiller } from '../commun/fenetres.js';
import { brancher } from '../commun/relais.js';
import FenRelais from '../commun/FenRelais.vue';
import { sessionLost } from './api.js';
import { S, coquille, demarrer, go, refresh } from './etat.js';
import { demanderFermeture, fenetre } from './ui.js';
import CoqueActuelle from './v8/CoqueActuelle.vue';
import CoqueV8 from './v8/CoqueV8.vue';
import TableauBordV8 from './v8/TableauBordV8.vue';
import EcranEspaces from './v8/EcranEspaces.vue';
import EcranSites from './v8/EcranSites.vue';
import EcranEquipements from './v8/EcranEquipements.vue';
import EcranCapteurs from './v8/EcranCapteurs.vue';
import EcranHoraires from './v8/EcranHoraires.vue';
import FenFicheV8 from './v8/FenFicheV8.vue';
import FenNouveauPlanning from './v8/FenNouveauPlanning.vue';
import { habillage } from '../commun/habillage.js';
import Feuille from './coquille/Feuille.vue';
import { closeMePop, closeSheet, installer, menu } from './coquille/chrome.js';
import PageApercu from './apercu/PageApercu.vue';
import PageEnergie from './energie/PageEnergie.vue';
import FenModule from './energie/FenModule.vue';
import FenLien from './energie/FenLien.vue';
import FenCompteur from './energie/FenCompteur.vue';
import FenAbonnement from './energie/FenAbonnement.vue';
import FenAnomalieIgnorer from './energie/FenAnomalieIgnorer.vue';
import FenAnomalieReglages from './energie/FenAnomalieReglages.vue';
import FenArret from './energie/FenArret.vue';
import FenPlanning from './energie/FenPlanning.vue';
import FenEquipement from './energie/FenEquipement.vue';
import FenCapteur from './energie/FenCapteur.vue';
import FenCapteurFiche from './energie/FenCapteurFiche.vue';
import { SEN } from './energie/releves.js';
import PageCameras from './cameras/PageCameras.vue';
import FenCamera from './cameras/FenCamera.vue';
import FenBoitier from './cameras/FenBoitier.vue';
import FenCameraFiche from './cameras/FenCameraFiche.vue';
import FenCameraImage from './cameras/FenCameraImage.vue';
import FenCameraControle from './cameras/FenCameraControle.vue';
import PageAlarme from './alarme/PageAlarme.vue';
import FenCode from './alarme/FenCode.vue';
import FenCentrale from './alarme/FenCentrale.vue';
import PageAcces from './acces/PageAcces.vue';
import FenPersonne from './acces/FenPersonne.vue';
import FenTerminal from './acces/FenTerminal.vue';
import FenPointage from './acces/FenPointage.vue';
import FenHoraires from './acces/FenHoraires.vue';
import { accInit, accRelire } from './acces/acces.js';
import PageScenarios from './scenarios/PageScenarios.vue';
import FenScenario from './scenarios/FenScenario.vue';
import PageRapports from './rapports/PageRapports.vue';
import { loadSavSummary } from './rapports/bilan.js';
import PageParametres from './parametres/PageParametres.vue';
import FenPeriode from './parametres/FenPeriode.vue';
import FenSiteLocal from './parametres/FenSiteLocal.vue';
import FenRattacher from './parametres/FenRattacher.vue';
import PageAlertes from './alertes/PageAlertes.vue';
import FenDestinataire from './alertes/FenDestinataire.vue';
import PageComptes from './comptes/PageComptes.vue';
import FenGestion from './comptes/FenGestion.vue';
import FenInternet from './comptes/FenInternet.vue';
import FenMonCompte from './comptes/FenMonCompte.vue';
import FenDoubleAuth from './comptes/FenDoubleAuth.vue';
import FenSupport from './comptes/FenSupport.vue';
import PageSites from './sites/PageSites.vue';
import FenSite from './sites/FenSite.vue';
import FenCle from './sites/FenCle.vue';
import FenRattachement from './sites/FenRattachement.vue';
import FenRenommer from './sites/FenRenommer.vue';
import FenSitesPermis from './sites/FenSitesPermis.vue';
import { ST } from './sites/sites.js';
import PageSauvegarde from './sauvegarde/PageSauvegarde.vue';
import FenSauvegarde from './sauvegarde/FenSauvegarde.vue';

const fond = ref(null);
// Bâtiments et pièces déjà saisis, proposés dans les fenêtres
const uniques = (xs) => [...new Set(xs.map((x) => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
const batiments = computed(() => uniques([...S.devices.map((d) => d.building), ...SEN.list.map((s) => s.building)]));
const pieces = computed(() => uniques([...S.devices.map((d) => d.room), ...S.cameras.map((c) => c.room), ...SEN.list.map((s) => s.room)]));

onMounted(() => {
  session.control = true;
  coquille.fermer = () => { ST.menu = false; closeSheet(false); closeMePop(false); };
  installer();
  surveiller(fond.value);
  brancher({ rafraichir: (kind) => (kind === 'door' ? accRelire() : refresh(true)), perdu: sessionLost });
  suivreActivite();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fenetre.nom) demanderFermeture('echap'); });
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));
  demarrer({ comptes: { sessionLost }, acces: { accInit }, economies: { loadSavSummary } });
});
</script>

<template>
  <component :is="habillage.actif ? CoqueV8 : CoqueActuelle">
      <template v-if="habillage.actif">
        <TableauBordV8 /><EcranEspaces /><EcranSites /><EcranEquipements /><EcranCapteurs /><EcranHoraires />
      </template>
      <PageApercu />
      <PageEnergie />
      <PageCameras />
      <PageAlarme />
      <PageAcces />
      <PageRapports />
      <PageParametres />
      <PageScenarios />
      <PageAlertes />
      <PageComptes />
      <PageSites />
      <PageSauvegarde />
  </component>

  <div class="me-pop" id="me-pop" role="dialog" aria-label="Mon compte" :hidden="!menu.compte"><div class="slot" id="p-me"></div></div>
  <Feuille />

  <div class="modal-bg" id="modal-bg" ref="fond" :hidden="!fenetre.nom" @click.self="demanderFermeture('fond')">
    <FenModule />
    <FenLien />
    <FenCompteur />
    <FenAbonnement />
    <FenAnomalieIgnorer />
    <FenAnomalieReglages />
    <FenCamera />
    <FenBoitier />
    <FenDestinataire />
    <FenScenario />
    <FenCapteur />
    <FenCapteurFiche />
    <FenCameraFiche />
    <FenCameraImage /><FenCameraControle />
    <FenCentrale />
    <FenRelais />
    <FenCode />
    <FenPersonne />
    <FenTerminal />
    <FenPointage />
    <FenHoraires />
    <FenArret />
    <FenPlanning />
    <FenPeriode />
    <FenEquipement />
    <template v-if="habillage.actif"><FenFicheV8 /><FenNouveauPlanning /></template>
    <FenSite />
    <FenCle />
    <FenRattachement />
    <FenRenommer />
    <FenSitesPermis />
    <FenSiteLocal />
    <FenRattacher />
    <FenGestion />
    <FenInternet />
    <FenSauvegarde />
    <FenMonCompte />
    <FenDoubleAuth />
    <FenSupport />
  </div>
  <div class="toast" id="toast" role="status" :hidden="!message.visible">{{ message.texte }}</div>
  <datalist id="dl-buildings"><option v-for="x in batiments" :key="x" :value="x" /></datalist>
  <datalist id="dl-rooms"><option v-for="x in pieces" :key="x" :value="x" /></datalist>
  <div class="rail-tip" aria-hidden="true" :hidden="!menu.bulle" :style="{ top: menu.bulle?.top, left: menu.bulle?.left }">{{ menu.bulle?.texte }}</div>
</template>
