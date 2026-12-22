<script setup>
import { ref } from 'vue';
import { appel, etat, montrer, parCode } from './etat.js';
import { useEnvoi } from './useEnvoi.js';

const emit = defineEmits(['restaurer']);
const form = ref(null);
const { erreur, erreurCode, occupe, echec, envoyer } = useEnvoi();
function valider() {
  const f = form.value;
  if (f.password.value !== f.password2.value) { echec(f, new Error('Les deux mots de passe ne sont pas identiques')); f.password2.focus(); return; }
  envoyer(f, (d) => appel('setup', { name: d.name.trim(), username: d.username.trim().toLowerCase(), password: d.password, email: d.email.trim(), ...(parCode() ? { code: d.code } : {}) }).then(() => false));
}
defineExpose({
  code: () => form.value.code.value,
  preparer(code) { form.value.code.value = code; montrer('setup'); }
});
</script>

<template>
  <!-- Premier compte, sur le PC de la passerelle uniquement -->
  <form id="f-setup" ref="form" :hidden="etat.vue !== 'setup'" @submit.prevent="valider">
    <div><h1>Créer le compte administrateur</h1><p class="muted small">Premier lancement : ce compte donnera accès au back-office. Vous pourrez ensuite créer d'autres comptes.</p></div>
    <label class="setup-code" :hidden="!parCode()">Code de mise en service<input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="ABCD-EFGH-JKMN" :required="parCode()"></label>
    <p class="form-err code-err" role="alert" :hidden="!erreurCode">{{ erreurCode }}</p>
    <p class="hint setup-code" :hidden="!parCode()">Il est remis avec le boîtier par l'installateur. Sur le PC de la passerelle, il s'affiche au démarrage et par la commande <code>node tools/mise-en-service.js</code>.</p>
    <label>Nom et prénom<input name="name" autocomplete="name" required maxlength="60" placeholder="ex. Awa Ndiaye"></label>
    <label>Identifiant<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}" title="3 à 32 caractères : lettres sans accent, chiffres, point, tiret ou tiret bas" placeholder="ex. awa.ndiaye"></label>
    <label>Mot de passe<input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label>
    <label>Confirmer le mot de passe<input name="password2" type="password" autocomplete="new-password" required minlength="8" maxlength="200"></label>
    <p class="hint">8 caractères au moins. Le mot de passe n'est conservé que sous forme chiffrée : notez-le en lieu sûr.</p>
    <label>Adresse e-mail (facultatif)<input name="email" type="email" autocomplete="email" maxlength="254" placeholder="ex. awa.ndiaye@exemple.sn"></label>
    <p class="hint">Elle sert à recevoir un code si vous oubliez le mot de passe, une fois la messagerie réglée dans Envoi des alertes.</p>
    <p class="form-err" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="btn-primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Créer le compte et se connecter' }}</button>
    <button type="button" class="login-alt" id="to-restore" @click="emit('restaurer', form.code.value)">Vous remplacez le PC d'une passerelle existante ? Restaurer une sauvegarde</button>
  </form>
</template>
