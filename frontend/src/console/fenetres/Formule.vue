<!-- Prix et quotas d'une formule -->
<script setup>
import { reactive } from 'vue';
import { agir, formuleDe } from '../etat.js';
import Cadre from '../briques/Cadre.vue';
import Champ from '../briques/Champ.vue';

const p = defineProps({ id: { type: String, required: true } });
const f = formuleDe(p.id), v = reactive({ price: f.price ?? '', sites: f.sites ?? '', devices: f.devices ?? '' });
const envoyer = () => agir('POST', `/formules/${p.id}`, { price: Number(v.price), sites: Number(v.sites), devices: Number(v.devices) });
</script>

<template>
  <Cadre :titre="f.name" :envoyer="envoyer">
    <Champ v-model="v.price" libelle="Tarif mensuel en FCFA" nom="price" type="number" />
    <Champ v-model="v.sites" libelle="Sites inclus" nom="sites" type="number" />
    <Champ v-model="v.devices" libelle="Équipements inclus" nom="devices" type="number" />
    <p>Les factures déjà créées conservent leur montant.</p>
  </Cadre>
</template>
