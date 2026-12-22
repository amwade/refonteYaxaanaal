<!-- Double authentification : activation (QR code), désactivation, codes de secours -->
<script setup>
import { nextTick, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { copyText, post } from '../api.js';
import { closeModal, fenetre, gardes, useEnvoi, useFenetre } from '../ui.js';
import { CPT, montrerCodes, openMe } from './comptes.js';

const f2fa = ref(null), fOff = ref(null), fNew = ref(null);
const e2fa = useEnvoi('2fa'), eOff = useEnvoi('2fa-off'), eNew = useEnvoi('2fa-new');
const etape = ref('pw'), qr = ref(null), note = ref(false), copie = ref('Copier les codes');
const viser = () => setTimeout(() => (etape.value === 'pw' ? f2fa.value.current : f2fa.value.code).focus(), 30);
useFenetre('2fa', () => { f2fa.value.reset(); etape.value = 'pw'; qr.value = null; viser(); });
useFenetre('2fa-off', () => fOff.value.reset());
useFenetre('2fa-new', () => fNew.value.reset());
useFenetre('2fa-codes', () => { note.value = false; copie.value = 'Copier les codes'; });
// Les codes ne sont montrés qu'une fois : ni Échap ni un clic à côté ne ferment la fenêtre
gardes.push(() => fenetre.nom !== '2fa-codes');

const activer = () => e2fa.envoyer('Vérification…', async () => {
  const f = f2fa.value;
  if (etape.value === 'pw') {
    const r = await post('/auth/2fa/start', { current: f.current.value });
    f.current.value = '';
    qr.value = r;
    etape.value = 'scan';
    await nextTick(); viser();
    return;
  }
  try {
    const r = await post('/auth/2fa/enable', { code: f.code.value.replace(/\s/g, '') });
    qr.value = null;
    montrerCodes(r.codes, () => { toast('Double authentification activée. Vos sessions sur les autres postes sont fermées.'); openMe(); });
  } catch (err) { f.code.value = ''; f.code.focus(); throw err; }
});
const desactiver = () => eOff.envoyer('Vérification…', async () => {
  const f = fOff.value;
  await post('/auth/2fa/disable', { current: f.current.value, code: f.code.value.trim() });
  toast('Double authentification désactivée');
  openMe();
});
const renouveler = () => eNew.envoyer('Création…', async () => {
  const r = await post('/auth/2fa/codes', { current: fNew.value.current.value });
  montrerCodes(r.codes, openMe);
});
function terminer() {
  const apres = CPT.apresCodes;
  CPT.apresCodes = null; CPT.codes = null;
  closeModal(); apres?.();
}
const copier = async () => { copie.value = await copyText(CPT.codes.join('\n'), 'Codes copiés'); };
</script>

<template>
  <form class="modal" id="m-2fa" ref="f2fa" :hidden="fenetre.nom !== '2fa'" @submit.prevent="activer">
    <h3>Activer la double authentification</h3>
    <div class="stack" data-step="pw" :hidden="etape !== 'pw'">
      <p class="muted small">À chaque connexion, en plus du mot de passe, le back-office demandera le code à 6 chiffres affiché par une application d'authentification sur votre téléphone (Google Authenticator, Microsoft Authenticator, FreeOTP…). Installez-la avant de continuer.</p>
      <label>Mot de passe actuel<input name="current" type="password" maxlength="200" autocomplete="current-password" :required="etape === 'pw'"></label>
    </div>
    <div class="stack" data-step="scan" :hidden="etape !== 'scan'">
      <p class="muted small">Scannez ce QR code avec l'application, puis saisissez le code qu'elle affiche.</p>
      <!-- SVG produit par la passerelle (lib/qr.js) -->
      <div class="tfa-qr" id="m-2fa-qr" v-html="qr?.qr || ''"></div>
      <p class="small muted">Sans appareil photo, saisissez cette clé dans l'application : <code class="tfa-key" id="m-2fa-key">{{ qr?.secret }}</code></p>
      <a class="login-alt tfa-open" id="m-2fa-open" :href="qr?.uri || '#'">Ouvrir dans l'application de ce téléphone</a>
      <label>Code affiché par l'application<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" :required="etape === 'scan'"></label>
    </div>
    <p class="form-err" :hidden="!e2fa.erreur">{{ e2fa.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-me="back" @click="openMe">Retour</button><button class="btn-primary" :disabled="Boolean(e2fa.attente)">{{ e2fa.attente || (etape === 'pw' ? 'Continuer' : 'Activer') }}</button></div>
  </form>
  <form class="modal" id="m-2fa-off" ref="fOff" :hidden="fenetre.nom !== '2fa-off'" @submit.prevent="desactiver">
    <h3>Désactiver la double authentification</h3>
    <p class="muted small">Le back-office ne demandera plus que le mot de passe. Vos codes de secours ne vaudront plus.</p>
    <label>Mot de passe actuel<input name="current" type="password" required maxlength="200" autocomplete="current-password"></label>
    <label>Code de l'application ou code de secours<input name="code" autocomplete="one-time-code" required maxlength="14"></label>
    <p class="form-err" :hidden="!eOff.erreur">{{ eOff.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-me="back" @click="openMe">Retour</button><button class="btn-primary" :disabled="Boolean(eOff.attente)">{{ eOff.attente || 'Désactiver' }}</button></div>
  </form>
  <form class="modal" id="m-2fa-new" ref="fNew" :hidden="fenetre.nom !== '2fa-new'" @submit.prevent="renouveler">
    <h3>Nouveaux codes de secours</h3>
    <p class="muted small">Dix nouveaux codes remplacent les anciens, qui ne vaudront plus.</p>
    <label>Mot de passe actuel<input name="current" type="password" required maxlength="200" autocomplete="current-password"></label>
    <p class="form-err" :hidden="!eNew.erreur">{{ eNew.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-me="back" @click="openMe">Retour</button><button class="btn-primary" :disabled="Boolean(eNew.attente)">{{ eNew.attente || 'Créer les codes' }}</button></div>
  </form>
  <div class="modal" id="m-2fa-codes" role="dialog" aria-labelledby="m-2fa-codes-t" :hidden="fenetre.nom !== '2fa-codes'">
    <h3 id="m-2fa-codes-t">Codes de secours</h3>
    <p class="muted small">Si vous perdez votre téléphone, chacun de ces codes remplace une fois le code de l'application. Notez-les ou imprimez-les et rangez-les hors de ce poste : ils ne seront plus affichés.</p>
    <ul class="tfa-codes" id="m-2fa-list"><li v-for="c in CPT.codes || []" :key="c">{{ c }}</li></ul>
    <div class="tools"><button type="button" class="btn-ghost sm" id="m-2fa-copy" @click="copier">{{ copie }}</button></div>
    <label class="check"><input type="checkbox" id="m-2fa-noted" data-nofocus v-model="note"> J'ai noté les codes en lieu sûr</label>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-primary" id="m-2fa-done" :disabled="!note" @click="terminer">Terminer</button></div>
  </div>
</template>
