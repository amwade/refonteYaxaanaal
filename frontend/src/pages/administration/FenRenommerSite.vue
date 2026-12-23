<!-- Nom d'un site sur la console centrale -->
<script setup>
import { ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const nom = ref(p.ctx.nom || '');
async function renommer() {
  if (!nom.value.trim()) throw new Error('Donnez un nom au site');
  await post(`/sites/${enc(p.ctx.id)}`, { name: nom.value.trim() });
  toast('Site renommé'); relire('/sites');
}
</script>

<template>
  <FormFenetre titre="Renommer le site" texte="Ce nom apparaît sur la console, dans les alertes envoyées et dans le bilan mensuel. Le site garde son propre nom chez lui." ok="Renommer" :envoyer="renommer">
    <Champ v-slot="{ id }" libelle="Nom du site sur la console"><input :id="id" v-model="nom" name="name" maxlength="60" autocomplete="off"></Champ>
  </FormFenetre>
</template>
