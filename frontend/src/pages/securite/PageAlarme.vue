<!-- Alarme intrusion (cas « intrusion » de la maquette) : centrale, zones, événements. Dessous : sorties, périphériques, caméras liées aux
     zones, intrusions en images, centrales enregistrées. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Evenements from '../../blocs/Evenements.vue';
import { SUPERVISION } from '../../etat/api.js';
import { S, centrales, rafraichirCentrales } from '../../etat/donnees.js';
import { useSondage } from '../../etat/lecture.js';
import { compteLimite, droits } from '../../etat/session.js';
import { site } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { retirerCentrale } from './alarme.js';
import Centrale from './Centrale.vue';
import Intrusions from './Intrusions.vue';
import SortiesAlarme from './SortiesAlarme.vue';
import Zones from './Zones.vue';

useSondage(rafraichirCentrales, 2000, { immediat: false });
const ids = computed(() => new Set([...centrales.value.map((a) => a.id), 'intrusions']));
const fiche = (a) => [a.room, [a.manufacturer, a.model].filter(Boolean).join(' '), a.host && `${a.host}${a.port ? `:${a.port}` : ''}`, a.boxName && `boîtier ${a.boxName}`, a.firmware && `version ${a.firmware}`].filter(Boolean).join(' · ');
</script>

<template>
  <Entete titre="Alarme intrusion" :sous="`Zones et protection · ${site.name}`" />
  <Etat v-if="!S.lu" :charge="S.gw !== 'down'" :erreur="S.gw === 'down' ? 'La passerelle ne répond pas. Nouvel essai automatique toutes les 5 secondes.' : ''" attente="Lecture des centrales…" />
  <template v-else>
    <Panneau v-if="!centrales.length" titre="Centrale d’alarme"><LigneReglage titre="État du système" texte="Aucune centrale sur ce site."><Bouton v-if="droits.administrer" ico="plus" primaire @click="ouvrir('ajouter-centrale')">Ajouter une centrale</Bouton></LigneReglage></Panneau>
    <div v-else class="pile"><Centrale v-for="a in centrales" :key="a.id" :a="a" :seule="centrales.length === 1" /></div>
    <Zones />
    <template v-if="droits.operer"><SectionTitre titre="Événements" /><Evenements :filtre="(e) => ids.has(e.deviceId)" /></template>
    <SortiesAlarme />
    <Intrusions v-if="droits.gerer && !compteLimite" />
    <template v-if="!SUPERVISION && centrales.length && (droits.gerer || droits.administrer)">
      <SectionTitre titre="Centrales enregistrées"><Bouton v-if="droits.administrer" ico="plus" @click="ouvrir('ajouter-centrale')">Ajouter une centrale</Bouton></SectionTitre>
      <Panneau><LigneReglage v-for="a in centrales" :key="a.id" :titre="a.name" :texte="fiche(a)"><span v-if="droits.administrer" class="rang"><Bouton v-if="a.webUrl" ico="external" :href="a.webUrl" target="_blank" rel="noopener noreferrer">Interface de la centrale</Bouton><Bouton ico="trash" danger @click="retirerCentrale(a)">Retirer</Bouton></span></LigneReglage></Panneau>
    </template>
  </template>
</template>
