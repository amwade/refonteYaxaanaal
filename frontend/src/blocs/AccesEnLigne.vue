<!-- Accès à un compteur lu par le service en ligne de son fabricant : projet du site de développement et appareil. f : champs de la fenêtre
     (centre, accessId, secret, appareil) ; m : compteur en service, null à l'ajout. L'Access ID et l'Access Secret ne reviennent jamais. -->
<script setup>
import Champ from '../ui/Champ.vue';
import { CENTRES } from './acces-compteur.js';

defineProps({ f: { type: Object, required: true }, m: { type: Object, default: null } });
</script>

<template>
  <p class="small">Les mesures arrivent avec 5 à 40 minutes de retard : le délestage n'est pas possible avec ce compteur. L'abonnement d'essai du service est réservé à un usage non commercial et se prolonge sur le site de développement du fabricant.</p>
  <Champ v-slot="{ id }" libelle="Centre de données" aide="Celui du projet, choisi en haut à droite de sa page."><select :id="id" v-model="f.centre" name="centre"><option value="" disabled>Choisir</option><option v-for="[k, t] in CENTRES" :key="k" :value="k">{{ t }}</option></select></Champ>
  <Champ v-slot="{ id }" libelle="Access ID" :aide="m ? 'Laissez vide pour le garder.' : 'Dans le projet, onglet Overview.'"><input :id="id" v-model="f.accessId" name="accessId" maxlength="64" autocomplete="off" spellcheck="false"></Champ>
  <Champ v-slot="{ id }" libelle="Access Secret" :aide="m ? 'Laissez vide pour le garder.' : 'Même onglet. Il est gardé par la plateforme et ne s\'affiche plus ensuite.'"><input :id="id" v-model="f.secret" name="secret" type="password" maxlength="128" autocomplete="new-password"></Champ>
  <Champ v-slot="{ id }" libelle="Device ID" :aide="m ? '' : 'Dans le projet, onglet Devices.'"><input :id="id" v-model="f.appareil" name="appareil" maxlength="40" autocomplete="off" spellcheck="false"></Champ>
</template>
