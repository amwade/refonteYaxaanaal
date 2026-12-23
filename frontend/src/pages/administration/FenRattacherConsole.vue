<!-- Rattacher cette passerelle à une console centrale avec la clé reçue. La clé sert une fois et n'est gardée nulle part. -->
<script setup>
import { ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';

const cle = ref('');
async function rattacher() {
  if (!cle.value.trim()) throw new Error('Collez la clé donnée par la console');
  const r = await post('/sites/link', { key: cle.value.trim() });
  toast(`Ce site est rattaché à « ${r.console.name} »`); await relire('/sites');
}
</script>

<template>
  <FormFenetre titre="Rattacher à une console" texte="La console centrale (une autre passerelle Yaxaanaal) vous a donné une clé qui commence par YAX1-. Cette passerelle lui enverra son état chaque minute : équipements, consommation, économies, coupures de courant, alertes (sans nom de personne), état de l'alarme et de la sauvegarde. Ni vidéo, ni base des personnes." ok="Rattacher" attente="Vérification de la console…" :envoyer="rattacher">
    <Champ v-slot="{ id }" libelle="Clé de rattachement" aide="La passerelle vérifie d'abord le certificat de la console avec la clé : si ce n'est pas la bonne passerelle, rien n'est envoyé. Les commandes à distance restent refusées tant que vous ne les permettez pas."><textarea :id="id" v-model="cle" name="key" rows="5" spellcheck="false" autocomplete="off"></textarea></Champ>
  </FormFenetre>
</template>
