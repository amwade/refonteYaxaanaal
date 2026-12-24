<!-- Ouvrir un accès support. Son mot de passe n'est montré qu'une fois : la fenêtre ne se ferme alors que par son bouton. -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { fermer, useGarde } from '../../ui/fenetres.js';
import ChoixRole from './ChoixRole.vue';
import CodeUnique from './CodeUnique.vue';
import { jusque } from './comptes.js';

const jours = ref(3), role = ref('admin'), recu = ref(null);
useGarde(() => !recu.value);
async function creer() { recu.value = await post('/auth/support', { days: jours.value, role: role.value }); relire('/auth/accounts'); }
</script>

<template>
  <Fenetre v-if="recu" titre="Accès support ouvert" :texte="`${recu.account.roleLabel}, jusqu'au ${jusque(recu.account.expiresAt)}. Transmettez l'identifiant et le mot de passe au fournisseur.`">
    <p>Identifiant : <b>support</b></p><CodeUnique :code="recu.password" libelle="Mot de passe" bouton="Copier le mot de passe" />
    <p class="aide">Ce mot de passe ne sera plus affiché. Perdu : fermez l'accès et ouvrez-en un autre.</p>
    <template #actions><Bouton primaire @click="fermer">Terminer</Bouton></template>
  </Fenetre>
  <FormFenetre v-else reste titre="Ouvrir un accès support" texte="Un compte « support » temporaire, pour que le fournisseur intervienne sur la passerelle. Son mot de passe est tiré au sort et montré une seule fois : transmettez-le de vive voix ou par téléphone, jamais par un groupe de discussion." ok="Ouvrir l'accès" attente="Ouverture…" :envoyer="creer">
    <Champ v-slot="{ id }" libelle="Durée"><select :id="id" v-model="jours" name="days"><option v-for="n in [1, 2, 3, 5, 7]" :key="n" :value="n">{{ n }} {{ n > 1 ? 'jours' : 'jour' }}</option></select></Champ>
    <ChoixRole v-model="role" />
    <ul class="aide adm-etapes"><li>L'accès se ferme seul à l'échéance ; vous pouvez le fermer avant.</li><li>Chaque connexion et chaque action de l'accès support sont inscrites au journal.</li><li>Même avec le rôle administrateur, l'accès support ne crée, ne modifie ni ne supprime aucun compte et ne change pas les réglages de sécurité.</li></ul>
  </FormFenetre>
</template>
