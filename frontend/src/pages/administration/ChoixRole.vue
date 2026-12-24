<!-- Rôle d'un compte, avec ce qu'il permet -->
<script setup>
import { ROLES } from './comptes.js';

const role = defineModel({ type: String, default: '' });
</script>

<template>
  <fieldset><legend>Rôle</legend><label v-for="r in ROLES" :key="r.id" class="coche"><input v-model="role" type="radio" name="role" :value="r.id"><span>{{ r.nom }}<small>{{ r.texte }}.</small></span></label></fieldset>
</template>
