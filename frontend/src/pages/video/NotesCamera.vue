<!-- Ce qu'il faut savoir d'une caméra : injoignable, en pause après un mot de passe refusé, remarques relevées à l'ajout -->
<script setup>
import Ico from '../../ui/Ico.vue';
import { notesCamera } from './textes.js';

defineProps({ c: { type: Object, required: true } });
</script>

<template>
  <p v-for="[ton, ico, texte] in notesCamera(c)" :key="texte" class="vid-note" :class="ton"><Ico :n="ico" :s="16" /><span>{{ texte }}</span></p>
</template>
