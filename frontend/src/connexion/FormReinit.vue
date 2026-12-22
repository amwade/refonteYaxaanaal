<script setup>
import { ref } from 'vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';

const emit = defineEmits(['change', 'retour']);
const form = ref(null);
const sousTitre = ref('Saisissez le code reçu par e-mail et choisissez un nouveau mot de passe.');
const { erreur, occupe, echec, envoyer } = useEnvoi();
function valider() {
  const f = form.value;
  if (f.password.value !== f.password2.value) { echec(f, new Error('Les deux mots de passe ne sont pas identiques')); f.password2.focus(); return; }
  envoyer(f, async (d) => {
    const r = await appel('reset', { login: d.login.trim(), code: d.code, password: d.password });
    emit('change', { identifiant: d.login.includes('@') ? '' : d.login.trim(), totp: r.totp });
    return true;
  });
}
defineExpose({
  preparer(identifiant, texte) { form.value.reset(); form.value.login.value = identifiant; sousTitre.value = texte; montrer('reset'); }
});
</script>

<template>
  <form id="f-reset" ref="form" :hidden="etat.vue !== 'reset'" @submit.prevent="valider">
    <div><h1>Nouveau mot de passe</h1><p class="muted small" id="reset-sub">{{ sousTitre }}</p></div>
    <label>Identifiant ou adresse e-mail<input name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="254"></label>
    <label>Code reçu par e-mail<input name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required maxlength="20" placeholder="ABCDE-FGHJK"></label>
    <label>Nouveau mot de passe<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label>
    <label>Confirmer le mot de passe<input name="password2" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label>
    <p class="hint">8 caractères au moins. Vos sessions ouvertes sur les autres postes sont fermées.</p>
    <p class="form-err" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn-primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Changer le mot de passe' }}</button>
    <button type="button" class="login-alt" data-to-login="" @click="emit('retour')">Revenir à la connexion</button>
  </form>
</template>
