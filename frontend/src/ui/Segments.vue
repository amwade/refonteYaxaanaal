<!-- Choix court (Jour, Semaine, Mois) : legend et segment de la maquette. options : [[valeur, libellé]] -->
<script setup>
defineProps({ modelValue: { type: [String, Number, Boolean], default: '' }, options: { type: Array, required: true }, libelle: { type: String, default: 'Choix' }, disabled: Boolean });
defineEmits(['update:modelValue']);
</script>

<template>
  <div class="legend" role="group" :aria-label="libelle"><button v-for="[v, t] in options" :key="v" type="button" class="segment" :class="{ active: v === modelValue }" :aria-pressed="v === modelValue" :disabled="disabled" @click="$emit('update:modelValue', v)">{{ t }}</button></div>
</template>
