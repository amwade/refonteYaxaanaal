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
  <form id="f-reset" ref="form" class="seule-form" :hidden="etat.vue !== 'reset'" @submit.prevent="valider">
    <div class="seule-titre"><h1>Nouveau mot de passe</h1><p id="reset-sub">{{ sousTitre }}</p></div>
    <div class="field"><label for="reset-login">Identifiant ou adresse e-mail</label><input id="reset-login" name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="254"></div>
    <div class="field"><label for="reset-code">Code reçu par e-mail</label><input id="reset-code" name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required maxlength="20" placeholder="ABCDE-FGHJK"></div>
    <div class="field"><label for="reset-password">Nouveau mot de passe</label><input id="reset-password" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></div>
    <div class="field"><label for="reset-password2">Confirmer le mot de passe</label><input id="reset-password2" name="password2" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></div>
    <p class="aide">8 caractères au moins. Vos sessions ouvertes sur les autres postes sont fermées.</p>
    <p class="form-erreur" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Changer le mot de passe' }}</button>
    <button type="button" class="text-btn" data-to-login="" @click="emit('retour')">Revenir à la connexion</button>
  </form>
</template>
