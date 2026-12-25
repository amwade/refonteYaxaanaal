<script setup>
import { ref } from 'vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';
import Saisie from '../horizon/Saisie.vue';
import Trait from '../horizon/Trait.vue';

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
  <form id="f-forgot" ref="form" :hidden="etat.vue !== 'forgot'" @submit.prevent="valider">
    <h2>Mot de passe oublié ?</h2><p>Recevez un code de récupération à l'adresse e-mail associée à votre compte. Il est valable 30 minutes.</p>
    <div class="champs"><Saisie id="forgot-login" libelle="Identifiant ou adresse e-mail" name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="254" /></div>
    <p class="refus" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Envoyer le code' }}<Trait v-if="!occupe" n="arrow" /></button>
    <button type="button" class="secondary" data-to-login="" @click="emit('retour')">Retour à la connexion</button>
    <div class="liens"><button id="to-reset" type="button" class="link" @click="emit('recu', form.login.value.trim())">J'ai déjà reçu un code</button></div>
  </form>
</template>
