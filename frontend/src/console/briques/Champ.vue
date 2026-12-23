<!-- Champ d'une fenêtre (field) : mêmes bornes que la maquette, facultatif seulement pour un e-mail -->
<script setup>
defineProps({ libelle: { type: String, required: true }, nom: { type: String, required: true }, type: { type: String, default: 'text' }, max: { type: Number, default: 95 }, aide: { type: String, default: '' }, saisie: { type: String, default: 'off' } });
const SAISIE = { username: 'username', current: 'current-password', code: 'one-time-code' };
const valeur = defineModel({ type: [String, Number], default: '' });
</script>

<template>
  <label class="field">{{ libelle }}<input v-model="valeur" :name="nom" :type="type" :maxlength="max" :min="type === 'number' ? 1 : undefined" :max="type === 'number' ? 999999999 : undefined" :autocomplete="SAISIE[nom] || saisie" :required="type !== 'email'"><small v-if="aide">{{ aide }}</small></label>
</template>
