<!-- Utilisateurs et rôles (cas « users » de la maquette) : le tableau des rôles, puis les comptes, leur sécurité et l'accès depuis Internet -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { nf, plural } from '../../commun/outils.js';
import { del, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { session } from '../../etat/session.js';
import { plusieursSites, sites } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import AccesInternet from './AccesInternet.vue';
import { ROLES, jourHeure, jusque } from './comptes.js';

const lu = useLecture('/auth/accounts', 30000), v = computed(() => lu.v);
const moi = computed(() => session.me), fige = computed(() => Boolean(moi.value?.support)); // l'accès support ne touche à aucun compte
const comptes = computed(() => v.value.accounts.filter((a) => !a.support)), support = computed(() => v.value.accounts.find((a) => a.support));
function sitesDe(a) {
  if (!v.value.sites.length && !plusieursSites.value) return '';
  if (!a.sites) return 'Tous les sites';
  return a.sites.map((id) => (id === 'local' ? (plusieursSites.value ? 'Tous les sites de cette passerelle' : 'Ce site') : id.startsWith('local:') ? sites.value.find((s) => s.id === id.slice(6))?.name : v.value.sites.find((s) => s.id === id)?.name) || 'Site retiré').join(', ') || 'Aucun site';
}
const consigne = computed(() => {
  const p = v.value.policy, n = p.adminsWithout;
  return p.require2faAdmins ? `Un administrateur sans double authentification doit l'activer à sa prochaine connexion.${n ? ` ${nf(n)} ${plural(n, "administrateur ne l'a", "administrateurs ne l'ont")} pas encore.` : ''}`
    : comptes.value.find((a) => a.username === moi.value?.username)?.totp ? "Chaque administrateur qui ne l'a pas devra l'activer à sa prochaine connexion." : "Activez-la d'abord sur votre propre compte (Mon compte).";
});
const etatSupport = computed(() => {
  const s = support.value;
  return !s ? 'Aucun accès ouvert. Ouvrez-en un pour quelques jours quand le fournisseur doit intervenir sur la passerelle.'
    : `Ouvert jusqu'au ${jusque(s.expiresAt)} · ${s.roleLabel.toLowerCase()} · ${s.lastLogin ? `dernière connexion le ${jourHeure(s.lastLogin)}` : "aucune connexion pour l'instant"}${s.sessions ? ` · ${nf(s.sessions)} ${plural(s.sessions, 'session ouverte', 'sessions ouvertes')}` : ''}`;
});
const occupe = ref(''), erreur = ref('');
async function faire(quoi, action, dit) {
  occupe.value = quoi; erreur.value = '';
  try { await action(); toast(dit); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
}
const exiger = (on) => faire('2fa', async () => { const policy = await post('/auth/policy', { require2faAdmins: on }); lu.poser({ ...v.value, policy }); }, on ? 'Double authentification exigée des administrateurs' : "La double authentification n'est plus exigée des administrateurs");
const fermerSupport = () => faire('support', async () => { await del('/auth/support'); await lu.recharger(); }, 'Accès support fermé');
</script>

<template>
  <Entete titre="Utilisateurs et rôles" sous="Comptes de l'espace client, droits de chaque rôle et sécurité des connexions." />
  <Tableau titre="Rôles" :cols="['Rôle', 'Périmètre', 'Permissions']"><tr v-for="r in ROLES" :key="r.id"><td>{{ r.nom }}</td><td>{{ r.perimetre }}</td><td class="texte">{{ r.texte }}</td></tr></Tableau>
  <SectionTitre titre="Comptes"><Bouton v-if="v && !fige" ico="plus" @click="ouvrir('nouveau-compte')">Ajouter un compte</Bouton></SectionTitre>
  <Etat v-if="!v" :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" />
  <template v-else>
    <Tableau id="comptes" titre="Comptes" :cols="['Nom', 'Identifiant', 'Rôle', 'Double authentification', 'Créé', 'Dernière connexion', 'Sessions', { t: 'Action', cache: true }]">
      <tr v-for="a in comptes" :key="a.username">
        <td><b>{{ a.name }}</b> <Pastille v-if="a.username === moi?.username">Vous</Pastille><template v-if="a.email"><br><span class="small">{{ a.email }}</span></template></td><td>{{ a.username }}</td>
        <td>{{ a.roleLabel }}<template v-if="sitesDe(a)"><br><span class="small">{{ sitesDe(a) }}</span></template></td>
        <td><Pastille :ton="a.totp ? 'good' : ''">{{ a.totp ? 'Activée' : 'Non activée' }}</Pastille><template v-if="a.totp && a.backupLeft <= 3"><br><span class="small warn">{{ nf(a.backupLeft) }} {{ plural(a.backupLeft, 'code de secours restant', 'codes de secours restants') }}</span></template></td>
        <td>{{ jourHeure(a.createdAt) }}<template v-if="a.createdBy"><br><span class="small">par {{ a.createdBy }}</span></template></td><td>{{ jourHeure(a.lastLogin) }}</td><td>{{ nf(a.sessions) }}</td>
        <td class="droite"><Bouton v-if="a.username === moi?.username" @click="ouvrir('mon-compte')">Mon compte</Bouton><Bouton v-else-if="!fige" @click="ouvrir('modifier-compte', { compte: a, sites: v.sites })">Modifier</Bouton></td>
      </tr>
    </Tableau>
    <p class="aide">Changer le rôle d'une personne ferme ses sessions ouvertes. Il reste toujours au moins un administrateur, et personne ne change son propre rôle. Une session se ferme après 30 minutes sans activité, et au plus tard 12 heures après la connexion. Après 5 essais erronés (mot de passe ou code), le poste est bloqué 5 minutes.</p>
    <SectionTitre titre="Sécurité des comptes" />
    <div id="securite-comptes" class="panel">
      <p v-if="fige" class="aide no-margin">L'accès support ne crée, ne modifie ni ne supprime aucun compte et ne change pas ces réglages.</p>
      <LigneReglage titre="Double authentification exigée des administrateurs" :texte="consigne"><Interrupteur :actif="Boolean(v.policy.require2faAdmins)" libelle="Double authentification exigée des administrateurs" :disabled="fige" :occupe="occupe === '2fa'" @basculer="exiger" /></LigneReglage>
      <LigneReglage titre="Mot de passe oublié" :texte="v.mail ? `Un code de réinitialisation part à l'adresse e-mail du compte, par la messagerie réglée dans Alertes, Destinataires.` : `La réinitialisation par e-mail sera en service une fois la messagerie réglée dans Alertes, Destinataires. D'ici là, un administrateur réinitialise le mot de passe.`"><Pastille :ton="v.mail ? 'good' : ''">{{ v.mail ? 'En service' : 'Messagerie non réglée' }}</Pastille></LigneReglage>
      <LigneReglage titre="Accès support" :texte="etatSupport"><template v-if="!fige"><BoutonConfirme v-if="support" question="Confirmer la fermeture" :occupe="occupe === 'support'" @confirme="fermerSupport">Fermer l'accès maintenant</BoutonConfirme><Bouton v-else @click="ouvrir('acces-support')">Ouvrir un accès support</Bouton></template></LigneReglage>
      <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
    </div>
  </template>
  <AccesInternet />
</template>
