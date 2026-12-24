<!-- Modifier un compte : adresse e-mail, puis les autres actions -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { del, enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { plusieursSites } from '../../etat/site.js';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { qui } from './comptes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const a = p.ctx.compte, u = enc(a.username);
const email = ref(a.email || ''), occupe = ref(''), erreur = ref('');
async function enregistrer() {
  const r = await post(`/auth/accounts/${u}/email`, { email: email.value.trim() });
  toast(`${r.name} : adresse e-mail ${r.email ? 'enregistrée' : 'retirée'}`); relire('/auth/accounts');
}
async function faire(quoi, action, dit) {
  occupe.value = quoi; erreur.value = '';
  try { await action(); fermer(); toast(dit); relire('/auth/accounts'); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
}
</script>

<template>
  <FormFenetre titre="Modifier le compte" :texte="qui(a)" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Adresse e-mail" aide="Elle reçoit le code de réinitialisation si la personne oublie son mot de passe. Laissez vide pour la retirer."><input :id="id" v-model="email" name="email" type="email" maxlength="254" autocomplete="off" placeholder="ex. moussa.diop@exemple.sn"></Champ>
    <h3>Droits et connexion</h3>
    <div class="rang adm-actions">
      <Bouton ico="users" @click="ouvrir('compte-role', { compte: a })">Changer le rôle</Bouton>
      <Bouton v-if="a.role !== 'admin' && (ctx.sites?.length || plusieursSites)" ico="building" @click="ouvrir('compte-sites', { compte: a, sites: ctx.sites })">Sites permis</Bouton>
      <Bouton ico="key" @click="ouvrir('compte-mot-de-passe', { compte: a })">Réinitialiser le mot de passe</Bouton>
      <Bouton v-if="a.role !== 'admin'" ico="wifi" @click="ouvrir('compte-internet', { compte: a })">Accès depuis Internet</Bouton>
      <BoutonConfirme v-if="a.totp" question="Confirmer le retrait" :occupe="occupe === '2fa'" @confirme="faire('2fa', () => del(`/auth/accounts/${u}/2fa`), `${a.name} : double authentification retirée, ses sessions sont fermées`)">Retirer la double authentification</BoutonConfirme>
      <BoutonConfirme ico="trash" question="Confirmer la suppression" :occupe="occupe === 'supprimer'" @confirme="faire('supprimer', () => del(`/auth/accounts/${u}`), `Compte de ${a.name} supprimé`)">Supprimer le compte</BoutonConfirme>
    </div>
    <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
  </FormFenetre>
</template>
