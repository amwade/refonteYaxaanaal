<!-- Page de connexion de la console : identifiants, code de la double authentification, premier compte (sur le serveur) -->
<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { api } from './api.js';
import Ico from '../ui/Ico.vue';
import Champ from './briques/Champ.vue';

const etape = ref('attente'), erreur = ref(''), occupe = ref(false), ticket = ref(''), formulaire = ref(null);
const v = reactive({ name: '', username: '', password: '', code: '' });
const expiree = new URLSearchParams(location.search).has('expire');
const TITRES = { attente: 'Connexion', panne: 'Connexion', identifiants: 'Connexion', code: 'Double authentification', premier: 'Créer le premier compte', distant: 'Aucun compte pour l’instant' };
const bouton = computed(() => ({ identifiants: 'Se connecter', code: 'Valider le code', premier: 'Créer le compte' })[etape.value]);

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
function recommencer() { erreur.value = ''; montrer('identifiants'); }
onMounted(lire);
</script>

<template>
  <div class="shell business entree">
    <div class="logo"><img alt="" src="/logo.png"><div><strong>Yaxaanaal</strong><small>CONSOLE SAAS</small></div></div>
    <main class="panel">
      <div v-if="expiree && etape === 'identifiants'" class="offline-banner" role="status"><Ico n="clock" /><span>Session expirée : reconnectez-vous.</span></div>
      <h1>{{ TITRES[etape] }}</h1>
      <p v-if="etape === 'attente'" role="status">Lecture de l’état de la console…</p>
      <p v-else-if="etape === 'identifiants'">Réservée à l’éditeur. Les comptes des clients n’ouvrent pas cette console.</p>
      <p v-else-if="etape === 'code'">Saisissez le code de votre application, ou l’un de vos codes de secours.</p>
      <p v-else-if="etape === 'premier'">Ce compte aura tous les droits sur la console. Il pourra ensuite créer ceux des autres personnes de l’éditeur.</p>
      <p v-else-if="etape === 'distant'">Le premier compte se crée sur le serveur de la console, à l’adresse <code>http://127.0.0.1</code> suivie de son port, ou à travers un tunnel SSH.</p>
      <form v-if="bouton" ref="formulaire" @submit.prevent="envoyer">
        <Champ v-if="etape === 'premier'" v-model="v.name" libelle="Nom et prénom" nom="name" :max="60" />
        <template v-if="etape !== 'code'">
          <Champ v-model="v.username" libelle="Identifiant" nom="username" :max="32" />
          <Champ v-model="v.password" libelle="Mot de passe" nom="password" type="password" :max="200" :saisie="etape === 'premier' ? 'new-password' : 'current-password'" :aide="etape === 'premier' ? '8 caractères au moins' : ''" />
        </template>
        <Champ v-else v-model="v.code" libelle="Code" nom="code" :max="20" />
        <p id="err" role="alert">{{ erreur }}</p>
        <button class="btn primary" :disabled="occupe">{{ bouton }}</button>
        <button v-if="etape === 'code'" type="button" class="link retour" @click="recommencer">Revenir à l’identifiant</button>
      </form>
      <template v-if="etape === 'panne'"><p id="err" role="alert">{{ erreur }}</p><button type="button" class="btn primary" @click="lire">Réessayer</button></template>
    </main>
  </div>
</template>
