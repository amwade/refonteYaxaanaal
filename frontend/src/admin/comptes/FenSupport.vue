<!-- Accès support : ouverture pour quelques jours, mot de passe montré une fois -->
<script setup>
import { ref } from 'vue';
import { copyText, post } from '../api.js';
import { closeModal, fenetre, openModal, useEnvoi, useFenetre } from '../ui.js';
import RolesRadios from './RolesRadios.vue';
import { cptUntil, loadAccounts } from './comptes.js';

const form = ref(null), role = ref('admin'), acces = ref(null), copie = ref('Copier le mot de passe');
const envoi = useEnvoi('support');
// form.reset() vide aussi les champs liés par v-model sans que Vue le sache : ce compteur, en :key, les redessine
const vue = ref(0);
useFenetre('support', () => { form.value.reset(); vue.value += 1; role.value = 'admin'; });
const ouvrir = () => envoi.envoyer('Ouverture…', async () => {
  if (!role.value) throw new Error('Choisissez son rôle');
  const r = await post('/auth/support', { days: Number(form.value.days.value), role: role.value });
  acces.value = r; copie.value = 'Copier le mot de passe';
  openModal('support-pass');
  await loadAccounts();
});
const copier = async () => { copie.value = await copyText(acces.value.password, 'Mot de passe copié'); };
function terminer() { acces.value = null; closeModal(); }
</script>

<template>
  <form class="modal" id="m-support" ref="form" :hidden="fenetre.nom !== 'support'" @submit.prevent="ouvrir">
    <h3>Ouvrir un accès support</h3>
    <p class="muted small">Un compte « support » temporaire, pour que le fournisseur intervienne sur la passerelle. Son mot de passe est tiré au sort et montré une seule fois : transmettez-le de vive voix ou par téléphone, jamais par un groupe de discussion.</p>
    <label>Durée<select name="days"><option value="1">1 jour</option><option value="2">2 jours</option><option value="3" selected>3 jours</option><option value="5">5 jours</option><option value="7">7 jours</option></select></label>
    <RolesRadios :key="vue" id="m-support-roles" v-model="role" />
    <ul class="ntf-rules small muted">
      <li>L'accès se ferme seul à l'échéance ; vous pouvez le fermer avant.</li>
      <li>Chaque connexion et chaque action de l'accès support sont inscrites au journal.</li>
      <li>Même avec le rôle administrateur, l'accès support ne crée, ne modifie ni ne supprime aucun compte et ne change pas les réglages de sécurité.</li>
    </ul>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || "Ouvrir l'accès" }}</button></div>
  </form>
  <div class="modal" id="m-support-pass" role="dialog" aria-labelledby="m-support-pass-t" :hidden="fenetre.nom !== 'support-pass'">
    <h3 id="m-support-pass-t">Accès support ouvert</h3>
    <p class="muted small" id="m-support-until">{{ acces ? `${acces.account.roleLabel}, jusqu'au ${cptUntil(acces.account.expiresAt)}. Transmettez l'identifiant et le mot de passe au fournisseur.` : '' }}</p>
    <dl class="kv sup-kv"><dt>Identifiant</dt><dd><code>support</code></dd><dt>Mot de passe</dt><dd><code class="tfa-key" id="m-support-pw">{{ acces?.password }}</code></dd></dl>
    <p class="hint">Ce mot de passe ne sera plus affiché. Perdu : fermez l'accès et ouvrez-en un autre.</p>
    <div class="tools"><button type="button" class="btn-ghost sm" id="m-support-copy" @click="copier">{{ copie }}</button></div>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-primary" data-close @click="terminer">Terminer</button></div>
  </div>
</template>
