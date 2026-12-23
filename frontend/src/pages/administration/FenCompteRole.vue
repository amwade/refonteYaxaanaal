<!-- Changer le rôle d'un compte -->
<script setup>
import { ref } from 'vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import ChoixRole from './ChoixRole.vue';
import { qui } from './comptes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const role = ref(p.ctx.compte.role);
async function changer() {
  const a = await post(`/auth/accounts/${enc(p.ctx.compte.username)}/role`, { role: role.value });
  toast(`${a.name} : ${a.roleLabel.toLowerCase()}. Ses sessions ouvertes sont fermées.`); relire('/auth/accounts');
}
</script>

<template>
  <FormFenetre titre="Changer le rôle" :texte="qui(ctx.compte)" :envoyer="changer"><ChoixRole v-model="role" /><p class="aide">Ses sessions ouvertes sont fermées : la personne se reconnecte avec ses nouveaux droits.</p></FormFenetre>
</template>
