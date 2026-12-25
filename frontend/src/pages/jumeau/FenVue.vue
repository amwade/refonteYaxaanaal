<!-- Garder le point de vue du moment sous un nom ; un nom déjà pris est remplacé -->
<script setup>
import { ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { toast } from '../../ui/message.js';
import { poserFiche } from './jumeau.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const nom = ref('');
async function enregistrer() {
  if (!nom.value.trim()) throw new Error('Donnez un nom à la vue');
  poserFiche(p.ctx.lecture, await post(`/twins/${enc(p.ctx.fiche.id)}/views`, { name: nom.value.trim(), version: p.ctx.fiche.model.v, ...p.ctx.point }));
  toast(`Vue « ${nom.value.trim()} » enregistrée`);
}
</script>

<template>
  <FormFenetre titre="Enregistrer cette vue" :texte="ctx.fiche.name" :envoyer="enregistrer"><Champ v-slot="{ id }" libelle="Nom de la vue" aide="8 vues au plus par pièce. Un nom déjà utilisé remplace la vue."><input :id="id" v-model="nom" name="name" maxlength="30" autocomplete="off" placeholder="Ex. Coin repas" autofocus></Champ></FormFenetre>
</template>
