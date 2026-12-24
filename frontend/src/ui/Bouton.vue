<!-- Bouton de la maquette (fonction button) ; lien de même forme avec href. occupe : envoi en cours. -->
<script setup>
import Ico from './Ico.vue';

defineProps({ ico: { type: String, default: '' }, primaire: Boolean, danger: Boolean, occupe: Boolean, disabled: Boolean, href: { type: String, default: '' }, type: { type: String, default: 'button' } });
</script>

<template>
  <a v-if="href" class="btn" :class="{ primary: primaire, danger }" :href="href"><Ico v-if="ico" :n="ico" :s="16" /><slot /></a>
  <button v-else class="btn" :class="{ primary: primaire, danger }" :type="type" :disabled="disabled || occupe" :aria-busy="occupe || undefined"><Ico v-if="ico" :n="ico" :s="16" /><slot /></button>
</template>
