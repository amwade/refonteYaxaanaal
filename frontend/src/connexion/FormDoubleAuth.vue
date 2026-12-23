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
  <form id="f-2fa" ref="form" class="seule-form" :hidden="etat.vue !== '2fa'" @submit.prevent="valider">
    <div class="seule-titre"><h1>Double authentification</h1><p>Saisissez le code à 6 chiffres affiché maintenant par l'application d'authentification de votre téléphone.</p></div>
    <div class="field"><label for="2fa-code">Code</label><input id="2fa-code" name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required maxlength="14"></div>
    <p class="aide">Téléphone perdu ou oublié : saisissez un de vos codes de secours (10 signes, par exemple ABCDE-FGHJK). Chacun ne sert qu'une fois.</p>
    <p class="form-erreur" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Valider' }}</button>
    <button type="button" class="text-btn" data-to-login="" @click="revenir">Revenir à l'identifiant et au mot de passe</button>
  </form>
</template>
