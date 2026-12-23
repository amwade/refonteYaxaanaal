<!-- Pointage (cas « attendance » de la maquette), gestionnaire et administrateur. Dessous : horaires et export du mois. -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import { telecharger } from '../../etat/api.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { isoJour, usePointage } from './pointage.js';
import PeriodePointage from './PeriodePointage.vue';
import TablePointage from './TablePointage.vue';

const p = usePointage(), occupe = ref(false);
const ym = computed(() => (p.c.vue === 'jour' ? p.c.date.slice(0, 7) : p.c.mois));
const long = (d, o) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', o);
const nomMois = computed(() => (ym.value ? long(`${ym.value}-01`, { month: 'long', year: 'numeric' }) : ''));
const sous = computed(() => `Synthèse de présence · ${p.c.vue === 'mois' ? nomMois.value : p.c.date === isoJour() ? "aujourd'hui" : p.c.date ? long(p.c.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}`);
async function exporter() {
  occupe.value = true;
  try { await telecharger('/access/attendance/export.xlsx', { corps: { ym: ym.value }, defaut: 'yaxaanaal-pointage.xlsx' }); } catch (e) { toast(e.message); } finally { occupe.value = false; }
}
</script>

<template>
  <Entete titre="Pointage" :sous="sous"><PeriodePointage :c="p.c" /></Entete>
  <TablePointage :p="p" corriger />
  <Panneau class="espace-haut"><LigneReglage titre="Horaires de pointage" texte="Tolérance de retard, et horaires propres à un service. Sinon, chacun suit les horaires du site."><Bouton ico="clock" @click="ouvrir('horaires-pointage')">Régler les horaires</Bouton></LigneReglage>
    <LigneReglage titre="Export du mois" :texte="`Récapitulatif et détail de ${nomMois}, au format Excel.`"><Bouton ico="download" :occupe="occupe" :disabled="!ym" @click="exporter">Exporter en Excel</Bouton></LigneReglage></Panneau>
</template>
