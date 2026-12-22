<script setup>
import { ref } from 'vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';

const emit = defineEmits(['code', 'activer', 'oubli']);
const form = ref(null), voir = ref(false);
const { erreur, occupe, envoyer } = useEnvoi();
const valider = () => envoyer(form.value, async (d) => {
  const r = await appel('login', { username: d.username.trim(), password: d.password });
  if (r.need2fa) { form.value.password.value = ''; emit('code', r.ticket); return true; }
  if (r.user.mustEnroll) { emit('activer'); return true; }
  return false;
});
defineExpose({
  identifiant: () => form.value.username.value,
  preparer(identifiant) { form.value.reset(); voir.value = false; form.value.username.value = identifiant; montrer('login'); }
});
</script>

<template>
  <form id="f-login" ref="form" :hidden="etat.vue !== 'login'" @submit.prevent="valider">
    <div><h1>Connexion</h1><p class="muted small">Ajouts, réglages, commandes et gestion des personnes se font ici.</p></div>
    <label>Identifiant<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="32"></label>
    <label>Mot de passe<input name="password" :type="voir ? 'text' : 'password'" autocomplete="current-password" autocapitalize="none" spellcheck="false" required maxlength="200"></label>
    <label class="check"><input id="show-pw" type="checkbox" v-model="voir"> Afficher le mot de passe</label>
    <p class="form-err" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn-primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Se connecter' }}</button>
    <button type="button" class="login-alt" id="to-forgot" :hidden="!etat.me?.reset" @click="emit('oubli')">Mot de passe oublié ?</button>
    <p class="hint" id="forgot-hint" :hidden="Boolean(etat.me?.reset)">Mot de passe oublié : demandez à un autre administrateur de le réinitialiser (back-office, page Comptes).</p>
  </form>
</template>
