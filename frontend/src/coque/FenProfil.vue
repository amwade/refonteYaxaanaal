<!-- Mon compte : informations personnelles, mot de passe, déconnexion. Le choix de l'interface est dans la bande du haut, le passage
     d'une application à l'autre sous la barre du haut. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Fenetre from '../ui/Fenetre.vue';
import { seDeconnecter, session } from '../etat/session.js';
import { fermer, ouvrir, registre } from '../ui/fenetres.js';

const u = computed(() => session.me);
const texte = computed(() => (u.value ? `${u.value.name} · ${u.value.roleLabel || 'Compte'}` : 'Supervision en lecture seule sur ce poste.'));
const partir = () => { fermer(); seDeconnecter(); };
</script>

<template>
  <Fenetre titre="Mon compte" :texte="texte">
    <template v-if="u && registre['mon-compte']">
      <button type="button" class="profile-option" @click="ouvrir('mon-compte')"><strong>Mes informations personnelles</strong><small>Nom, adresse e-mail, double authentification</small></button>
      <button v-if="!u.support" type="button" class="profile-option" @click="ouvrir('mon-compte', { etape: 'passe' })"><strong>Modifier mon mot de passe</strong><small>Vos autres sessions seront fermées</small></button>
    </template>
    <a v-if="!u" class="profile-option" href="/connexion"><strong>Se connecter</strong><small>Alertes ici, commandes et réglages dans l’espace client, selon votre rôle</small></a>
    <button v-else type="button" class="profile-option" @click="partir"><strong>Se déconnecter</strong><small>{{ u.username }}</small></button>
    <template #actions><Bouton @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
