<!-- Page de connexion de la console : identifiants, code de la double authentification, premier compte (sur le serveur) -->
<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { api } from './api.js';
import Horizon from '../horizon/Horizon.vue';
import Saisie from '../horizon/Saisie.vue';
import Trait from '../horizon/Trait.vue';

const etape = ref('attente'), erreur = ref(''), occupe = ref(false), ticket = ref(''), formulaire = ref(null);
const v = reactive({ name: '', username: '', password: '', code: '' });
const expiree = new URLSearchParams(location.search).has('expire');
const TITRES = { attente: 'Console de gestion', panne: 'Console de gestion', identifiants: 'Console de gestion', oubli: 'Mot de passe oublié ?', code: 'Double authentification', premier: 'Créer le premier compte', distant: 'Aucun compte pour l’instant' };
const bouton = computed(() => ({ identifiants: 'Continuer', code: 'Accéder à la console', premier: 'Créer le compte' })[etape.value]);

async function montrer(nom) {
  etape.value = nom;
  await nextTick();
  formulaire.value?.querySelector('input')?.focus();
}
async function lire() {
  erreur.value = '';
  try {
    const me = await api('GET', '/auth/me', undefined, { rester: true });
    montrer(me.configured ? 'identifiants' : me.firstRun ? 'premier' : 'distant');
  } catch (e) { etape.value = 'panne'; erreur.value = e.message; }
}
const ENVOIS = {
  identifiants: () => api('POST', '/auth/login', { username: v.username, password: v.password }, { rester: true }),
  code: () => api('POST', '/auth/login2', { ticket: ticket.value, code: v.code }, { rester: true }),
  premier: () => api('POST', '/auth/setup', { name: v.name, username: v.username, password: v.password }, { rester: true })
};
async function envoyer() {
  if (occupe.value) return;
  occupe.value = true; erreur.value = '';
  try {
    const r = await ENVOIS[etape.value]();
    if (r.need2fa) { ticket.value = r.ticket; v.password = ''; return montrer('code'); }
    location.replace('/');
  } catch (e) {
    erreur.value = e.message;
    if (etape.value === 'code' && e.status === 401) montrer('identifiants'); // délai du code dépassé
    if (etape.value === 'premier' && e.status === 409) { await lire(); erreur.value = e.message; }
  } finally { occupe.value = false; v.code = ''; }
}
function oublier() { erreur.value = ''; v.password = ''; montrer('oubli'); }
function recommencer() { erreur.value = ''; montrer('identifiants'); }
onMounted(lire);
</script>

<template>
  <Horizon espace="console">
    <p v-if="expiree && etape === 'identifiants'" class="note" role="status">Session expirée : reconnectez-vous.</p>
    <h2>{{ TITRES[etape] }}</h2>
    <p v-if="etape === 'attente'" role="status">Lecture de l’état de la console…</p>
    <p v-else-if="etape === 'identifiants'">Accès réservé aux administrateurs de la plateforme.</p>
    <p v-else-if="etape === 'code'">Confirmez votre identité avec le code à six chiffres de votre application d’authentification, ou l’un de vos codes de secours.</p>
    <p v-else-if="etape === 'premier'">Ce compte aura tous les droits sur la console. Il pourra ensuite créer ceux des autres personnes de l’éditeur.</p>
    <p v-else-if="etape === 'distant'">Le premier compte se crée sur le serveur de la console, à l’adresse <code>http://127.0.0.1</code> suivie de son port, ou à travers un tunnel SSH.</p>
    <template v-else-if="etape === 'oubli'">
      <p>Un autre administrateur de la console peut le réinitialiser : Mon compte, puis « Mot de passe » en face de votre nom.</p>
      <p class="suite">S’il n’existe qu’un seul compte, la récupération se fait sur le serveur de la console, par la personne qui l’exploite.</p>
      <button type="button" class="secondary retour" @click="recommencer">Retour à la connexion</button>
    </template>
    <form v-if="bouton" ref="formulaire" @submit.prevent="envoyer">
      <div class="champs">
        <Saisie v-if="etape === 'premier'" key="name" v-model="v.name" libelle="Nom et prénom" name="name" autocomplete="name" maxlength="60" required />
        <template v-if="etape !== 'code'">
          <Saisie key="username" v-model="v.username" :libelle="etape === 'premier' ? 'Identifiant' : 'Identifiant administrateur'" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required />
          <Saisie key="password" v-model="v.password" libelle="Mot de passe" icone="lock" type="password" name="password" :autocomplete="etape === 'premier' ? 'new-password' : 'current-password'" maxlength="200" required>
            <template v-if="etape === 'identifiants'" #lien><button type="button" class="link" @click="oublier">Mot de passe oublié ?</button></template>
          </Saisie>
          <p v-if="etape === 'premier'" class="aide">8 caractères au moins</p>
        </template>
        <Saisie v-else key="code" v-model="v.code" class="code" libelle="Code" icone="phone" name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="20" required />
      </div>
      <p id="err" class="refus" role="alert" :hidden="!erreur">{{ erreur }}</p>
      <button class="primary" :disabled="occupe">{{ occupe ? 'Vérification…' : bouton }}<Trait v-if="!occupe" n="arrow" /></button>
      <button v-if="etape === 'code'" type="button" class="secondary retour" @click="recommencer">Retour à la connexion</button>
    </form>
    <template v-if="etape === 'panne'"><p id="err" class="note refus" role="alert">{{ erreur }}</p><button type="button" class="primary" @click="lire">Réessayer</button></template>
    <template #pied><p>Les comptes des clients n’ouvrent pas cette console. Chaque connexion est inscrite au journal d’audit.</p></template>
  </Horizon>
</template>
