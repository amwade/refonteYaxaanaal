<!-- Équipements en tableau (fonction deviceTable) : Control Center et pages de maintenance. Contenu : lignes ajoutées à la suite (capteurs) -->
<script setup>
import { computed } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Ico from '../ui/Ico.vue';
import Interrupteur from '../ui/Interrupteur.vue';
import Pastille from '../ui/Pastille.vue';
import { SUPERVISION } from '../etat/api.js';
import { depuisCourt, enMarche, etatCourt, etatLong, iconeEquipement, lieuCourt, marque, protocole, puissance, watts } from '../etat/equipements.js';
import { basculer, cleRelais, enCours } from '../etat/relais.js';
import { droits } from '../etat/session.js';
import { ouvrir } from '../ui/fenetres.js';

const p = defineProps({ liste: { type: Array, required: true }, action: { type: String, default: '' } }); // action « fiche » : un bouton Détails à la place de l'interrupteur
const cols = computed(() => ['Équipement', SUPERVISION ? 'Type / modèle' : 'Marque / protocole', 'Espace', 'État', 'Puissance', ...(droits.operer || p.action ? ['Action'] : [])]);
// Comme la maquette : vert dès que l'équipement répond, même à l'arrêt ; orange hors ligne ou hors horaires
const ton = (d) => (d.online ? etatCourt(d).ton || 'good' : etatCourt(d).ton);
const occupe = (d) => enCours.has(cleRelais('dev', d.id, d.channel));
</script>

<template>
  <div class="panel table-wrap"><table>
    <thead><tr><th v-for="c in cols" :key="c" scope="col">{{ c }}</th></tr></thead>
    <tbody><tr v-for="d in liste" :key="d.id"><td><div class="cell-flex"><span class="device-logo"><Ico :n="iconeEquipement(d)" :s="17" /></span><b><button type="button" class="nom-lien" @click="ouvrir('equipement', { id: d.id })">{{ d.name }}</button></b></div></td>
      <td><template v-if="SUPERVISION">{{ d.typeLabel }}<br><span class="small">{{ d.modelLabel || '' }}</span></template><template v-else>{{ marque(d) }}<br><span class="small">{{ protocole(d) }}</span></template></td>
      <td>{{ lieuCourt(d) || '–' }}</td><td><Pastille :ton="ton(d)" point :title="etatLong(d)">{{ etatCourt(d).texte }}</Pastille><template v-if="depuisCourt(d)"><br><span class="small">{{ depuisCourt(d) }}</span></template></td><td>{{ d.online ? watts(puissance(d)) : '–' }}</td>
      <td v-if="cols.length > 5"><Bouton v-if="action === 'fiche'" ico="settings" @click="ouvrir('equipement', { id: d.id })">Détails</Bouton><Interrupteur v-else-if="d.relay" :actif="enMarche(d)" :libelle="d.name" :disabled="!d.online" :occupe="occupe(d)" @basculer="basculer({ kind: 'dev', id: d.id, sub: d.channel, on: enMarche(d), label: d.name })" /><template v-else>–</template></td></tr><slot /></tbody>
  </table></div>
</template>
