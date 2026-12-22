<script setup>
import { computed } from 'vue';
import { S } from '../etat.js';
import BandeauEtat from '../BandeauEtat.vue';
import { SAV, chiffresBilan } from './bilan.js';
import BarreOnglets from '../BarreOnglets.vue';
import { useOnglets } from '../onglets.js';
import { accExporter, accExporterPdf } from '../acces/acces.js';
import CarteBilan from './CarteBilan.vue';
import CarteRapportCourant from './CarteRapportCourant.vue';
import CarteRapportCompteur from './CarteRapportCompteur.vue';
import CarteFacturesSenelec from './CarteFacturesSenelec.vue';
import CarteRapportsProgrammes from './CarteRapportsProgrammes.vue';
import FormExport from './FormExport.vue';

// Une section par onglet ; le dernier onglet ouvert est gardé sur le poste
const ONGLETS = [['bilan', 'Bilan et économies'], ['mesures', 'Export des mesures'], ['courant', 'Qualité du courant'], ['compteur', 'Compteur général'], ['acces', 'Journal du contrôle d\'accès'], ['programmes', 'Rapports programmés']];
const { onglet, choisir } = useOnglets('yax.rapports.onglet', ONGLETS);
const vide = [['Économisé', '–', ''], ['Consommation', '–', ''], ['Hors horaires', '–', ''], ['Jours mesurés', '–', '']];
const cellules = computed(() => (SAV.v ? chiffresBilan(SAV.v) : vide));
</script>

<template>
  <section class="page" id="page-reports" :hidden="S.page !== 'reports'">
    <BandeauEtat :cellules="cellules" etiquette="Chiffres du mois" />
    <BarreOnglets :onglets="ONGLETS" :actif="onglet" prefixe="rap" etiquette="Rapports et exports" @choisir="choisir" />
    <div v-show="onglet === 'bilan'" id="rap-p-bilan" role="tabpanel" aria-labelledby="rap-tab-bilan"><CarteBilan /></div>
    <div v-show="onglet === 'mesures'" id="rap-p-mesures" role="tabpanel" aria-labelledby="rap-tab-mesures"><FormExport /></div>
    <div v-show="onglet === 'courant'" id="rap-p-courant" role="tabpanel" aria-labelledby="rap-tab-courant"><CarteRapportCourant /></div>
    <div v-show="onglet === 'compteur'" id="rap-p-compteur" role="tabpanel" aria-labelledby="rap-tab-compteur"><CarteRapportCompteur /><CarteFacturesSenelec /></div>
    <div v-show="onglet === 'programmes'" id="rap-p-programmes" role="tabpanel" aria-labelledby="rap-tab-programmes"><CarteRapportsProgrammes /></div>
    <div v-show="onglet === 'acces'" id="rap-p-acces" role="tabpanel" aria-labelledby="rap-tab-acces">
    <div class="card narrow">
      <h2>Journal du contrôle d'accès</h2>
      <p class="muted">Tous les passages de la période et la liste des personnes (sans aucune donnée biométrique). Fichier contenant des données personnelles : à conserver en lieu sûr.</p>
      <div class="form-grid">
        <label>Période<select id="acc-exp-days"><option value="7">7 derniers jours</option><option value="30" selected>30 derniers jours</option><option value="90">90 derniers jours</option></select></label>
        <div class="form-actions"><button type="button" class="btn-primary" data-acc="export" @click="accExporter($event.currentTarget)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>Télécharger en Excel</button>
        <button type="button" class="btn-ghost acc-export-pdf" @click="accExporterPdf($event.currentTarget)">Rapport en PDF</button></div>
      </div>
    </div>
    </div>
  </section>
</template>
