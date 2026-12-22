<script setup>
import { onMounted, ref } from 'vue';
import { appel, etat, montrer, noter, parCode, retour } from './etat.js';
import FormIdentifiants from './FormIdentifiants.vue';
import FormDoubleAuth from './FormDoubleAuth.vue';
import FormOubli from './FormOubli.vue';
import FormReinit from './FormReinit.vue';
import FormActivation from './FormActivation.vue';
import CodesSecours from './CodesSecours.vue';
import FormPremierCompte from './FormPremierCompte.vue';
import FormRestauration from './FormRestauration.vue';

const identifiants = ref(null), double = ref(null), oubli = ref(null), reinit = ref(null);
const activation = ref(null), codes = ref(null), premier = ref(null), restauration = ref(null);
const port = ref('3000');

const versConnexion = () => { noter(''); montrer('login'); };
const codeEnvoye = (identifiant) => reinit.value.preparer(identifiant, "Si un compte correspond et qu'il a une adresse e-mail, le code vient d'y être envoyé (pensez aux courriers indésirables). Il est valable 30 minutes.");
const codeDejaRecu = (identifiant) => reinit.value.preparer(identifiant, 'Saisissez le code reçu par e-mail et choisissez un nouveau mot de passe.');
function motDePasseChange({ identifiant, totp }) {
  identifiants.value.preparer(identifiant);
  noter(totp ? "Mot de passe changé. Connectez-vous avec le nouveau mot de passe, puis le code de l'application." : 'Mot de passe changé. Connectez-vous avec le nouveau mot de passe.');
}

onMounted(async () => {
  port.value = location.port || '80';
  const q = new URLSearchParams(location.search), retourVers = retour();
  if (q.has('expire')) noter('Session fermée après 30 minutes sans activité. Reconnectez-vous pour continuer.');
  if (q.has('sortie')) noter('Vous êtes déconnecté du back-office.');
  if (q.has('restauree')) noter('Sauvegarde restaurée et passerelle redémarrée. Connectez-vous avec un compte de la sauvegarde.');
  if (q.has('expire') || q.has('sortie') || q.has('restauree')) history.replaceState(null, '', '/connexion');
  try {
    const me = await appel('me');
    etat.me = me;
    if (me.user?.mustEnroll) { await activation.value.preparer(); return; }
    if (me.user) { location.replace(retourVers); return; }
    if (retourVers === '/') noter(me.lan ? 'La supervision exige une connexion sur ce site.' : 'Depuis l\'extérieur du réseau local, la supervision exige une connexion.');
    if (me.lockedUntil) noter(`Trop d'essais erronés depuis ce poste : nouvel essai possible à ${new Date(me.lockedUntil).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`, true);
    montrer(me.configured ? 'login' : me.firstRun ? 'setup' : 'remote');
  } catch {
    noter('Passerelle injoignable : vérifiez que node server.js tourne.', true);
  }
});
</script>

<template>
  <div class="login-brand">
    <img class="login-logo" src="/img/logo-160.png" srcset="/img/logo-320.png 2x, /img/logo-480.png 3x" width="160" height="160" alt="Yaxaanaal, maison intelligente, vie sereine">
    <span class="brand-tag">Back-office</span>
  </div>

  <div class="card login-card">
    <p class="login-note" :class="{ warn: etat.alerte }" id="note" role="status" :hidden="!etat.note">{{ etat.note }}</p>

    <FormIdentifiants ref="identifiants" @code="(t) => double.preparer(t)" @activer="activation.preparer()" @oubli="oubli.preparer(identifiants.identifiant().trim())" />
    <FormDoubleAuth ref="double" @retour="versConnexion" />
    <FormOubli ref="oubli" @envoye="codeEnvoye" @recu="codeDejaRecu" @retour="versConnexion" />
    <FormReinit ref="reinit" @change="motDePasseChange" @retour="versConnexion" />
    <FormActivation ref="activation" @codes="(liste) => codes.preparer(liste)" />
    <CodesSecours ref="codes" />
    <FormPremierCompte ref="premier" @restaurer="(code) => restauration.preparer(code)" />
    <FormRestauration ref="restauration" @nouveau="(code) => premier.preparer(code)" />

    <!-- Aucun compte, poste hors du réseau local -->
    <div id="f-remote" class="stack" :hidden="etat.vue !== 'remote'">
      <h1>Aucun compte pour l'instant</h1>
      <p class="muted">Pour des raisons de sécurité, le premier compte du back-office se crée depuis le réseau local du site : sur le PC de la passerelle (<code>http://localhost:<span id="port">{{ port }}</span>/connexion</code>), ou sur un poste du même réseau avec le code de mise en service remis avec le boîtier.</p>
      <p class="hint">Ensuite, ce premier administrateur pourra créer les comptes des autres personnes depuis n'importe quel poste.</p>
    </div>
  </div>

  <a class="login-back" href="/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Retour à la supervision</a>
</template>
