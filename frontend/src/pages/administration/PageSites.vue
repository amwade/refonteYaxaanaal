<!-- Sites et bâtiments (cas « sites » de la maquette). Sous ses blocs : les sites de cette passerelle à régler, puis le suivi des autres
     passerelles quand celle-ci est la console centrale. Un compte réservé aux autres passerelles ne voit que cette page. -->
<script setup>
import { computed } from 'vue';
import EtatSites from '../../blocs/EtatSites.vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { cameras, capteurs, centrales, equipements } from '../../etat/donnees.js';
import { batimentDe, pieceDe } from '../../etat/equipements.js';
import { compteDistant, droits } from '../../etat/session.js';
import { ouvrir } from '../../ui/fenetres.js';
import SitesLocaux from './SitesLocaux.vue';
import SuiviPasserelles from './SuiviPasserelles.vue';

// Un bâtiment par ligne, d'après le lieu des appareils ; l'étage n'est enregistré nulle part : les capteurs prennent sa colonne
const batiments = computed(() => {
  const m = new Map();
  const compter = (liste, quoi) => liste.forEach((x) => {
    const nom = batimentDe(x), b = m.get(nom) || { nom, capteurs: 0, appareils: 0, pieces: new Set() };
    b[quoi]++; if (pieceDe(x)) b.pieces.add(pieceDe(x)); m.set(nom, b);
  });
  compter(capteurs.value, 'capteurs');
  [equipements, cameras, centrales].forEach((l) => compter(l.value, 'appareils'));
  return [...m.values()].sort((a, b) => !a.nom - !b.nom || a.nom.localeCompare(b.nom, 'fr', { numeric: true })).map((b) => [b.nom || 'Sans bâtiment', b.capteurs, b.pieces.size, b.appareils]);
});
</script>

<template>
  <Entete titre="Sites et bâtiments" sous="Consultez les sites et leurs passerelles."><Bouton v-if="droits.gerer && !compteDistant" ico="settings" @click="ouvrir('parametres-site')">Paramétrer le site</Bouton></Entete>
  <EtatSites />
  <template v-if="!compteDistant">
    <SectionTitre titre="Organisation du site sélectionné" />
    <Tableau titre="Bâtiments du site" :cols="['Bâtiment', 'Capteurs', 'Espaces', 'Appareils']" :lignes="batiments" vide="Aucun appareil sur ce site." />
    <SitesLocaux v-if="droits.gerer" />
  </template>
  <SuiviPasserelles v-if="droits.operer" />
</template>
