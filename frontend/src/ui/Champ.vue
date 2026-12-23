<!-- Champ d'un formulaire (field) : libellé relié à la commande par l'identifiant donné au contenu, aide et erreur dessous -->
<script setup>
import { useId } from 'vue';

defineProps({ libelle: { type: String, required: true }, aide: { type: String, default: '' }, erreur: { type: String, default: '' } });
const id = useId();
</script>

<template>
  <div class="field"><label :for="id">{{ libelle }}</label><slot :id="id" /><small v-if="aide" class="aide">{{ aide }}</small><small v-if="erreur" class="error" role="alert">{{ erreur }}</small></div>
</template>
