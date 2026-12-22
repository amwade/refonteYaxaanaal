<script setup>
import { ICON } from './icones.js';
defineProps({ n: String });
</script>

<template><svg viewBox="0 0 24 24" aria-hidden="true" v-html="ICON[n] || ICON.other"></svg></template>
