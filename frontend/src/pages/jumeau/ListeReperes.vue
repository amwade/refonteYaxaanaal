<!-- Équipements de la pièce, le même panneau pour toutes : numéro du repère, état relevé, interrupteur ; choisir un nom recadre la vue et ouvre la fiche -->
<script setup>
import { computed } from 'vue';
import Ico from '../../ui/Ico.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import FicheRepere from './FicheRepere.vue';
import { hhmm } from '../../commun/outils.js';
import { S, compteur } from '../../etat/donnees.js';
import { compteurW, heureMesure, watts } from '../../etat/equipements.js';
import { basculer } from '../../etat/relais.js';

const p = defineProps({ reperes: { type: Array, required: true }, choisi: { type: String, default: '' } });
defineEmits(['choisir']);
const suivis = computed(() => p.reperes.filter((x) => x.d)), mesures = computed(() => suivis.value.filter((x) => x.w != null));
const ligne = (x) => [x.etat, x.w != null && watts(x.w), !x.d && x.mesures[0]?.[1]].filter(Boolean).join(' · ');
</script>

<template>
  <p v-if="S.gw === 'down'" class="warn small" role="status">Passerelle injoignable. {{ S.recuA ? `Derniers états reçus à ${hhmm(S.recuA)}, non confirmés.` : 'Aucun état reçu.' }}</p>
  <div v-if="reperes.length" class="jumeau-liste">
    <div v-for="x in reperes" :key="x.id" class="jumeau-ligne" :class="{ choisi: x.id === choisi }" :data-id="x.id">
      <div class="jumeau-tete"><button type="button" class="jumeau-choix" :aria-expanded="x.id === choisi" @click="$emit('choisir', x.id)"><span class="jumeau-num" :class="x.on ? 'good' : x.ton === 'good' ? '' : x.ton">{{ x.num }}</span><span class="jumeau-texte"><b>{{ x.nom }}<Ico v-if="x.d?.guarded" n="lock" :s="13" aria-label="Protégé contre les arrêts" role="img" /></b><small :class="['warn', 'bad'].includes(x.ton) ? x.ton : ''">{{ ligne(x) }}</small></span></button>
        <Interrupteur v-if="x.d?.relay" :actif="x.on === true" :libelle="x.nom" :disabled="x.on === null" :occupe="x.attente" @basculer="basculer({ kind: 'dev', id: x.d.id, sub: x.d.channel, on: x.on === true, label: x.d.name })" /></div>
      <div v-if="x.id === choisi || $slots.edition" class="jumeau-detail"><FicheRepere v-if="x.id === choisi" :x="x"><slot name="fiche" :x="x" /></FicheRepere><slot name="edition" :x="x" /></div></div></div>
  <div v-else class="empty"><slot name="vide">Aucun équipement sur cette pièce.</slot></div>
  <dl v-if="suivis.length" class="jumeau-total"><div><dt>Puissance de ces équipements</dt><dd>{{ mesures.length ? watts(mesures.reduce((a, x) => a + x.w, 0)) : 'Indisponible' }}<small v-if="mesures.length < suivis.length">{{ mesures.length }} mesuré{{ mesures.length > 1 ? 's' : '' }} sur {{ suivis.length }}</small></dd></div>
    <div v-if="compteurW != null"><dt>Compteur principal du site</dt><dd>{{ watts(compteurW) }}<small>{{ heureMesure(compteur) || 'ces équipements y sont déjà comptés' }}</small></dd></div></dl>
</template>
