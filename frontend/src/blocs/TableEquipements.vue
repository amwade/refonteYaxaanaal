<!-- Équipements en tableau (fonction deviceTable) : Control Center et pages de maintenance. Contenu : lignes ajoutées à la suite (capteurs) -->
<script setup>
import { computed } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Ico from '../ui/Ico.vue';
import Interrupteur from '../ui/Interrupteur.vue';
import Pastille from '../ui/Pastille.vue';
import { SUPERVISION } from '../etat/api.js';
import { depuisCourt, enMarche, etatCourt, etatLong, iconeEquipement, lieuCourt, protocole, puissance, watts } from '../etat/equipements.js';
import { basculer, cleRelais, enCours } from '../etat/relais.js';
import { ouvrir } from '../ui/fenetres.js';

defineProps({ liste: { type: Array, required: true }, action: { type: String, default: '' } }); // action « fiche » : un bouton Détails à la place de l'interrupteur
const cols = computed(() => ['Équipement', SUPERVISION ? 'Type / modèle' : 'Type / protocole', 'Espace', 'État', 'Puissance', SUPERVISION ? 'Interrupteur' : 'Action']);
const occupe = (d) => enCours.has(cleRelais('dev', d.id, d.channel));
</script>

<template>
  <div class="panel table-wrap" :class="{ 'entier table-temoins': SUPERVISION }"><table>
    <thead><tr><th v-for="c in cols" :key="c" scope="col">{{ c }}</th></tr></thead>
    <tbody><tr v-for="d in liste" :key="d.id"><td><div class="cell-flex"><span class="device-logo"><Ico :n="iconeEquipement(d)" :s="17" /></span><b><button type="button" class="nom-lien" @click="ouvrir('equipement', { id: d.id })">{{ d.name }}</button><span v-if="SUPERVISION && lieuCourt(d)" class="small lieu-tel">{{ lieuCourt(d) }}</span></b></div></td>
      <td><template v-if="SUPERVISION">{{ d.typeLabel }}<br><span class="small">{{ d.modelLabel || '' }}</span></template><template v-else>{{ d.typeLabel }}<br><span class="small">{{ protocole(d) }}</span></template></td>
      <td>{{ lieuCourt(d) || '–' }}</td><td><Pastille :ton="etatCourt(d).ton" point :title="etatLong(d)">{{ etatCourt(d).texte }}</Pastille><template v-if="depuisCourt(d)"><br><span class="small">{{ depuisCourt(d) }}</span></template><span v-if="SUPERVISION && d.online" class="small lieu-tel">{{ watts(puissance(d)) }}</span></td><td>{{ d.online ? watts(puissance(d)) : '–' }}</td>
      <td><Bouton v-if="action === 'fiche'" ico="settings" @click="ouvrir('equipement', { id: d.id })">Détails</Bouton><Interrupteur v-else-if="d.relay" :actif="enMarche(d)" :libelle="d.name" :disabled="!d.online" :occupe="occupe(d)" @basculer="basculer({ kind: 'dev', id: d.id, sub: d.channel, on: enMarche(d), label: d.name })" /><template v-else>–</template></td></tr><slot /></tbody>
  </table></div>
</template>
