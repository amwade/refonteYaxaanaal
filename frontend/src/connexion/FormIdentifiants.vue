<script setup>
import { ref } from 'vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';
import Saisie from '../horizon/Saisie.vue';
import Trait from '../horizon/Trait.vue';

const emit = defineEmits(['code', 'activer', 'oubli']);
const form = ref(null);
const { erreur, occupe, envoyer } = useEnvoi();
const valider = () => envoyer(form.value, async (d) => {
  const r = await appel('login', { username: d.username.trim(), password: d.password });
  if (r.need2fa) { form.value.password.value = ''; emit('code', r.ticket); return true; }
  if (r.user.mustEnroll) { emit('activer'); return true; }
  return false;
});
defineExpose({
  identifiant: () => form.value.username.value,
  preparer(identifiant) { form.value.reset(); form.value.username.value = identifiant; montrer('login'); }
});
</script>

<template>
  <form id="f-login" ref="form" :hidden="etat.vue !== 'login'" @submit.prevent="valider">
    <h2>Bienvenue</h2><p>Connectez-vous pour retrouver vos sites et vos équipements.</p>
    <div class="champs">
      <Saisie id="login-username" libelle="Identifiant" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="32" />
      <Saisie id="login-password" libelle="Mot de passe" icone="lock" type="password" name="password" autocomplete="current-password" autocapitalize="none" spellcheck="false" required maxlength="200">
        <template #lien><button id="to-forgot" type="button" class="link" :hidden="!etat.me?.reset" @click="emit('oubli')">Mot de passe oublié ?</button></template>
      </Saisie>
    </div>
    <p class="refus" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Se connecter' }}<Trait v-if="!occupe" n="arrow" /></button>
  </form>
</template>
