<!-- Mot de passe saisi deux fois -->
<script setup>
import Champ from '../../ui/Champ.vue';

defineProps({ libelle: { type: String, default: 'Mot de passe' }, aide: { type: String, default: '8 caractères au moins.' } });
const un = defineModel('un', { type: String, default: '' }), deux = defineModel('deux', { type: String, default: '' });
</script>

<template>
  <div class="champs"><Champ v-slot="{ id }" :libelle="libelle" :aide="aide"><input :id="id" v-model="un" name="password" type="password" maxlength="200" autocomplete="new-password"></Champ>
    <Champ v-slot="{ id }" libelle="Confirmer"><input :id="id" v-model="deux" name="password2" type="password" maxlength="200" autocomplete="new-password"></Champ></div>
</template>
