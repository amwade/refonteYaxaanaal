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
  <form id="f-login" ref="form" class="seule-form" :hidden="etat.vue !== 'login'" @submit.prevent="valider">
    <div class="seule-titre"><h1>Connexion</h1><p>Ajouts, réglages, commandes et gestion des personnes se font ici.</p></div>
    <div class="field"><label for="login-username">Identifiant</label><input id="login-username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="32"></div>
    <div class="field"><label for="login-password">Mot de passe</label><input id="login-password" name="password" :type="voir ? 'text' : 'password'" autocomplete="current-password" autocapitalize="none" spellcheck="false" required maxlength="200"></div>
    <label class="coche"><input id="show-pw" type="checkbox" v-model="voir"> <span>Afficher le mot de passe</span></label>
    <p class="form-erreur" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Se connecter' }}</button>
    <button type="button" class="text-btn" id="to-forgot" :hidden="!etat.me?.reset" @click="emit('oubli')">Mot de passe oublié ?</button>
    <p class="aide" id="forgot-hint" :hidden="Boolean(etat.me?.reset)">Mot de passe oublié : demandez à un autre administrateur de le réinitialiser (espace client, Administration, Utilisateurs et rôles).</p>
  </form>
</template>
