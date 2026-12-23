<!-- Réinitialiser le mot de passe d'une autre personne -->
<script setup>
import { ref } from 'vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import MotsDePasse from './MotsDePasse.vue';
import { qui, verifierMotDePasse } from './comptes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const un = ref(''), deux = ref('');
async function changer() {
  verifierMotDePasse(un.value, deux.value);
  await post(`/auth/accounts/${enc(p.ctx.compte.username)}/password`, { password: un.value });
  toast('Mot de passe réinitialisé. Ses sessions ouvertes sont fermées.'); relire('/auth/accounts');
}
</script>

<template>
  <FormFenetre titre="Réinitialiser le mot de passe" :texte="qui(ctx.compte)" ok="Réinitialiser" :envoyer="changer"><MotsDePasse v-model:un="un" v-model:deux="deux" libelle="Nouveau mot de passe" /><p class="aide">Ses sessions ouvertes sont fermées : la personne devra se reconnecter avec ce mot de passe.</p></FormFenetre>
</template>
