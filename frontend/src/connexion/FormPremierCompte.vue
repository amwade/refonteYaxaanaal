<script setup>
import { ref } from 'vue';
import { appel, etat, montrer, parCode } from './etat.js';
import { useEnvoi } from './useEnvoi.js';
import Saisie from '../horizon/Saisie.vue';
import Trait from '../horizon/Trait.vue';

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
    <h2>Créer le compte administrateur</h2><p>Premier lancement : ce compte donnera accès à l'espace client. Vous pourrez ensuite créer d'autres comptes.</p>
    <div class="champs">
      <Saisie id="setup-code" class="setup-code" libelle="Code de mise en service" icone="shield" :cache="!parCode()" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="ABCD-EFGH-JKMN" :required="parCode()" />
      <p class="refus code-err" role="alert" :hidden="!erreurCode">{{ erreurCode }}</p>
      <p class="aide" :hidden="!parCode()">Il est remis avec le boîtier par l'installateur. Sur le PC de la passerelle, il s'affiche au démarrage et par la commande <code>node tools/mise-en-service.js</code>.</p>
      <Saisie id="setup-name" libelle="Nom et prénom" name="name" autocomplete="name" required maxlength="60" placeholder="ex. Awa Ndiaye" />
      <Saisie id="setup-username" libelle="Identifiant" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}" title="3 à 32 caractères : lettres sans accent, chiffres, point, tiret ou tiret bas" placeholder="ex. awa.ndiaye" />
      <Saisie id="setup-password" libelle="Mot de passe" icone="lock" type="password" name="password" autocomplete="new-password" required minlength="8" maxlength="200" />
      <Saisie id="setup-password2" libelle="Confirmer le mot de passe" icone="lock" type="password" name="password2" autocomplete="new-password" required minlength="8" maxlength="200" />
      <p class="aide">8 caractères au moins. Le mot de passe n'est conservé que sous forme chiffrée : notez-le en lieu sûr.</p>
      <Saisie id="setup-email" libelle="Adresse e-mail (facultatif)" icone="mail" type="email" name="email" autocomplete="email" maxlength="254" placeholder="ex. awa.ndiaye@exemple.sn" />
      <p class="aide">Elle sert à recevoir un code si vous oubliez le mot de passe, une fois la messagerie réglée dans Alertes, Destinataires.</p>
    </div>
    <p class="refus" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button class="primary" :disabled="occupe">{{ occupe ? 'Vérification…' : 'Créer le compte et se connecter' }}<Trait v-if="!occupe" n="arrow" /></button>
    <div class="liens"><button id="to-restore" type="button" class="link" @click="emit('restaurer', form.code.value)">Vous remplacez le PC d'une passerelle existante ? Restaurer une sauvegarde</button></div>
  </form>
</template>
