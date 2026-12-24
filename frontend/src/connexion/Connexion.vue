<script setup>
import { onMounted, ref } from 'vue';
import { appel, etat, montrer, noter, retour } from './etat.js';
import Horizon from '../horizon/Horizon.vue';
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
  if (q.has('sortie')) noter('Vous êtes déconnecté de l’espace client.');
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
  <Horizon espace="client">
    <p id="note" class="note" :class="{ refus: etat.alerte }" role="status" :hidden="!etat.note">{{ etat.note }}</p>

    <FormIdentifiants ref="identifiants" @code="(t) => double.preparer(t)" @activer="activation.preparer()" @oubli="oubli.preparer(identifiants.identifiant().trim())" />
    <FormDoubleAuth ref="double" @retour="versConnexion" />
    <FormOubli ref="oubli" @envoye="codeEnvoye" @recu="codeDejaRecu" @retour="versConnexion" />
    <FormReinit ref="reinit" @change="motDePasseChange" @retour="versConnexion" />
    <FormActivation ref="activation" @codes="(liste) => codes.preparer(liste)" />
    <CodesSecours ref="codes" />
    <FormPremierCompte ref="premier" @restaurer="(code) => restauration.preparer(code)" />
    <FormRestauration ref="restauration" @nouveau="(code) => premier.preparer(code)" />

    <!-- Aucun compte, poste hors du réseau local -->
    <div id="f-remote" :hidden="etat.vue !== 'remote'">
      <h2>Aucun compte pour l'instant</h2>
      <p>Pour des raisons de sécurité, le premier compte se crée depuis le réseau local du site : sur le PC de la passerelle (<code>http://localhost:<span id="port">{{ port }}</span>/connexion</code>), ou sur un poste du même réseau avec le code de mise en service remis avec le boîtier.</p>
      <p class="suite">Ensuite, ce premier administrateur pourra créer les comptes des autres personnes depuis n'importe quel poste.</p>
    </div>

    <template #pied>
      <p v-if="etat.vue === 'login' && !etat.me?.reset" id="forgot-hint">Mot de passe oublié : demandez à un autre administrateur de le réinitialiser (espace client, Administration, Utilisateurs et rôles).</p>
      <p v-else>La session se ferme après 30 minutes sans activité.</p>
      <a class="link" href="/">Retour à la supervision</a>
    </template>
  </Horizon>
</template>
