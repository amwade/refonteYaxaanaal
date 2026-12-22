<script setup>
import { computed, onMounted, onUnmounted, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import { S } from '../etat.js';
import { openModal } from '../ui.js';
import { lsMulti, lsOf, lsSites, trimmed } from '../parametres/sites-locaux.js';
import Lieux from './Lieux.vue';
import FicheEquipement from './FicheEquipement.vue';
import SectionCapteurs from './SectionCapteurs.vue';
import CourantCarte from './CourantCarte.vue';
import CarteCompteur from './CarteCompteur.vue';
import Redemarrage from './Redemarrage.vue';
import { resume, visibles } from './lieux.js';
import BarreOnglets from '../BarreOnglets.vue';
import { useOnglets } from '../onglets.js';
import PageAnomalies from './PageAnomalies.vue';
import PageGroupe from './PageGroupe.vue';
import { chargerGroupe } from './groupe.js';
import { ANOM, chargerAnomalies, nbOuvertes } from './anomalies.js';

// Équipements et capteurs | Anomalies : le dernier onglet ouvert est gardé sur le poste
const { onglet, choisir } = useOnglets('yax.energie.onglet', [['equipements', 'Équipements et capteurs'], ['anomalies', 'Anomalies'], ['groupe', 'Groupe électrogène']]);
const onglets = computed(() => [['equipements', 'Équipements et capteurs'], ['anomalies', ANOM.data && nbOuvertes() ? `Anomalies (${nbOuvertes()})` : 'Anomalies'], ['groupe', 'Groupe électrogène']]);
let minuterie = null;
onMounted(() => { minuterie = setInterval(() => { if (S.page === 'devices' && !document.hidden) chargerAnomalies(); }, 60000); });
onUnmounted(() => clearInterval(minuterie));
watch(() => S.page, (p) => { if (p === 'devices') chargerAnomalies(); }, { immediate: true });
watch(() => [S.page, onglet.value], ([p, o]) => { if (p === 'devices' && o === 'groupe') chargerGroupe(); }, { immediate: true });
// « Voir l'équipement » : retour à l'onglet des équipements, fiche amenée à l'écran
function voir(a) {
  choisir('equipements');
  setTimeout(() => document.getElementById(`card-${a.target}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
}

const multi = computed(() => lsMulti());
// sans aucun lieu renseigné et avec un seul site : liste simple
const simple = computed(() => !multi.value && !S.devices.some((d) => trimmed(d.building) || trimmed(d.room)));
const sites = computed(() => lsSites().map((st) => ({ st, list: S.devices.filter((d) => lsOf(d) === st.id) })).filter((x) => x.list.length));
</script>

<template>
  <section class="page" id="page-devices" :hidden="S.page !== 'devices'">
    <p class="muted small">Modules de mesure et relais : allumer, éteindre, programmer l'arrêt, modifier ou retirer. Les courbes de consommation sont sur la supervision.</p>
    <BarreOnglets :onglets="onglets" :actif="onglet" prefixe="en" etiquette="Domotique et énergie" @choisir="choisir" />
    <div v-show="onglet === 'anomalies'" id="en-p-anomalies" role="tabpanel" aria-labelledby="en-tab-anomalies"><PageAnomalies @voir="voir" /></div>
    <div v-show="onglet === 'groupe'" id="en-p-groupe" role="tabpanel" aria-labelledby="en-tab-groupe"><PageGroupe /></div>
    <div v-show="onglet === 'equipements'" id="en-p-equipements" role="tabpanel" aria-labelledby="en-tab-equipements">
    <CarteCompteur />
    <div class="dev-groups" id="dev-grid">
      <div v-if="simple" class="dev-grid">
        <FicheEquipement v-for="d in S.devices" :key="d.id" :d="d" />
        <button type="button" class="add-card" data-open="add" @click="openModal('add')"><span class="dev-ic"><Icone n="plus" /></span><b>Ajouter un module</b><span class="t">Gen2, Gen3 ou Gen4, sur le réseau de la passerelle ou par Internet.</span></button>
      </div>
      <template v-else>
        <template v-if="multi">
          <section v-for="x in sites" :key="x.st.id" class="dev-site" :data-ids="x.list.map((d) => d.id).join(' ')" :aria-label="x.st.name" :hidden="!visibles(x.list).length">
            <div class="place-h"><h2><Icone n="site" /><span>{{ x.st.name }}</span></h2><span class="muted small num" data-g-sum>{{ resume(visibles(x.list)) }}</span></div>
            <Lieux :list="x.list" hb="h3" hr="h4" />
          </section>
        </template>
        <Lieux v-else :list="S.devices" hb="h2" hr="h3" />
        <div class="dev-grid"><button type="button" class="add-card" data-open="add" @click="openModal('add')"><span class="dev-ic"><Icone n="plus" /></span><b>Ajouter un module</b><span class="t">Gen2, Gen3 ou Gen4, sur le réseau de la passerelle ou par Internet.</span></button></div>
      </template>
    </div>
    <SectionCapteurs />
    <CourantCarte><Redemarrage /></CourantCarte>
    </div>
  </section>
</template>
