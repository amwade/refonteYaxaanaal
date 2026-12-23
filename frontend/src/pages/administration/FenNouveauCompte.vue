<!-- Ajouter un compte -->
<script setup>
import { reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import ChoixRole from './ChoixRole.vue';
import MotsDePasse from './MotsDePasse.vue';
import { verifierMotDePasse } from './comptes.js';

const f = reactive({ name: '', username: '', un: '', deux: '', email: '', role: 'operator' });
async function creer() {
  const username = f.username.trim().toLowerCase();
  if (!f.name.trim()) throw new Error('Indiquez le nom de la personne');
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) throw new Error('Identifiant : 3 à 32 caractères, lettres sans accent, chiffres, point, tiret ou tiret bas');
  verifierMotDePasse(f.un, f.deux);
  const a = await post('/auth/accounts', { name: f.name.trim(), username, password: f.un, role: f.role, email: f.email.trim() });
  toast(`Compte de ${a.name} créé (identifiant ${a.username}, ${a.roleLabel.toLowerCase()})`); relire('/auth/accounts');
}
</script>

<template>
  <FormFenetre titre="Ajouter un compte" texte="Communiquez le mot de passe de vive voix : la personne pourra le changer après sa connexion." ok="Créer le compte" attente="Création…" :envoyer="creer">
    <div class="champs"><Champ v-slot="{ id }" libelle="Nom et prénom"><input :id="id" v-model="f.name" name="name" maxlength="60" autocomplete="off" placeholder="ex. Moussa Diop"></Champ>
      <Champ v-slot="{ id }" libelle="Identifiant"><input :id="id" v-model="f.username" name="username" maxlength="32" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="ex. moussa.diop"></Champ></div>
    <MotsDePasse v-model:un="f.un" v-model:deux="f.deux" />
    <Champ v-slot="{ id }" libelle="Adresse e-mail (facultatif)"><input :id="id" v-model="f.email" name="email" type="email" maxlength="254" autocomplete="off" placeholder="ex. moussa.diop@exemple.sn"></Champ>
    <ChoixRole v-model="f.role" />
  </FormFenetre>
</template>
