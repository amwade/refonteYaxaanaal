<!-- Référence d'une facture : ouvre son détail -->
<script setup>
import { ouvrir } from '../etat.js';

defineProps({ reference: { type: String, required: true } });
</script>

<template><button type="button" class="link" @click="ouvrir('facture', { id: reference })">{{ reference }}</button></template>
