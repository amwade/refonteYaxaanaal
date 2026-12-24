<!-- Zones surveillées : les trois colonnes de la maquette, puis la pile et le contournement -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { alarmMatches, nf, zoneState } from '../../commun/outils.js';
import { centrales } from '../../etat/donnees.js';
import { droits } from '../../etat/session.js';
import { commandable, contourner, prete } from './alarme.js';

const TON = { alarm: 'bad', bad: 'bad', warn: 'warn', act: 'warn' };
const recherche = ref('');
const toutes = computed(() => centrales.value.flatMap((a) => a.zones.map((z) => ({ a, z }))));
const lignes = computed(() => { const q = recherche.value.trim().toLowerCase(); return toutes.value.filter(({ a, z }) => alarmMatches(a, z, q)); });
const agir = computed(() => centrales.value.some((a) => commandable(a, droits)));
const cols = computed(() => ['Zone', 'Détecteur', 'État', { t: 'Pile', droite: true }, ...(agir.value ? [{ t: 'Action', cache: true }] : [])]);
const sous = (a, z) => [centrales.value.length > 1 && a.name, a.subsystems.length > 1 && z.subsystemName, z.zoneTypeLabel, z.stayAway && 'ignorée en partiel'].filter(Boolean).join(' · ');
const vide = computed(() => (toutes.value.length ? 'Aucune zone ne correspond à la recherche.' : !centrales.value.length ? 'Aucune centrale sur ce site.' : centrales.value.every((a) => a.restricted) ? 'Zones non autorisées depuis Internet.' : 'Aucune zone lue sur la centrale.'));
</script>

<template>
  <SectionTitre titre="Zones"><input v-if="toutes.length > 8" v-model="recherche" class="champ sec-cherche" type="search" placeholder="Rechercher une zone…" aria-label="Rechercher une zone"></SectionTitre>
  <Tableau titre="Zones surveillées" :cols="cols" :nombre="lignes.length" :vide="vide"><tr v-for="{ a, z } in lignes" :key="`${a.id}-${z.id}`">
    <td class="sec-nom">{{ z.name }} <span v-if="z.bypassed" class="pill warn">Contournée</span><small v-if="sous(a, z)" class="small sec-sous">{{ sous(a, z) }}</small></td><td>{{ z.detectorLabel }}</td><td :class="TON[zoneState(z)[0]]">{{ zoneState(z)[1] }}</td>
    <td class="droite" :class="{ warn: z.lowBattery }">{{ z.battery != null ? `${nf(z.battery)} %${z.lowBattery ? ' · faible' : ''}` : '–' }}</td>
    <td v-if="agir" class="droite"><Bouton v-if="commandable(a, droits)" :disabled="!prete(a)" :aria-label="`${z.bypassed ? 'Rétablir' : 'Contourner'} la zone ${z.name}`" @click="contourner(a, z)">{{ z.bypassed ? 'Rétablir' : 'Contourner' }}</Bouton></td></tr></Tableau>
</template>
