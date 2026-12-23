<!-- Accès à distance et HTTPS : certificat, adresses, connexion exigée pour la supervision -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Etat from '../../ui/Etat.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { EN_LIGNE, copier } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';

defineProps({ occupe: Boolean });
defineEmits(['connexion']);
const https = useLecture('/https', 60000), v = computed(() => https.v);
const etat = computed(() => (!v.value.enabled ? ['warn', 'Désactivé', `La passerelle ne répond qu'en HTTP${v.value.error ? ` (${v.value.error})` : ''} : à réserver au réseau local.`]
  : !v.value.listening ? ['warn', 'Indisponible', `${v.value.error || 'Port occupé'}.`]
  : ['good', 'En service', `Port ${v.value.port}. ${v.value.mode === 'custom' ? 'Certificat fourni.' : "Chaque téléphone ou PC installe une fois le certificat de l'autorité locale de la passerelle, sinon le navigateur affiche une alerte de sécurité."}`]));
const lignes = computed(() => (!v.value.enabled ? [] : [
  ['Certificat', `Valable jusqu'au ${new Date(v.value.validTo).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}${v.value.ca ? ` · ${v.value.ca.name}` : ''}`],
  ...(v.value.ca ? [["Empreinte de l'autorité (SHA-256)", `${v.value.ca.fingerprint.split(':').slice(0, 8).join(':')}…`]] : []),
  ['Ce poste', v.value.secure ? 'Connecté en HTTPS' : 'Connecté en HTTP']]));
const copiee = ref('');
async function copie(a) { const t = await copier(a, 'Copiée'); if (t === 'Copiée') { copiee.value = a; setTimeout(() => (copiee.value = ''), 2500); } else toast(t); }
</script>

<template>
  <SectionTitre titre="Accès à distance et HTTPS"><Bouton ico="download" href="/certificat" target="_blank" rel="noopener">Installer le certificat</Bouton></SectionTitre>
  <Etat v-if="!v" :charge="https.charge" :erreur="https.erreur" @essayer="https.recharger()" />
  <Panneau v-else id="acces-https" balise="div">
    <LigneReglage titre="HTTPS" :texte="etat[2]"><Pastille :ton="etat[0]">{{ etat[1] }}</Pastille></LigneReglage>
    <LigneReglage v-for="[t, x] in lignes" :key="t" :titre="t" :texte="x" />
    <LigneReglage v-for="a in v.addresses" :key="a" titre="Adresse" :texte="a"><Bouton ico="copy" @click="copie(a)">{{ copiee === a ? 'Copiée' : 'Copier' }}</Bouton></LigneReglage>
    <LigneReglage titre="Connexion exigée pour la supervision, même sur le réseau local" texte="Depuis l'extérieur du réseau local, la supervision et la vidéo exigent toujours une connexion, et HTTPS."><Interrupteur :actif="Boolean(v.frontLogin)" libelle="Connexion exigée pour la supervision" :occupe="occupe" @basculer="$emit('connexion', $event)" /></LigneReglage>
    <p v-if="!EN_LIGNE" class="aide">Accès depuis l'extérieur : sur votre box, redirigez un port vers le port HTTPS de la passerelle, ou passez par un VPN. N'ouvrez jamais le port HTTP de la passerelle sur Internet.</p>
  </Panneau>
</template>
