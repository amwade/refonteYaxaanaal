<!-- Confirmation d'une commande de relais : code d'une centrale, ou porte maintenue ouverte -->
<script setup>
import { closeModal, fenetre } from './fenetres.js';
import { confirmer, demande } from './relais.js';
</script>

<template>
  <form class="modal" id="m-relay" :hidden="fenetre.nom !== 'relay'" @submit.prevent="confirmer($event.target)">
    <h3 id="m-relay-t">{{ demande.title }}</h3>
    <p class="muted small" id="m-relay-d">{{ demande.text }}</p>
    <label id="m-relay-code" :hidden="!demande.code">Code de commande<input name="code" type="password" inputmode="numeric" autocomplete="off" pattern="[0-9]{4,8}" maxlength="8" :required="demande.code && fenetre.nom === 'relay'"></label>
    <p class="form-err" :hidden="!demande.erreur">{{ demande.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" id="m-relay-ok" :disabled="demande.envoi">{{ demande.envoi ? 'Envoi…' : demande.ok }}</button></div>
  </form>
</template>
