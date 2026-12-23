<!-- Console centrale : rattacher cette passerelle, ou suivre et régler la liaison existante (commandes permises, adresse, détachement) -->
<script setup>
import { computed, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { del, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { aller } from '../../coque/navigation.js';
import { cloud, dateHeure, ilYA } from './passerelles.js';

const lu = useLecture('/sites', 15000);
const v = computed(() => lu.v), l = computed(() => (v.value?.link?.linked ? v.value.link : null)), etat = computed(() => cloud(v.value));
const adresse = ref(''), occupe = ref(''), erreur = ref('');
watch(() => l.value?.siteUrl, (u) => (adresse.value = u || ''), { immediate: true });
const lignes = computed(() => [
  ['Console', [l.value.console.name, l.value.console.host, l.value.console.pinned && 'certificat vérifié'].filter(Boolean).join(' · ')],
  ['Rattachement', `${dateHeure(l.value.linkedAt)}${l.value.linkedBy ? ` par ${l.value.linkedBy}` : ''} · sous le nom « ${l.value.siteLabel || v.value.consoleName} »`],
  ['Dernier envoi réussi', l.value.lastOk ? ilYA(l.value.lastOk) : "Aucun pour l'instant"],
  ...(l.value.lastError ? [['Dernière erreur', `${l.value.lastError} (${ilYA(l.value.lastErrorAt)})`]] : []),
  ...(l.value.lastCommand ? [['Dernière commande reçue', `${ilYA(l.value.lastCommand.at)} · ${l.value.lastCommand.ok ? 'exécutée' : 'refusée'}`]] : [])]);
async function faire(quoi, action, dit) {
  occupe.value = quoi; erreur.value = '';
  try { await action(); toast(dit); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
}
const options = async (corps) => lu.poser({ ...v.value, link: await post('/sites/link/options', corps) });
const commandes = (on) => faire('commandes', () => options({ commands: on }), on ? 'La console peut maintenant allumer et éteindre les équipements de ce site' : 'Commandes de la console refusées');
const enregistrer = () => faire('adresse', () => options({ siteUrl: adresse.value.trim() }), 'Adresse enregistrée');
const detacher = () => faire('detacher', async () => { await del('/sites/link'); await lu.recharger(); }, 'Ce site est détaché de la console');
</script>

<template>
  <SectionTitre titre="Console centrale"><Bouton v-if="v?.sites.length" ico="building" @click="aller('sites')">Voir les passerelles suivies</Bouton></SectionTitre>
  <Etat v-if="!v" :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" />
  <Panneau v-else-if="l" id="liaison-console" :titre="`Rattachée à « ${l.console.name} »`" sous="Cette passerelle envoie son état chaque minute, et tout de suite quand une alerte apparaît ou disparaît.">
    <template #tete><Pastille :ton="etat.ton">{{ etat.etat }}</Pastille></template>
    <p v-if="l.revoked" class="warn">La console a retiré ce site : plus rien n'est envoyé. Détachez-le, puis rattachez-le avec une nouvelle clé si besoin.</p>
    <LigneReglage v-for="[t, x] in lignes" :key="t" :titre="t" :texte="x" />
    <LigneReglage titre="Commandes de la console" texte="Permet aux comptes de la console d'allumer et d'éteindre les équipements de ce site. Chaque commande est inscrite au journal de ce site avec le nom de son auteur."><Interrupteur :actif="Boolean(l.commands)" libelle="Permettre les commandes de la console" :occupe="occupe === 'commandes'" @basculer="commandes" /></LigneReglage>
    <form novalidate @submit.prevent="enregistrer"><Champ v-slot="{ id }" libelle="Adresse de cet espace client pour la console (facultatif)" aide="Si la console peut joindre ce site (même réseau ou VPN), elle affiche un lien « Ouvrir son espace client ». Il faut alors un compte sur ce site."><span class="avec-bouton"><input :id="id" v-model="adresse" name="siteUrl" spellcheck="false" autocomplete="off" placeholder="ex. https://192.168.1.20:3443"><Bouton type="submit" :occupe="occupe === 'adresse'">Enregistrer l'adresse</Bouton></span></Champ></form>
    <div class="rang"><BoutonConfirme ico="logout" question="Confirmer le détachement" :occupe="occupe === 'detacher'" @confirme="detacher">Détacher de la console</BoutonConfirme></div>
    <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
  </Panneau>
  <Panneau v-else id="liaison-console" :titre="v.sites.length ? 'Cette passerelle est la console centrale' : 'Plusieurs passerelles'" sous="Une passerelle par lieu, et une console centrale qui les regroupe : état de chaque site, alertes, consommation, économies, coupures de courant, alarme et sauvegardes sur un seul écran.">
    <ul class="aide adm-etapes"><li>Ce sont les sites qui appellent la console, en HTTPS : rien n'est à ouvrir sur les sites. La console doit être joignable depuis chaque site (même réseau, VPN, ou port HTTPS de la box redirigé vers elle).</li>
      <li>Rattachement par une clé à usage unique, valable 24 heures, qui contient l'empreinte du certificat de la console : un site ne parle qu'à la bonne console.</li>
      <li>Les commandes à distance (allumer, éteindre) restent refusées tant que l'administrateur du site ne les permet pas.</li></ul>
    <p v-if="!v.https" class="warn">HTTPS n'est pas en service sur cette passerelle : activez-le d'abord pour qu'elle devienne une console.</p>
    <div class="rang espace-haut"><Bouton ico="plus" @click="ouvrir('cle-site')">{{ v.sites.length ? 'Ajouter une passerelle' : 'Faire de cette passerelle la console : ajouter une passerelle' }}</Bouton><Bouton v-if="!v.sites.length" ico="link" @click="ouvrir('rattacher-console')">Rattacher à une console</Bouton></div>
  </Panneau>
</template>
