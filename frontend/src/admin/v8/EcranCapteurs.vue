<!-- Domotique › Capteurs (reference/index.html, page sensors) : mesures et état de chaque capteur, fiche par « Détails » -->
<script setup>
import { computed } from 'vue';
import { S } from '../etat.js';
import { can } from '../../commun/session.js';
import { senValues, senWhen } from '../../commun/outils.js';
import { habillage } from '../../commun/habillage.js';
import { openModal } from '../ui.js';
import { SEN } from '../energie/releves.js';
import EnteteV8 from './EnteteV8.vue';
import IconeV8 from './IconeV8.vue';
import { auSite, lieu, ordreLieu, pastilleCapteur } from './donnees.js';
import { ouvrirFiche } from './fiches.js';
import { nav } from './nav.js';

const ui = computed(() => habillage.ui);
const actif = computed(() => S.page === 'devices' && nav.sous === 'sensors');
const capteurs = computed(() => SEN.list.filter(auSite).sort(ordreLieu));
const icone = (s) => (s.kind === 'motion' ? 'motion' : 'temp');
const ligne = (s) => [s.kindLabel, lieu(s)].filter(Boolean).join(' · ');
const pastille = pastilleCapteur;
</script>

<template>
  <section class="page x-ecran" :class="ui" :hidden="!actif" aria-label="Capteurs">
    <EnteteV8 titre="Capteurs" phrase="Mesures et disponibilité des capteurs.">
      <button v-if="can('admin')" type="button" class="x-btn x-primary" @click="openModal('sensor')"><IconeV8 n="plus" :s="16" />Ajouter un capteur</button>
    </EnteteV8>
    <p v-if="SEN.err" class="x-panel x-error" role="alert">Capteurs : {{ SEN.err }}</p>
    <div v-if="!capteurs.length" class="x-panel x-empty">Aucun capteur sur ce site. Un capteur Bluetooth s'associe d'abord à un module, depuis l'interface web du module.</div>
    <div v-else-if="ui === 'business'" class="x-panel x-table-wrap"><table>
      <thead><tr><th>Capteur</th><th>Type</th><th>Espace</th><th>État</th><th>Mesures</th><th>Action</th></tr></thead>
      <tbody><tr v-for="s in capteurs" :key="s.id">
        <td><div class="x-cell-flex"><span class="x-device-logo"><IconeV8 :n="icone(s)" :s="17" /></span><b>{{ s.name }}</b></div></td>
        <td>{{ s.kindLabel }}</td>
        <td>{{ lieu(s) || '–' }}</td>
        <td><span class="x-pill" :class="pastille(s)[0]"><span class="x-dot" :class="{ off: pastille(s)[0] !== 'good' }"></span>{{ pastille(s)[1] }}</span></td>
        <td class="num">{{ senValues(s) }}<span v-if="s.heardAt" class="x-small x-block">dernière mesure {{ senWhen(s.heardAt) }}</span></td>
        <td><button type="button" class="x-text-btn" :aria-label="`Détails de ${s.name}`" @click="ouvrirFiche('v8sen', s.id)">Détails</button></td>
      </tr></tbody>
    </table></div>
    <div v-else class="x-devices-grid">
      <div v-for="s in capteurs" :key="s.id" class="x-panel x-device" :class="{ on: s.state === 'ok' }">
        <div class="x-device-top"><div class="x-device-logo"><IconeV8 :n="icone(s)" :s="23" /></div><span class="x-pill" :class="pastille(s)[0]">{{ pastille(s)[1] }}</span></div>
        <div><strong>{{ s.name }}</strong><div class="x-brand-line">{{ ligne(s) }}</div></div>
        <div class="x-device-footer">
          <span class="x-state-label num">{{ senValues(s) }}</span>
          <button type="button" class="x-text-btn" :aria-label="`Détails de ${s.name}`" @click="ouvrirFiche('v8sen', s.id)">Détails</button>
        </div>
      </div>
    </div>
  </section>
</template>
