<!-- Profil (fonction profil) : compte, interface, passage à l'autre application, déconnexion -->
<script setup>
import { computed } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Fenetre from '../ui/Fenetre.vue';
import { SUPERVISION } from '../etat/api.js';
import { compteDistant, droits, seDeconnecter, session } from '../etat/session.js';
import { fermer, ouvrir, registre } from '../ui/fenetres.js';
import { INTERFACES, choisirInterface, ui } from './interface.js';

const u = computed(() => session.me);
const texte = computed(() => (u.value ? `${u.value.name} · ${u.value.roleLabel || 'Compte'}. Choisissez l'interface de ce poste.` : "Supervision en lecture seule. Choisissez l'interface de ce poste, ou connectez-vous."));
const partir = () => { fermer(); seDeconnecter(); };
</script>

<template>
  <Fenetre :titre="SUPERVISION ? 'Supervision' : 'Espace client'" :texte="texte">
    <button v-for="i in INTERFACES" :key="i.id" type="button" class="profile-option" :aria-pressed="ui === i.id" @click="choisirInterface(i.id)"><strong>{{ i.label }}{{ ui === i.id ? ' ✓' : '' }}</strong><small>{{ i.desc }}{{ i.id === 'home' && droits.administrer ? ' · sans le menu Administration' : '' }}</small></button>
    <button v-if="u && registre['mon-compte']" type="button" class="profile-option" @click="ouvrir('mon-compte')"><strong>Mon compte</strong><small>Mot de passe, adresse e-mail, double authentification</small></button>
    <a v-if="SUPERVISION && !u" class="profile-option" href="/connexion"><strong>Se connecter</strong><small>Commandes, alertes et réglages selon votre rôle</small></a>
    <a v-if="SUPERVISION && u" class="profile-option" href="/admin/"><strong>Ouvrir l'espace client</strong><small>Réglages, rapports et maintenance</small></a>
    <a v-if="!SUPERVISION && !compteDistant" class="profile-option" href="/" target="_blank" rel="noopener"><strong>Ouvrir la supervision</strong><small>Lecture et commandes, sans nom de personne</small></a>
    <button v-if="u" type="button" class="profile-option" @click="partir"><strong>Se déconnecter</strong><small>{{ u.username }}</small></button>
    <template #actions><Bouton @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
