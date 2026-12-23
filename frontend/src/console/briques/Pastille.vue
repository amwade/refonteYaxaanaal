<!-- État en pastille (badge) : le texte dit l'état, la couleur le rappelle -->
<script setup>
defineProps({ etat: { type: String, required: true } });
const ton = (t) => (['Actif', 'Payée', 'Résolu', 'En ligne'].includes(t) ? 'good' : ['En retard', 'Suspendu', 'Hors ligne'].includes(t) ? 'bad' : 'warn');
</script>

<template><span class="pill" :class="ton(etat)">{{ etat }}</span></template>
