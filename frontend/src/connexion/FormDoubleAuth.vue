<script setup>
import { ref } from 'vue';
import { appel, etat, montrer, noter } from './etat.js';
import { useEnvoi } from './useEnvoi.js';

const emit = defineEmits(['retour']);
const form = ref(null);
let ticket = '';
const { erreur, occupe, envoyer } = useEnvoi();
const valider = () => envoyer(form.value, async (d) => {
  try { await appel('login2', { ticket, code: d.code.trim() }); } catch (err) {
    if (err.status === 401) { ticket = ''; montrer('login'); noter(err.message, true); return true; }
    throw err;
  }
  return false;
});
const revenir = () => { ticket = ''; emit('retour'); };
defineExpose({ preparer(t) { ticket = t; form.value.reset(); montrer('2fa'); } });
</script>

<template>
  <!-- Double authentification : code de l'application après le mot de passe -->
  <form id="f-2fa" ref="form" :hidden="etat.vue !== '2fa'" @submit.prevent="valider">
    <div><h1>Double authentification</h1><p class="muted small">Saisissez le code à 6 chiffres affiché maintenant par l'application d'authentification de votre téléphone.</p></div>
    <label>Code<input name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required maxlength="14"></label>
    <p class="hint">Téléphone perdu ou oublié : saisissez un de vos codes de secours (10 signes, par exemple ABCDE-FGHJK). Chacun ne sert qu'une fois.</p>
    <p class="form-err" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn-primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Valider' }}</button>
    <button type="button" class="login-alt" data-to-login="" @click="revenir">Revenir à l'identifiant et au mot de passe</button>
  </form>
</template>
