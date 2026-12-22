<!-- Gestion des comptes par un administrateur : ajout, rôle, mot de passe, adresse, retrait -->
<script setup>
import { computed, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { del, enc, post } from '../api.js';
import { closeModal, fenetre, ouverture, openModal, useEnvoi, useFenetre } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import RolesRadios from './RolesRadios.vue';
import { CPT, loadAccounts } from './comptes.js';
import { lsMulti } from '../parametres/sites-locaux.js';

const fCompte = ref(null), fRole = ref(null), fReset = ref(null), fEdit = ref(null);
const eCompte = useEnvoi('account'), eRole = useEnvoi('role'), eReset = useEnvoi('reset'), eEdit = useEnvoi('accedit');
const roleNeuf = ref('operator'), role = ref(''), cible = ref(null);
const trouver = (ctx) => CPT.accounts.find((x) => x.username === ctx?.username);
const qui = computed(() => (cible.value ? `${cible.value.name} (${cible.value.username})` : ''));

// form.reset() vide aussi les champs liés par v-model sans que Vue le sache : ce compteur, en :key, les redessine
const vue = ref(0);
useFenetre('account', () => { fCompte.value.reset(); vue.value += 1; roleNeuf.value = 'operator'; });
useFenetre('role', (ctx) => { fRole.value.reset(); vue.value += 1; cible.value = trouver(ctx); role.value = cible.value?.role || ''; });
useFenetre('reset', (ctx) => { fReset.value.reset(); cible.value = trouver(ctx); });
useFenetre('accedit', (ctx) => {
  cible.value = trouver(ctx);
  if (!cible.value) { closeModal(); return; }
  fEdit.value.reset(); fEdit.value.email.value = cible.value.email || '';
});

const memes = (f) => { if (f.password.value !== f.password2.value) throw new Error('Les deux mots de passe ne sont pas identiques'); };
const creer = () => eCompte.envoyer('Création…', async () => {
  const f = fCompte.value;
  memes(f);
  if (!roleNeuf.value) throw new Error('Choisissez son rôle');
  const a = await post('/auth/accounts', { name: f.name.value.trim(), username: f.username.value.trim().toLowerCase(), password: f.password.value, role: roleNeuf.value, email: f.email.value.trim() });
  closeModal(); f.reset(); toast(`Compte de ${a.name} créé (identifiant ${a.username}, ${a.roleLabel.toLowerCase()})`);
  await loadAccounts();
});
const changerRole = () => eRole.envoyer('Enregistrement…', async () => {
  if (!role.value) throw new Error('Choisissez un rôle');
  const a = await post(`/auth/accounts/${enc(cible.value.username)}/role`, { role: role.value });
  closeModal(); toast(`${a.name} : ${a.roleLabel.toLowerCase()}. Ses sessions ouvertes sont fermées.`);
  await loadAccounts();
});
const reinitialiser = () => eReset.envoyer('Enregistrement…', async () => {
  const f = fReset.value;
  memes(f);
  await post(`/auth/accounts/${enc(cible.value.username)}/password`, { password: f.password.value });
  closeModal(); f.reset(); toast('Mot de passe réinitialisé. Ses sessions ouvertes sont fermées.');
  await loadAccounts();
});
const enregistrerAdresse = () => eEdit.envoyer('Enregistrement…', async () => {
  const a = await post(`/auth/accounts/${enc(cible.value.username)}/email`, { email: fEdit.value.email.value.trim() });
  closeModal(); toast(`${a.name} : adresse e-mail ${a.email ? 'enregistrée' : 'retirée'}`);
  await loadAccounts();
});
async function retirer2fa() {
  try {
    const a = await del(`/auth/accounts/${enc(cible.value.username)}/2fa`);
    closeModal(); toast(`${a.name} : double authentification retirée, ses sessions sont fermées`);
    await loadAccounts();
  } catch (err) { toast(err.message); }
}
async function supprimer() {
  const a = cible.value;
  try { await del(`/auth/accounts/${enc(a.username)}`); closeModal(); toast(`Compte de ${a.name} supprimé`); await loadAccounts(); } catch (err) { toast(err.message); }
}
const vers = (nom) => openModal(nom, { username: cible.value.username });
</script>

<template>
  <form class="modal" id="m-account" ref="fCompte" :hidden="fenetre.nom !== 'account'" @submit.prevent="creer">
    <h3>Ajouter un compte</h3>
    <p class="muted small">Communiquez-lui le mot de passe de vive voix : elle pourra le changer après sa connexion.</p>
    <label>Nom et prénom<input name="name" maxlength="60" required autocomplete="off" placeholder="ex. Moussa Diop"></label>
    <label>Identifiant<input name="username" maxlength="32" required autocomplete="off" autocapitalize="none" spellcheck="false" pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}" title="3 à 32 caractères : lettres sans accent, chiffres, point, tiret ou tiret bas" placeholder="ex. moussa.diop"></label>
    <div class="form-grid">
      <label>Mot de passe<input name="password" type="password" minlength="8" maxlength="200" required autocomplete="new-password"></label>
      <label>Confirmer<input name="password2" type="password" minlength="8" maxlength="200" required autocomplete="new-password"></label>
    </div>
    <p class="hint">8 caractères au moins.</p>
    <label>Adresse e-mail (facultatif)<input name="email" type="email" maxlength="254" autocomplete="off" placeholder="ex. moussa.diop@exemple.sn"></label>
    <RolesRadios :key="vue" id="m-account-roles" v-model="roleNeuf" />
    <p class="form-err" :hidden="!eCompte.erreur">{{ eCompte.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(eCompte.attente)">{{ eCompte.attente || 'Créer le compte' }}</button></div>
  </form>
  <form class="modal" id="m-reset" ref="fReset" :hidden="fenetre.nom !== 'reset'" @submit.prevent="reinitialiser">
    <h3>Réinitialiser le mot de passe</h3>
    <p class="muted small" id="m-reset-sub">{{ qui }}</p>
    <div class="form-grid">
      <label>Nouveau mot de passe<input name="password" type="password" minlength="8" maxlength="200" required autocomplete="new-password"></label>
      <label>Confirmer<input name="password2" type="password" minlength="8" maxlength="200" required autocomplete="new-password"></label>
    </div>
    <p class="hint">Ses sessions ouvertes sont fermées : la personne devra se reconnecter avec ce mot de passe.</p>
    <p class="form-err" :hidden="!eReset.erreur">{{ eReset.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(eReset.attente)">{{ eReset.attente || 'Réinitialiser' }}</button></div>
  </form>
  <form class="modal" id="m-role" ref="fRole" :hidden="fenetre.nom !== 'role'" @submit.prevent="changerRole">
    <h3>Changer le rôle</h3>
    <p class="muted small" id="m-role-sub">{{ cible ? `${qui} · actuellement ${cible.roleLabel.toLowerCase()}` : '' }}</p>
    <RolesRadios :key="vue" id="m-role-list" cache v-model="role" />
    <p class="hint">Ses sessions ouvertes sont fermées : la personne se reconnecte avec ses nouveaux droits.</p>
    <p class="form-err" :hidden="!eRole.erreur">{{ eRole.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(eRole.attente)">{{ eRole.attente || 'Enregistrer' }}</button></div>
  </form>
  <form class="modal" id="m-accedit" ref="fEdit" :hidden="fenetre.nom !== 'accedit'" @submit.prevent="enregistrerAdresse">
    <h3>Modifier le compte</h3>
    <p class="muted small" id="m-accedit-sub">{{ cible ? `${qui} · ${cible.roleLabel.toLowerCase()}` : '' }}</p>
    <label>Adresse e-mail<input name="email" type="email" maxlength="254" autocomplete="off" placeholder="ex. moussa.diop@exemple.sn"></label>
    <p class="hint">Elle sert à envoyer un code de réinitialisation si la personne oublie son mot de passe. Laissez vide pour la retirer.</p>
    <div class="tools acc-more">
      <button type="button" class="btn-ghost sm" :data-account-role="cible?.username" @click="vers('role')">Changer le rôle</button>
      <button type="button" class="btn-ghost sm" :data-account-sites="cible?.username" :hidden="!((CPT.siteNames.length || lsMulti()) && cible?.role !== 'admin')" @click="vers('acsites')">Sites permis</button>
      <button type="button" class="btn-ghost sm" :data-account-reset="cible?.username" @click="vers('reset')">Réinitialiser le mot de passe</button>
      <button type="button" class="btn-ghost sm" :data-account-internet="cible?.username" :hidden="cible?.role === 'admin'" @click="vers('accinternet')">Accès depuis Internet</button>
      <BoutonConfirme :key="`t${ouverture.n}`" class="btn-ghost sm" :data-account-2fa="cible?.username" :hidden="!cible?.totp" confirm="Confirmer le retrait" @ok="retirer2fa">Retirer la double authentification</BoutonConfirme>
      <BoutonConfirme :key="`d${ouverture.n}`" class="btn-ghost sm btn-danger" :data-account-del="cible?.username" confirm="Confirmer la suppression" @ok="supprimer">Supprimer le compte</BoutonConfirme>
    </div>
    <p class="form-err" :hidden="!eEdit.erreur">{{ eEdit.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(eEdit.attente)">{{ eEdit.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
