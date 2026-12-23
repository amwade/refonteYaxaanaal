<!-- Confirmation d'une action (armer, ouvrir une porte, retirer) ; code : demande le code de commande, jamais gardé -->
<script setup>
import { ref } from 'vue';
import Champ from './Champ.vue';
import FormFenetre from './FormFenetre.vue';

const p = defineProps({ ctx: { type: Object, required: true } });
const code = ref('');
async function envoyer() {
  if (p.ctx.code && !/^\d{4,8}$/.test(code.value)) throw new Error('Saisissez le code : 4 à 8 chiffres');
  try { await p.ctx.faire(code.value); } catch (e) { code.value = ''; throw e; }
}
</script>

<template>
  <FormFenetre :titre="ctx.titre" :texte="ctx.texte" :ok="ctx.ok || 'Confirmer'" :attente="ctx.attente || 'Envoi…'" :danger="ctx.danger" :envoyer="envoyer">
    <Champ v-if="ctx.code" v-slot="{ id }" :libelle="ctx.libelleCode || 'Code de commande'" :aide="ctx.aide"><input :id="id" v-model.trim="code" type="password" inputmode="numeric" autocomplete="off" maxlength="8" autofocus></Champ>
  </FormFenetre>
</template>
