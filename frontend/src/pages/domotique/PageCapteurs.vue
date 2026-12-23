<!-- Capteurs (page sensors) : mesures et disponibilité ; dessous, l'ajout -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { S, capteurs } from '../../etat/donnees.js';
import { parLieu } from '../../etat/equipements.js';
import { droits } from '../../etat/session.js';
import ListeAppareils from './ListeAppareils.vue';

const liste = computed(() => [...capteurs.value].sort(parLieu));
</script>

<template>
  <Entete titre="Capteurs" sous="Mesures et disponibilité des capteurs" />
  <Etat v-if="!S.lu" :charge="S.gw !== 'down'" :erreur="S.gw === 'down' ? 'La passerelle ne répond pas. Nouvel essai automatique toutes les 5 secondes.' : ''" attente="Lecture des capteurs…" />
  <template v-else>
    <ListeAppareils :capteurs="liste" vide="Aucun capteur sur ce site." />
    <div v-if="droits.administrer" class="rang espace-haut"><Bouton ico="plus" @click="ouvrir('ajouter-capteur')">Ajouter un capteur</Bouton><span class="small">Capteur Bluetooth de température, d'humidité ou de mouvement, déjà associé à un module.</span></div>
  </template>
</template>
