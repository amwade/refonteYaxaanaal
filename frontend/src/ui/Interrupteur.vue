<!-- Interrupteur de la maquette (fonction sw). Il montre l'état donné et demande le contraire : jamais d'état supposé.
     Supervision : le même dessin, comme simple témoin. Ni clic ni clavier, avec ou sans session : les commandes sont dans l'espace client. -->
<script setup>
import { SUPERVISION } from '../etat/api.js';

defineProps({ actif: Boolean, libelle: { type: String, default: 'Activer ou désactiver' }, disabled: Boolean, occupe: Boolean });
defineEmits(['basculer']);
</script>

<template>
  <span v-if="SUPERVISION" class="switch temoin" :class="{ on: actif, incertain: disabled }" role="img" :aria-label="`${libelle} : ${disabled ? 'état non confirmé' : actif ? 'activé' : 'désactivé'}`" :title="disabled ? 'État non confirmé, lecture seule' : `${actif ? 'Activé' : 'Désactivé'}, lecture seule`"></span>
  <button v-else type="button" class="switch" :class="{ on: actif }" role="switch" :aria-label="libelle" :aria-checked="actif ? 'true' : 'false'" :aria-busy="occupe || undefined" :disabled="disabled || occupe" @click="$emit('basculer', !actif)"></button>
</template>
