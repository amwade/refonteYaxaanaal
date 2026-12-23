<script setup>
import { ref } from 'vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';

const emit = defineEmits(['envoye', 'recu', 'retour']);
const form = ref(null);
const { erreur, occupe, envoyer } = useEnvoi();
const valider = () => envoyer(form.value, async (d) => {
  await appel('forgot', { login: d.login.trim() });
  emit('envoye', d.login.trim());
  return true;
});
defineExpose({ preparer(identifiant) { form.value.reset(); form.value.login.value = identifiant; montrer('forgot'); } });
</script>

<template>
  <!-- Mot de passe oublié : code envoyé par e-mail (Alertes, Destinataires) -->
  <form id="f-forgot" ref="form" class="seule-form" :hidden="etat.vue !== 'forgot'" @submit.prevent="valider">
    <div class="seule-titre"><h1>Mot de passe oublié</h1><p>Un code de réinitialisation est envoyé à l'adresse e-mail du compte. Il est valable 30 minutes.</p></div>
    <div class="field"><label for="forgot-login">Identifiant ou adresse e-mail</label><input id="forgot-login" name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="254"></div>
    <p class="form-erreur" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Envoyer le code' }}</button>
    <button type="button" class="text-btn" id="to-reset" @click="emit('recu', form.login.value.trim())">J'ai déjà reçu un code</button>
    <button type="button" class="text-btn" data-to-login="" @click="emit('retour')">Revenir à la connexion</button>
  </form>
</template>
