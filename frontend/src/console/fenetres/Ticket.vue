<!-- Créer un ticket au nom d'un client -->
<script setup>
import { reactive } from 'vue';
import { agir, etat, ouvrir } from '../etat.js';
import Cadre from '../briques/Cadre.vue';
import Champ from '../briques/Champ.vue';
import Choix from '../briques/Choix.vue';

const clients = etat.donnees.clients, v = reactive({ client: clients[0]?.id || '', title: '' });
const envoyer = () => agir('POST', '/tickets', { ...v });
</script>

<template>
  <Cadre v-if="!clients.length" titre="Créer un ticket">
    <p>Aucun client enregistré : un ticket se rattache toujours à un client.</p>
    <button type="button" class="btn" @click="ouvrir('compte')">Ajouter un client</button>
  </Cadre>
  <Cadre v-else titre="Créer un ticket" :envoyer="envoyer">
    <Choix v-model="v.client" libelle="Client" nom="c" :options="clients.map((c) => [c.id, c.name])" />
    <Champ v-model="v.title" libelle="Objet de la demande" nom="title" />
  </Cadre>
</template>
