<!-- Panneau avec titre (fonction titlePanel) ; « tete » : ce qui se place à droite du titre -->
<script setup>
defineProps({ titre: { type: String, default: '' }, sous: { type: String, default: '' }, balise: { type: String, default: 'section' } });
</script>

<template>
  <component :is="balise" class="panel">
    <div v-if="titre || $slots.tete" class="panel-head"><div v-if="titre"><h2>{{ titre }}</h2><p v-if="sous" class="small no-margin">{{ sous }}</p></div><slot name="tete" /></div>
    <slot />
  </component>
</template>
