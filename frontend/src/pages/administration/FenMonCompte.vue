<!-- Mes informations personnelles (nom, adresse e-mail, double authentification) et changement du mot de passe, ouvert directement
     par « Modifier mon mot de passe ». Les codes de secours ne sont montrés qu'une fois : la fenêtre ne se ferme alors que par
     Terminer, une fois la case cochée. -->
<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import CodeQr from '../../ui/CodeQr.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import { nf, plural } from '../../commun/outils.js';
import { api, copier, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { droits, lireSession, session } from '../../etat/session.js';
import { fenetre, fermer, useGarde } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import MotsDePasse from './MotsDePasse.vue';
import { jusque, qui, verifierMotDePasse } from './comptes.js';

const direct = fenetre.ctx?.etape === 'passe';
const etape = ref(''), codes = ref([]), notes = ref(false), cle = ref(null), copie = ref('Copier les codes'), exige = ref(false), erreur = ref('');
const f = reactive({ name: '', email: '', current: '', un: '', deux: '', code: '' });
const u = computed(() => session.me), jourDe = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const exigee = computed(() => exige.value && u.value?.role === 'admin');
useGarde(() => etape.value !== 'codes');
onMounted(async () => {
  // Règle « exigée des administrateurs » : seul un administrateur peut la lire ; sinon, le serveur refuserait de toute façon
  if (direct) return;
  try { await lireSession(); if (droits.administrer) exige.value = Boolean((await api('/auth/accounts')).policy?.require2faAdmins); } catch (e) { erreur.value = e.message; }
});
const resume = computed(() => (u.value.support ? `${qui(u.value)} · accès support jusqu'au ${jusque(u.value.expiresAt)}` : qui(u.value)));
const double = computed(() => (u.value.totp ? `Activée depuis le ${jourDe(u.value.totpSince)} · ${nf(u.value.backupLeft)} ${plural(u.value.backupLeft, 'code de secours restant', 'codes de secours restants')}` : 'Non activée'));
const conseils = computed(() => {
  const x = u.value, h = [];
  if (x.totp && x.backupLeft <= 3) h.push('Il vous reste peu de codes de secours : créez-en de nouveaux.');
  if (x.totp && exigee.value) h.push('La double authentification est exigée des administrateurs : elle ne peut pas être désactivée.');
  if (!x.email && !x.support) h.push("Sans adresse e-mail, un mot de passe oublié ne peut être réinitialisé que par un administrateur.");
  return h.join(' ');
});
function vers(e) { Object.assign(f, { name: u.value?.name || '', email: u.value?.email || '', current: '', un: '', deux: '', code: '' }); cle.value = null; etape.value = e; }
// Le bouton qui avait le focus disparaît d'une étape à l'autre : premier champ, sinon premier bouton
watch(etape, async () => { await nextTick(); (document.querySelector('#modal input') || document.querySelector('#modal .btn'))?.focus(); });
const exiger = () => { if (!f.current) throw new Error('Saisissez votre mot de passe actuel'); };
// Une réponse déjà obtenue n'est pas perdue parce que la relecture échoue
const relireCompte = () => { relire('/auth/accounts'); return lireSession().catch(() => {}); };
async function enregistrerNom() { exiger(); if (!f.name.trim()) throw new Error('Saisissez votre nom'); await post('/auth/name', { name: f.name.trim(), current: f.current }); toast('Nom enregistré'); await relireCompte(); vers(''); }
async function enregistrerEmail() { exiger(); const a = await post('/auth/email', { email: f.email.trim(), current: f.current }); toast(a.email ? 'Adresse e-mail enregistrée' : 'Adresse e-mail retirée'); await relireCompte(); vers(''); }
async function changer() { exiger(); verifierMotDePasse(f.un, f.deux); await post('/auth/password', { current: f.current, password: f.un }); toast('Mot de passe changé. Vos autres sessions sont fermées.'); await relireCompte(); fermer(); }
async function demarrer() { exiger(); const r = await post('/auth/2fa/start', { current: f.current }); vers('scan'); cle.value = r; }
function montrer(liste) { vers('codes'); codes.value = liste; notes.value = false; copie.value = 'Copier les codes'; relireCompte(); }
async function activer() {
  if (!f.code.trim()) throw new Error("Saisissez le code affiché par l'application");
  try { const r = await post('/auth/2fa/enable', { code: f.code.replace(/\s/g, '') }); montrer(r.codes); toast('Double authentification activée. Vos sessions sur les autres postes sont fermées.'); } catch (e) { f.code = ''; throw e; }
}
async function desactiver() { exiger(); if (!f.code.trim()) throw new Error("Saisissez le code de l'application ou un code de secours"); await post('/auth/2fa/disable', { current: f.current, code: f.code.trim() }); toast('Double authentification désactivée'); await relireCompte(); vers(''); }
async function renouveler() { exiger(); montrer((await post('/auth/2fa/codes', { current: f.current })).codes); }
if (direct) vers('passe');
function terminer() { codes.value = []; vers(''); }
async function copierCodes() { copie.value = await copier(codes.value.join('\n'), 'Codes copiés'); }
</script>

<template>
  <Fenetre v-if="!u" titre="Mon compte"><Etat nu :erreur="erreur || 'Session fermée : reconnectez-vous.'" /></Fenetre>
  <Fenetre v-else-if="!etape" titre="Mes informations personnelles" :texte="resume">
    <LigneReglage titre="Nom et prénom" :texte="u.name"><Bouton v-if="!u.support" @click="vers('nom')">Modifier</Bouton></LigneReglage>
    <LigneReglage titre="Adresse e-mail" :texte="u.support ? 'Aucune (accès support)' : u.email || 'Aucune'"><Bouton v-if="!u.support" @click="vers('email')">Modifier</Bouton></LigneReglage>
    <LigneReglage titre="Double authentification" :texte="double"><Bouton v-if="!u.totp" @click="vers('demarrer')">Activer</Bouton><div v-else class="rang"><Bouton @click="vers('nouveaux')">Nouveaux codes de secours</Bouton><Bouton v-if="!exigee" danger @click="vers('arreter')">Désactiver</Bouton></div></LigneReglage>
    <p v-if="conseils" class="aide">{{ conseils }}</p><p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
    <template #actions><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
  <Fenetre v-else-if="etape === 'codes'" titre="Codes de secours" texte="Si vous perdez votre téléphone, chacun de ces codes remplace une fois le code de l'application. Notez-les ou imprimez-les et rangez-les hors de ce poste : ils ne seront plus affichés.">
    <ul class="adm-codes"><li v-for="c in codes" :key="c">{{ c }}</li></ul>
    <div class="rang"><Bouton ico="copy" @click="copierCodes">{{ copie }}</Bouton></div>
    <label class="coche"><input v-model="notes" type="checkbox" name="noted"><span>J'ai noté les codes en lieu sûr</span></label>
    <template #actions><Bouton primaire :disabled="!notes" @click="terminer">Terminer</Bouton></template>
  </Fenetre>
  <FormFenetre v-else-if="etape === 'nom'" key="nom" reste titre="Mon nom" texte="Il est écrit dans le journal à côté de vos actions. L'identifiant de connexion ne change pas." :envoyer="enregistrerNom">
    <Champ v-slot="{ id }" libelle="Nom et prénom"><input :id="id" v-model="f.name" name="name" maxlength="60" autocomplete="name"></Champ>
    <Champ v-slot="{ id }" libelle="Mot de passe actuel"><input :id="id" v-model="f.current" name="current" type="password" maxlength="200" autocomplete="current-password"></Champ>
    <template #gauche><Bouton @click="vers('')">Retour</Bouton></template>
  </FormFenetre>
  <FormFenetre v-else-if="etape === 'email'" key="email" reste titre="Mon adresse e-mail" texte="Elle sert à recevoir un code si vous oubliez votre mot de passe. Laissez vide pour la retirer." :envoyer="enregistrerEmail">
    <Champ v-slot="{ id }" libelle="Adresse e-mail"><input :id="id" v-model="f.email" name="email" type="email" maxlength="254" autocomplete="email"></Champ>
    <Champ v-slot="{ id }" libelle="Mot de passe actuel"><input :id="id" v-model="f.current" name="current" type="password" maxlength="200" autocomplete="current-password"></Champ>
    <template #gauche><Bouton @click="vers('')">Retour</Bouton></template>
  </FormFenetre>
  <FormFenetre v-else-if="etape === 'passe'" key="passe" reste titre="Modifier mon mot de passe" texte="Vos autres sessions (autres postes) seront fermées." ok="Modifier le mot de passe" :envoyer="changer">
    <Champ v-slot="{ id }" libelle="Mot de passe actuel"><input :id="id" v-model="f.current" name="current" type="password" maxlength="200" autocomplete="current-password"></Champ>
    <MotsDePasse v-model:un="f.un" v-model:deux="f.deux" libelle="Nouveau mot de passe" />
  </FormFenetre>
  <FormFenetre v-else-if="etape === 'demarrer'" key="demarrer" reste titre="Activer la double authentification" texte="À chaque connexion, en plus du mot de passe, l'espace client demandera le code à 6 chiffres affiché par une application d'authentification sur votre téléphone (Google Authenticator, Microsoft Authenticator, FreeOTP…). Installez-la avant de continuer." ok="Continuer" attente="Vérification…" :envoyer="demarrer">
    <Champ v-slot="{ id }" libelle="Mot de passe actuel"><input :id="id" v-model="f.current" name="current" type="password" maxlength="200" autocomplete="current-password"></Champ>
    <template #gauche><Bouton @click="vers('')">Retour</Bouton></template>
  </FormFenetre>
  <FormFenetre v-else-if="etape === 'scan'" key="scan" reste titre="Activer la double authentification" texte="Scannez ce QR code avec l'application, puis saisissez le code qu'elle affiche." ok="Activer" attente="Vérification…" :envoyer="activer">
    <div class="adm-qr"><CodeQr :svg="cle?.qr" /></div>
    <div class="field"><b class="adm-libelle">Sans appareil photo, saisissez cette clé dans l'application</b><code class="code-clair" tabindex="0">{{ cle?.secret }}</code></div>
    <a :href="cle?.uri">Ouvrir dans l'application de ce téléphone</a>
    <Champ v-slot="{ id }" libelle="Code affiché par l'application"><input :id="id" v-model="f.code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></Champ>
    <template #gauche><Bouton @click="vers('')">Retour</Bouton></template>
  </FormFenetre>
  <FormFenetre v-else-if="etape === 'arreter'" key="arreter" reste danger titre="Désactiver la double authentification" texte="L'espace client ne demandera plus que le mot de passe. Vos codes de secours ne vaudront plus." ok="Désactiver" attente="Vérification…" :envoyer="desactiver">
    <Champ v-slot="{ id }" libelle="Mot de passe actuel"><input :id="id" v-model="f.current" name="current" type="password" maxlength="200" autocomplete="current-password"></Champ>
    <Champ v-slot="{ id }" libelle="Code de l'application ou code de secours"><input :id="id" v-model="f.code" name="code" autocomplete="one-time-code" maxlength="14"></Champ>
    <template #gauche><Bouton @click="vers('')">Retour</Bouton></template>
  </FormFenetre>
  <FormFenetre v-else key="nouveaux" reste titre="Nouveaux codes de secours" texte="Dix nouveaux codes remplacent les anciens, qui ne vaudront plus." ok="Créer les codes" attente="Création…" :envoyer="renouveler">
    <Champ v-slot="{ id }" libelle="Mot de passe actuel"><input :id="id" v-model="f.current" name="current" type="password" maxlength="200" autocomplete="current-password"></Champ>
    <template #gauche><Bouton @click="vers('')">Retour</Bouton></template>
  </FormFenetre>
</template>
