<!-- Chiffre clé (fonction kpi). ton : « energy » pour l'icône verte. -->
<script setup>
import Ico from './Ico.vue';

defineProps({ ico: { type: String, required: true }, libelle: { type: String, required: true }, valeur: { type: [String, Number], default: '–' }, detail: { type: String, default: '' }, ton: { type: String, default: '' } });
</script>

<template>
  <div class="panel kpi"><div class="kpi-icon" :class="ton"><Ico :n="ico" :s="20" /></div><small>{{ libelle }}</small><div class="value"><slot name="valeur">{{ valeur }}</slot></div><small><slot name="detail">{{ detail }}</slot></small></div>
</template>
