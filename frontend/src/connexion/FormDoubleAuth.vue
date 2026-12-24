<script setup>
import { ref } from 'vue';
import { appel, etat, montrer, noter } from './etat.js';
import { useEnvoi } from './useEnvoi.js';
import Saisie from '../horizon/Saisie.vue';
import Trait from '../horizon/Trait.vue';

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
    <h2>Double authentification</h2><p>Confirmez votre identité avec le code à six chiffres de votre application d'authentification.</p>
    <div class="champs">
      <Saisie id="2fa-code" class="code" libelle="Code" icone="phone" name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required maxlength="14" />
      <p class="aide">Téléphone perdu ou oublié : saisissez un de vos codes de secours (10 signes, par exemple ABCDE-FGHJK). Chacun ne sert qu'une fois.</p>
    </div>
    <p class="refus" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Valider' }}<Trait v-if="!occupe" n="arrow" /></button>
    <button type="button" class="secondary" data-to-login="" @click="revenir">Retour à la connexion</button>
  </form>
</template>
