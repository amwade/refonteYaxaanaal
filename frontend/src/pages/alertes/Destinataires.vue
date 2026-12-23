<!-- Destinataires (page channels) : les trois canaux de la maquette ; dessous, les destinataires, les canaux à régler, l'escalade et
     l'interrupteur général. Ni jeton ni mot de passe n'est rendu par la passerelle. -->
<script setup>
import { computed, reactive } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { plural } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { quand } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { nomSite } from '../../etat/site.js';
import { demander, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const l = useLecture('/notifications', 30000);
const v = computed(() => l.v);
const occupes = reactive(new Set());
const NIVEAUX = { critical: 'urgentes seulement', warning: 'urgentes et avertissements', info: 'toutes les alertes' };
const PORTEES = [['off', 'Aucune'], ['security', "Critiques d'alarme et de contrôle d'accès"], ['critical', 'Toutes les critiques']];

const noms = (canal) => v.value.recipients.filter((r) => r.channel === canal).map((r) => `${r.name}${r.enabled ? '' : ' (suspendu)'}`).join(', ') || 'Aucun destinataire';
const etatCanal = (ok, absent) => (!ok ? absent : v.value.enabled ? 'Connecté' : 'Connecté, envoi désactivé');
const canaux = computed(() => [['Application', 'Opérateurs autorisés', 'Active'], ['Telegram', noms('telegram'), etatCanal(v.value.telegram.configured, 'Non connecté')], ['E-mail', noms('email'), etatCanal(v.value.email.configured, 'Non réglé')]]);
const details = (r) => [r.channel === 'telegram' ? 'Telegram' : `E-mail · ${r.to}`, NIVEAUX[r.level], r.modules.length && r.modules.length < Object.keys(v.value.modules).length ? r.modules.map((m) => v.value.modules[m]).join(', ') : 'tous les modules', r.escalateAfter && `second niveau après ${r.escalateAfter} min`,
  r.report && 'bilan mensuel', r.backup && 'sauvegardes', r.sites && 'autres sites', r.localSites?.length && r.localSites.map(nomSite).join(', ')].filter(Boolean).join(' · ');
const enEchec = (r) => Boolean(r.lastError && (!r.lastOk || r.lastErrorAt > r.lastOk));
const envoi = (r) => (enEchec(r) ? `Échec ${quand(r.lastErrorAt)} : ${r.lastError}${r.queued ? ` · ${r.queued} ${plural(r.queued, 'message')} en attente, nouvel essai automatique` : ''}` : r.lastOk ? `Dernier envoi réussi ${quand(r.lastOk)}` : "Aucun envoi pour l'instant : faites un essai.");

async function agir(cle, faire, fait) {
  occupes.add(cle);
  try { l.poser(await faire()); toast(fait); } catch (e) { toast(e.message); await l.recharger(); } finally { occupes.delete(cle); }
}
const essai = (r) => agir(`essai ${r.id}`, () => post(`/notifications/recipients/${enc(r.id)}/test`), "Message d'essai envoyé : vérifiez sa réception.");
const suspendre = (r, enabled) => agir(r.id, () => post(`/notifications/recipients/${enc(r.id)}`, { enabled }), `${r.name} : envoi ${enabled ? 'repris' : 'suspendu'}`);
const portee = (scope) => agir('portee', () => post('/notifications/escalation', { scope }), 'Escalade des alertes réglée');
const activer = (enabled) => agir('envoi', () => post('/notifications', { enabled }), enabled ? 'Envoi des alertes activé' : 'Envoi des alertes désactivé : aucune alerte ne part plus');
const basculer = (on) => (on ? activer(true) : demander({ titre: "Désactiver l'envoi des alertes ?", texte: "Plus aucune alerte ne part par Telegram ni par e-mail, même une intrusion. Les alertes restent visibles dans l'application.", ok: 'Désactiver', danger: true }, () => activer(false)));
</script>

<template>
  <Entete titre="Destinataires" sous="Aperçu des canaux de notification existants." />
  <Etat v-if="!v" :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()" />
  <template v-else>
    <Tableau titre="Canaux de notification" :cols="['Canal', 'Destinataire', 'État']"><tr v-for="[c, d, e] in canaux" :key="c"><td>{{ c }}</td><td class="texte">{{ d }}</td><td>{{ e }}</td></tr></Tableau>
    <SectionTitre titre="Qui reçoit les alertes"><Bouton ico="plus" @click="ouvrir('destinataire')">Ajouter un destinataire</Bouton></SectionTitre>
    <div class="panel al-envois">
      <div class="defile">
        <div v-for="r in v.recipients" :key="r.id" class="setting-row"><div><b><button type="button" class="nom-lien" @click="ouvrir('destinataire', { id: r.id })">{{ r.name }}</button></b><p class="small no-margin">{{ details(r) }}</p><p class="small no-margin" :class="{ warn: enEchec(r) }">{{ envoi(r) }}</p></div>
          <div class="rang"><Bouton ico="send" :occupe="occupes.has(`essai ${r.id}`)" @click="essai(r)">Envoyer un essai</Bouton><Bouton ico="edit" @click="ouvrir('destinataire', { id: r.id })">Modifier</Bouton><Interrupteur :actif="r.enabled" :occupe="occupes.has(r.id)" :libelle="`Envoyer les alertes à ${r.name}`" @basculer="(on) => suspendre(r, on)" /></div></div>
      </div>
      <p v-if="!v.recipients.length" class="small no-margin">{{ v.telegram.configured || v.email.configured ? 'Aucun destinataire : les alertes restent dans l\'application.' : 'Connectez d\'abord un bot Telegram ou une messagerie ci-dessous, puis ajoutez un destinataire.' }}</p>
    </div>
    <Panneau class="espace-haut al-envois" titre="Réglages de l'envoi">
      <LigneReglage titre="Envoi des alertes" :texte="v.enabled ? 'Les alertes à traiter partent même quand personne ne regarde l\'écran.' : 'Désactivé : aucune alerte ne part.'"><Interrupteur :actif="v.enabled" :occupe="occupes.has('envoi')" libelle="Envoi des alertes" @basculer="basculer" /></LigneReglage>
      <LigneReglage titre="Telegram" :texte="v.telegram.configured ? `Bot connecté : ${[v.telegram.botName, v.telegram.bot].filter(Boolean).join(' ')}` : 'Aucun bot connecté.'"><Bouton @click="ouvrir('telegram')">{{ v.telegram.configured ? 'Régler' : 'Connecter un bot' }}</Bouton></LigneReglage>
      <LigneReglage titre="E-mail" :texte="v.email.configured ? `Envoi par ${v.email.host}, expéditeur ${v.email.fromAddress}` : 'Aucun serveur d\'envoi renseigné.'"><Bouton @click="ouvrir('messagerie')">Régler</Bouton></LigneReglage>
      <LigneReglage titre="Escalade des alertes sans réponse" texte="Une alerte que personne n'a prise en charge part au second niveau, une seule fois, après le délai de chaque destinataire."><select class="champ" aria-label="Alertes concernées par l'escalade" :value="v.escalation?.scope" :disabled="occupes.has('portee')" @change="portee($event.target.value)"><option v-for="[k, t] in PORTEES" :key="k" :value="k">{{ t }}</option></select></LigneReglage>
    </Panneau>
    <p class="notice">Une intrusion ou une porte forcée part aussitôt ; un appareil injoignable après 2 minutes ; un équipement en marche hors horaires après 5 minutes ; le reste après 15 secondes à 1 minute. Chaque alerte part une fois, puis son retour à la normale. Aucun nom de personne ni adresse IP dans les messages. Sans Internet, l'envoi est réessayé pendant une heure.</p>
  </template>
</template>
