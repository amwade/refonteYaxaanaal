<!-- Mon compte : mot de passe, double authentification, et comptes des autres personnes de l'éditeur -->
<script setup>
import { onMounted, ref } from 'vue';
import { api } from '../api.js';
import { agir, charger, chargerMoi, etat, ouvrir } from '../etat.js';
import { heure } from '../format.js';
import Cadre from '../briques/Cadre.vue';
import Ligne from '../briques/Ligne.vue';

const comptes = ref(null), erreur = ref('');
onMounted(async () => {
  try { const [, r] = await Promise.all([chargerMoi(), api('GET', '/comptes')]); comptes.value = r.accounts; } catch (e) { erreur.value = e.message; }
});
const demander = (props) => ouvrir('demande', { props });
const motDePasse = (nom, libelle, aide) => ({ nom, libelle, type: 'password', max: 200, aide });
const actuel = motDePasse('current', 'Mot de passe actuel');
const montrerCodes = (codes) => ouvrir('secret', { props: { titre: 'Codes de secours', texte: 'Chaque code remplace une fois le téléphone perdu. Gardez-les hors de ce poste : ils ne seront plus affichés.', valeur: codes.join('\n') } });

const changer = () => demander({ titre: 'Changer mon mot de passe', texte: 'Vos autres sessions seront fermées.', champs: [actuel, motDePasse('password', 'Nouveau mot de passe', '8 caractères au moins')], envoyer: (v) => agir('POST', '/auth/password', v) });
const activer = () => demander({ titre: 'Double authentification', bouton: 'Continuer', texte: 'Un code à 6 chiffres, donné par une application sur votre téléphone, sera demandé après le mot de passe.', champs: [actuel],
  envoyer: async (v) => { const r = await api('POST', '/auth/2fa/start', v); ouvrir('double-auth', { props: { ...r, montrerCodes } }); } });
const desactiver = () => demander({ titre: 'Désactiver la double authentification', bouton: 'Désactiver', champs: [actuel, { nom: 'code', libelle: 'Code de l’application ou code de secours', max: 20 }], envoyer: async (v) => { await agir('POST', '/auth/2fa/disable', v); await chargerMoi(); } });
const nouveauxCodes = () => demander({ titre: 'Nouveaux codes de secours', bouton: 'Créer les codes', texte: 'Les anciens codes ne serviront plus.', champs: [actuel], envoyer: async (v) => { const r = await api('POST', '/auth/2fa/codes', v); charger(); montrerCodes(r.codes); } });

const ajouter = () => demander({ titre: 'Ajouter un compte de la console', texte: 'Ce compte aura tous les droits sur la console : clients, prix, factures, comptes.',
  champs: [{ nom: 'name', libelle: 'Nom et prénom', max: 60 }, { nom: 'username', libelle: 'Identifiant', max: 32, aide: 'Lettres sans accent, chiffres, point ou tiret' }, motDePasse('password', 'Mot de passe', '8 caractères au moins, à remettre à la personne')], envoyer: (v) => agir('POST', '/comptes', v) });
const reinitialiser = (c) => demander({ titre: 'Réinitialiser un mot de passe', texte: `Les sessions de ${c.name} seront fermées.`, champs: [motDePasse('password', 'Nouveau mot de passe', '8 caractères au moins')], envoyer: (v) => agir('POST', `/comptes/${c.username}/mot-de-passe`, v) });
const retirer2fa = (c) => demander({ titre: 'Retirer la double authentification', bouton: 'Retirer', texte: `À faire seulement si ${c.name} a perdu son téléphone et ses codes de secours. Vérifiez d’abord son identité.`, envoyer: () => agir('DELETE', `/comptes/${c.username}/2fa`) });
const supprimer = (c) => demander({ titre: 'Supprimer un compte', bouton: 'Supprimer', texte: `${c.name} ne pourra plus ouvrir la console. Ses actions restent au journal d’audit.`, envoyer: () => agir('DELETE', `/comptes/${c.username}`) });
</script>

<template>
  <Cadre titre="Mon compte">
    <template v-if="etat.moi">
      <Ligne nom="Nom">{{ etat.moi.name }}</Ligne>
      <Ligne nom="Identifiant">{{ etat.moi.username }}</Ligne>
      <Ligne nom="Profil">Super admin</Ligne>
      <Ligne nom="Mot de passe"><button type="button" class="link" @click="changer">Changer</button></Ligne>
      <Ligne nom="Double authentification"><template v-if="etat.moi.totp">Activée <button type="button" class="link" @click="desactiver">Désactiver</button></template><template v-else>Désactivée <button type="button" class="link" @click="activer">Activer</button></template></Ligne>
      <Ligne v-if="etat.moi.totp" nom="Codes de secours restants">{{ etat.moi.backupLeft }} <button type="button" class="link" @click="nouveauxCodes">Remplacer</button></Ligne>
    </template>
    <h3>Comptes de la console</h3>
    <p v-if="erreur" role="alert">{{ erreur }}</p>
    <p v-else-if="!comptes" role="status">Lecture des comptes…</p>
    <div v-for="c in comptes" :key="c.username" class="passerelle">
      <div class="line"><span>{{ c.name }}<template v-if="c.username === etat.moi?.username"> (vous)</template></span>
        <span v-if="c.username !== etat.moi?.username"><button type="button" class="link" @click="reinitialiser(c)">Mot de passe</button><button v-if="c.totp" type="button" class="link" @click="retirer2fa(c)">Retirer la double authentification</button><button type="button" class="link" @click="supprimer(c)">Supprimer</button></span></div>
      <p>{{ c.username }} · double authentification {{ c.totp ? 'activée' : 'désactivée' }} · {{ c.lastLogin ? `dernière connexion le ${heure(c.lastLogin)}` : 'jamais connecté' }}</p>
    </div>
    <button type="button" class="btn" @click="ajouter">Ajouter un compte</button>
  </Cadre>
</template>
