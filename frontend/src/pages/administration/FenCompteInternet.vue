<!-- Exception d'un compte pour l'accès depuis Internet -->
<script setup>
import { reactive } from 'vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import { MODULES_INTERNET, qui } from './comptes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const CHOIX = [['role', 'Suivre le rôle'], ['allow', 'Autoriser le contenu'], ['state', 'État seulement']];
const f = reactive(Object.fromEntries(MODULES_INTERNET.map(([m]) => [m, p.ctx.compte.internet?.[m] || 'role'])));
async function enregistrer() { await post(`/auth/accounts/${enc(p.ctx.compte.username)}/internet`, { ...f }); toast('Accès depuis Internet enregistré'); relire('/auth/accounts'); }
</script>

<template>
  <FormFenetre titre="Accès depuis Internet" :texte="qui(ctx.compte)" :envoyer="enregistrer">
    <p class="aide">« Suivre le rôle » applique le tableau « Accès depuis Internet » de la page Utilisateurs et rôles. Les autres choix valent pour tous les sites de ce compte. Sur le réseau local, rien n'est limité.</p>
    <fieldset v-for="[m, nom] in MODULES_INTERNET" :key="m"><legend>{{ nom }}</legend><label v-for="[c, t] in CHOIX" :key="c" class="coche"><input v-model="f[m]" type="radio" :name="`internet-${m}`" :value="c"><span>{{ t }}</span></label></fieldset>
  </FormFenetre>
</template>
