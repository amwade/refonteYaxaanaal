<!-- Interventions (cas « interventions » de la maquette) : opérations de maintenance du site affiché -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Pastille from '../../ui/Pastille.vue';
import Tableau from '../../ui/Tableau.vue';
import { useLecture } from '../../etat/lecture.js';
import { avecSite } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { jour, tonIntervention } from './maintenance.js';

const lu = useLecture(() => avecSite('/interventions'), 30000), liste = computed(() => lu.v?.list || []);
const modifier = (x = null) => ouvrir('intervention', { x, statuts: lu.v?.statuses || [] });
</script>

<template>
  <Entete titre="Interventions" sous="Planifiez les opérations de maintenance."><Bouton ico="plus" primaire :disabled="!lu.v" @click="modifier()">Nouvelle intervention</Bouton></Entete>
  <Etat v-if="!lu.v" :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" />
  <Tableau v-else :cols="['Intervention', 'Statut', 'Date']" titre="Interventions" :nombre="liste.length" vide="Aucune intervention prévue sur ce site.">
    <tr v-for="x in liste" :key="x.id"><td class="texte"><button type="button" class="nom-lien" @click="modifier(x)">{{ x.title }}</button><span v-if="x.deviceName || x.note" class="small adm-detail">{{ [x.deviceName, x.note].filter(Boolean).join(' · ') }}</span></td><td><Pastille :ton="tonIntervention(x.status)">{{ x.statusLabel }}</Pastille></td><td>{{ jour(x.date) }}</td></tr>
  </Tableau>
</template>
