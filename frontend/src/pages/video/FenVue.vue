<!-- Vue agrandie d'une caméra : vidéo du flux principal (sinon une image par seconde), état, sorties ; dans l'espace client,
     connexion, lien du flux et accès aux autres fenêtres. La supervision ne montre ni adresse ni identifiant. -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Fenetre from '../../ui/Fenetre.vue';
import Interrupteur from '../../ui/Interrupteur.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import Segments from '../../ui/Segments.vue';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import Vignette from '../../blocs/Vignette.vue';
import { plural } from '../../commun/outils.js';
import { SUPERVISION, copier, enc, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { basculer, cleRelais, enCours } from '../../etat/relais.js';
import { droits } from '../../etat/session.js';
import NotesCamera from './NotesCamera.vue';
import { AFFICHAGES, affichage, camera, etatCamera, fluxCamera, imageReglable, modele, protocole, sorties } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const c = computed(() => camera(p.ctx.id));
const mode = ref(affichage.value);
const deuxModes = computed(() => S.video.running && c.value.live && c.value.hasSnapshot);
const sous = computed(() => [c.value.room, modele(c.value), !c.value.restricted && (c.value.method === 'onvif' ? 'ONVIF' : 'RTSP')].filter(Boolean).join(' · '));
const relais = computed(() => sorties(c.value));
const client = computed(() => !SUPERVISION && droits.operer && !c.value.restricted);
const connexion = computed(() => [c.value.host, c.value.boxName && `boîtier « ${c.value.boxName} »`, protocole(c.value), c.value.firmware && `version ${c.value.firmware}`, c.value.username && `identifiant ${c.value.username}`].filter(Boolean).join(' · '));

const lien = ref(null);
async function copierLien() {
  const fait = 'Lien copié. Le lecteur vidéo demandera le mot de passe de la caméra.', r = await copier(c.value.rtspUrl, fait);
  if (r === fait) { toast(fait); return; }
  // Presse-papiers absent hors HTTPS et localhost : le lien est sélectionné à la place
  const s = getSelection(), plage = document.createRange();
  plage.selectNodeContents(lien.value); s.removeAllRanges(); s.addRange(plage);
  toast('Lien sélectionné : copiez-le avec Ctrl+C (Cmd+C sur Mac).');
}
const cherche = ref(false);
async function chercherSorties() {
  cherche.value = true;
  try { const n = (await post(`/cameras/${enc(p.ctx.id)}/relays`)).relays.length; toast(n ? `${n} ${plural(n, 'sortie relais trouvée', 'sorties relais trouvées')}` : 'Cette caméra ne déclare aucune sortie relais'); await rafraichir(); }
  catch (e) { toast(e.message); } finally { cherche.value = false; }
}
</script>

<template>
  <Fenetre v-if="!c" titre="Caméra introuvable" texte="Elle n'est plus sur la plateforme, ou votre compte n'y a pas accès."><template #actions><Bouton @click="fermer">Fermer</Bouton></template></Fenetre>
  <Fenetre v-else large :titre="c.name" :texte="sous">
    <Vignette :c="c" :direct="mode === 'live' ? 'main' : ''" :rythme="1000" commandes />
    <LigneReglage titre="État" :texte="etatCamera(c).texte"><Segments v-if="deuxModes" v-model="mode" :options="AFFICHAGES" libelle="Affichage de la caméra" /><Pastille v-else :ton="etatCamera(c).ton">{{ etatCamera(c).texte }}</Pastille></LigneReglage>
    <NotesCamera :c="c" />
    <template v-if="relais.length"><h3>Sorties relais</h3>
      <LigneReglage v-for="r in relais" :key="r.sub" :titre="r.nom" :texte="r.etat"><Interrupteur v-if="droits.operer" :actif="r.on" :libelle="r.label" :disabled="r.disabled" :occupe="enCours.has(cleRelais('cam', r.id, r.sub))" @basculer="basculer(r)" /></LigneReglage></template>
    <template v-if="client"><h3>Connexion</h3>
      <LigneReglage :titre="fluxCamera(c)" :texte="connexion"><Bouton v-if="c.webUrl && droits.administrer" ico="external" :href="c.webUrl" target="_blank" rel="noopener noreferrer">Interface de la caméra</Bouton></LigneReglage>
      <LigneReglage v-if="c.method === 'onvif' && !relais.length && droits.administrer" titre="Sorties relais" texte="Aucune connue. La recherche les demande à la caméra."><Bouton ico="search" :occupe="cherche" @click="chercherSorties">{{ cherche ? 'Recherche…' : 'Rechercher les sorties relais' }}</Bouton></LigneReglage>
      <template v-if="c.rtspUrl"><div class="setting-row vid-lien"><div><b>Lien du flux (VLC, enregistreur)</b><code ref="lien" class="code-clair">{{ c.rtspUrl }}</code></div><Bouton ico="copy" @click="copierLien">Copier le lien</Bouton></div></template></template>
    <template #actions><template v-if="client"><Bouton ico="move" @click="ouvrir('camera-controle', { id: c.id })">Contrôler</Bouton><Bouton v-if="droits.gerer && imageReglable(c)" ico="sun" @click="ouvrir('camera-image', { id: c.id })">Réglages d'image</Bouton><Bouton v-if="droits.gerer" ico="edit" @click="ouvrir('modifier-camera', { id: c.id })">Modifier</Bouton></template><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
