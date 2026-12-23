<!-- Nom d'un client : ouvre sa fiche -->
<script setup>
import { clientDe, ouvrir } from '../etat.js';

defineProps({ id: { type: String, required: true } });
</script>

<template><button type="button" class="link" @click="ouvrir('client', { id })">{{ clientDe(id)?.name }}</button></template>
