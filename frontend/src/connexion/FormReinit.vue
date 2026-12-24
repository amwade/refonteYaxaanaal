<script setup>
import { ref } from 'vue';
import { appel, etat, montrer } from './etat.js';
import { useEnvoi } from './useEnvoi.js';
import Saisie from '../horizon/Saisie.vue';
import Trait from '../horizon/Trait.vue';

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
    <h2>Nouveau mot de passe</h2><p id="reset-sub">{{ sousTitre }}</p>
    <div class="champs">
      <Saisie id="reset-login" libelle="Identifiant ou adresse e-mail" name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="254" />
      <Saisie id="reset-code" libelle="Code reçu par e-mail" icone="mail" name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required maxlength="20" placeholder="ABCDE-FGHJK" />
      <Saisie id="reset-password" libelle="Nouveau mot de passe" icone="lock" type="password" name="password" autocomplete="new-password" required minlength="8" maxlength="200" />
      <Saisie id="reset-password2" libelle="Confirmer le mot de passe" icone="lock" type="password" name="password2" autocomplete="new-password" required minlength="8" maxlength="200" />
      <p class="aide">8 caractères au moins. Vos sessions ouvertes sur les autres postes sont fermées.</p>
    </div>
    <p class="refus" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Changer le mot de passe' }}<Trait v-if="!occupe" n="arrow" /></button>
    <button type="button" class="secondary" data-to-login="" @click="emit('retour')">Retour à la connexion</button>
  </form>
</template>
