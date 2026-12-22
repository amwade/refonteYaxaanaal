<!-- « Mon compte » : adresse e-mail et mot de passe -->
<script setup>
import { computed, ref } from 'vue';
import { nf, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { S } from '../etat.js';
import { closeModal, fenetre, openModal, useEnvoi, useFenetre } from '../ui.js';
import { CPT, cptDate, cptUntil, loadAccounts, openMe } from './comptes.js';

const fMail = ref(null), fPass = ref(null);
const eMail = useEnvoi('myemail'), ePass = useEnvoi('password');
const u = computed(() => CPT.me);
const exigee = computed(() => Boolean(CPT.policy?.require2faAdmins && u.value?.role === 'admin'));
const motDePasse = computed(() => (!u.value ? '' : u.value.support ? `accès support jusqu'au ${cptUntil(u.value.expiresAt)}` : u.value.passwordSetAt ? `défini le ${cptDate(u.value.passwordSetAt)}` : ''));
const double = computed(() => (!u.value ? '' : u.value.totp ? `activée depuis le ${cptDate(u.value.totpSince)} · ${nf(u.value.backupLeft)} ${plural(u.value.backupLeft, 'code de secours restant', 'codes de secours restants')}` : 'non activée'));
const conseils = computed(() => {
  const x = u.value, h = [];
  if (!x) return '';
  if (x.totp && x.backupLeft <= 3) h.push('Il vous reste peu de codes de secours : créez-en de nouveaux.');
  if (x.totp && exigee.value) h.push('La double authentification est exigée des administrateurs : elle ne peut pas être désactivée.');
  if (!x.email && !x.support) h.push('Sans adresse e-mail, un mot de passe oublié ne peut être réinitialisé que par un administrateur.');
  return h.join(' ');
});
useFenetre('myemail', () => { fMail.value.reset(); fMail.value.email.value = CPT.me?.email || ''; });
useFenetre('password', () => fPass.value.reset());

const enregistrerMail = () => eMail.envoyer('Enregistrement…', async () => {
  const f = fMail.value;
  const a = await post('/auth/email', { email: f.email.value.trim(), current: f.current.value });
  toast(a.email ? 'Adresse e-mail enregistrée' : 'Adresse e-mail retirée');
  openMe();
});
const changer = () => ePass.envoyer('Enregistrement…', async () => {
  const f = fPass.value;
  if (f.password.value !== f.password2.value) throw new Error('Les deux nouveaux mots de passe ne sont pas identiques');
  await post('/auth/password', { current: f.current.value, password: f.password.value });
  closeModal(); f.reset(); toast('Mot de passe changé. Vos autres sessions sont fermées.');
  if (S.page === 'accounts') loadAccounts();
});
</script>

<template>
  <div class="modal" id="m-me" role="dialog" aria-labelledby="m-me-t" :hidden="fenetre.nom !== 'me'">
    <h3 id="m-me-t">Mon compte</h3>
    <p class="muted small" id="m-me-sub">{{ u ? `${u.name} · identifiant ${u.username} · ${u.roleLabel.toLowerCase()}` : '' }}</p>
    <dl class="kv me-kv">
      <dt>Adresse e-mail</dt><dd><span id="me-email">{{ u?.support ? 'aucune (accès support)' : u?.email || 'aucune' }}</span><button type="button" class="btn-ghost sm" data-me="email" :hidden="u?.support" @click="openModal('myemail')">Modifier</button></dd>
      <dt>Mot de passe</dt><dd><span id="me-pw">{{ motDePasse }}</span><button type="button" class="btn-ghost sm" data-me="password" :hidden="u?.support" @click="openModal('password')">Changer</button></dd>
      <dt>Double authentification</dt><dd><span id="me-2fa">{{ double }}</span><span class="tools" id="me-2fa-b">
        <template v-if="u?.totp"><button type="button" class="btn-ghost sm" data-me="codes" @click="openModal('2fa-new')">Nouveaux codes de secours</button><button v-if="!exigee" type="button" class="btn-ghost sm" data-me="off" @click="openModal('2fa-off')">Désactiver</button></template>
        <button v-else type="button" class="btn-ghost sm" data-me="on" @click="openModal('2fa')">Activer</button>
      </span></dd>
    </dl>
    <p class="hint" id="me-hint" :hidden="!conseils">{{ conseils }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Fermer</button></div>
  </div>
  <form class="modal" id="m-myemail" ref="fMail" :hidden="fenetre.nom !== 'myemail'" @submit.prevent="enregistrerMail">
    <h3>Mon adresse e-mail</h3>
    <p class="muted small">Elle sert à recevoir un code si vous oubliez votre mot de passe. Laissez vide pour la retirer.</p>
    <label>Adresse e-mail<input name="email" type="email" maxlength="254" autocomplete="email"></label>
    <label>Mot de passe actuel<input name="current" type="password" required maxlength="200" autocomplete="current-password"></label>
    <p class="form-err" :hidden="!eMail.erreur">{{ eMail.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-me="back" @click="openMe">Retour</button><button class="btn-primary" :disabled="Boolean(eMail.attente)">{{ eMail.attente || 'Enregistrer' }}</button></div>
  </form>
  <form class="modal" id="m-password" ref="fPass" :hidden="fenetre.nom !== 'password'" @submit.prevent="changer">
    <h3>Changer mon mot de passe</h3>
    <p class="muted small">Vos autres sessions (autres postes) seront fermées.</p>
    <label>Mot de passe actuel<input name="current" type="password" required maxlength="200" autocomplete="current-password"></label>
    <div class="form-grid">
      <label>Nouveau mot de passe<input name="password" type="password" minlength="8" maxlength="200" required autocomplete="new-password"></label>
      <label>Confirmer<input name="password2" type="password" minlength="8" maxlength="200" required autocomplete="new-password"></label>
    </div>
    <p class="form-err" :hidden="!ePass.erreur">{{ ePass.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(ePass.attente)">{{ ePass.attente || 'Changer le mot de passe' }}</button></div>
  </form>
</template>
