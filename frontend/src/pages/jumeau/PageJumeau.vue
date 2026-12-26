<!-- Jumeau numérique d'une pièce dans l'espace client : la vue commune, l'association et la position des repères, l'import et la publication -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Ico from '../../ui/Ico.vue';
import Panneau from '../../ui/Panneau.vue';
import Jumeau from './Jumeau.vue';
import Edition from './Edition.vue';
import { enc, post } from '../../etat/api.js';
import { enMarche, pieceChoisie } from '../../etat/equipements.js';
import { droits } from '../../etat/session.js';
import { site } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { plural } from '../../commun/outils.js';
import { SOUTENU } from './fichiers.js';
import { poserFiche, useJumeaux } from './jumeau.js';
import { usePlacement } from './placement.js';

const jumeaux = useJumeaux(), { acces, aRanger, fiche, lecture, ouvrirPiece } = jumeaux;
const placement = usePlacement(fiche, lecture), vue = ref(null), occupe = ref('');
const gere = computed(() => Boolean(fiche.value?.manage));
const ctx = (plus = {}) => ({ fiche: fiche.value, lecture, ...plus });
const tour = ref(0); // fichiers remis en place : la vue est relue
const importer = (cible = '') => ouvrir('jumeau-importer', { ouvrirPiece, cible, piece: pieceChoisie.value, relireVue: () => { tour.value++; } });
const associer = (x) => ouvrir('jumeau-associer', ctx({ id: x.id }));
const garderVue = () => ouvrir('jumeau-vue', ctx({ point: vue.value.moteur.vueCourante() }));
const relais = (reperes) => reperes.filter((x) => x.d?.relay && enMarche(x.d));
// « Tout éteindre » : les équipements associés à cette pièce, rien d'autre ; la fenêtre en montre la liste avant d'agir
const eteindre = (reperes) => ouvrir('eteindre', { titre: `Tout éteindre · ${fiche.value.name}`, ids: reperes.filter((x) => x.d).map((x) => x.d.id), tout: true });
async function faire(quoi, chemin, corps, dit) {
  if (occupe.value) return;
  occupe.value = quoi;
  try { await poserFiche(lecture, await post(`/twins/${enc(fiche.value.id)}/${chemin}`, corps)); toast(dit); } catch (e) { toast(e.message); } finally { occupe.value = ''; }
}
</script>

<template>
  <Jumeau :key="tour" ref="vue" :jumeaux="jumeaux" :placement="gere ? placement : null">
    <template #actions><div class="rang jumeau-actions"><Bouton v-if="droits.administrer" ico="users" @click="ouvrir('jumeau-comptes', { site })">Comptes autorisés</Bouton><Bouton v-if="gere" ico="settings" @click="ouvrir('jumeau-gerer', ctx({ importer }))">Gérer la pièce</Bouton></div></template>
    <template #refus="{ raison }"><Bouton v-if="raison === 'grant' && droits.administrer" primaire ico="users" @click="ouvrir('jumeau-comptes', { site })">Choisir les comptes autorisés</Bouton><p v-else-if="raison === 'grant'" class="small no-margin">Un administrateur peut l'ouvrir depuis cette page.</p></template>
    <template #aucun="{ piece }"><p>Aucun jumeau numérique pour « {{ piece.nom }} ».</p><template v-if="droits.gerer"><p class="small">{{ SOUTENU }}</p><Bouton primaire ico="upload" @click="importer()">Importer cette pièce</Bouton></template></template>
    <template #avis="{ fiche: f }"><template v-if="gere">
      <div v-if="f.archived" class="offline-banner" role="status"><span><b>Pièce archivée.</b> Elle n'est plus montrée aux autres comptes ni dans la supervision.</span><span class="banniere-actions"><Bouton :occupe="occupe === 'archive'" @click="faire('archive', 'archive', { archived: false }, 'Pièce sortie des archives')">Sortir des archives</Bouton></span></div>
      <div v-else-if="f.published !== f.model.v" class="offline-banner" role="status"><span><b>Brouillon, version {{ f.model.v }}.</b> {{ f.published ? `Les autres comptes voient encore la version ${f.published}.` : 'Seuls les gestionnaires habilités la voient. Associez les équipements, contrôlez la vue, puis publiez.' }}</span><span class="banniere-actions"><BoutonConfirme v-if="f.undo" ico="left" question="Annuler l'import ?" :occupe="occupe === 'undo'" @confirme="faire('undo', 'undo', {}, 'Import annulé')">Annuler l'import</BoutonConfirme><Bouton primaire ico="check" :occupe="occupe === 'publish'" @click="faire('publish', 'publish', { v: f.model.v }, `Version ${f.model.v} publiée`)">Publier</Bouton></span></div>
      <div v-if="f.marks.some((m) => m.state === 'check') && !placement.e.actif" class="offline-banner" role="status"><span><b>Positions à contrôler.</b> Le scan a changé : vérifiez chaque repère avant de publier.</span><span class="banniere-actions"><Bouton ico="pin" @click="placement.activer(true)">Contrôler</Bouton></span></div>
      <div v-if="f.model.floor?.overlap && !f.model.furnished" class="offline-banner" role="status"><span><b>Sol du scan à corriger.</b> Ses triangles se recouvrent. {{ f.model.floor.fixable ? 'Une copie au sol redécoupé peut être créée ; le scan reçu ne change pas.' : 'Ce contour ne peut pas être redécoupé sans risque : le sol reste tel que reçu.' }}</span><span v-if="f.model.floor.fixable" class="banniere-actions"><Bouton @click="ouvrir('jumeau-gerer', ctx({ importer }))">Voir la correction</Bouton></span></div></template></template>
    <template #edition="{ fiche: f, enPlan }"><Edition v-if="gere && placement.e.actif" :fiche="f" :placement="placement" :en-plan="enPlan" @associer="associer" @reperes="ouvrir('jumeau-reperes', ctx())" /></template>
    <template #equipements><Bouton v-if="gere" ico="pin" :primaire="placement.e.actif" :aria-pressed="placement.e.actif" @click="placement.activer(!placement.e.actif)">{{ placement.e.actif ? 'Terminer' : 'Modifier les repères' }}</Bouton></template>
    <template #repere="{ x }"><div v-if="!placement.e.id" class="rang jumeau-gestes"><Bouton v-if="x.controler" ico="check" primaire :occupe="placement.e.occupe" @click="placement.confirmer([x.m])">Position correcte</Bouton><Bouton ico="link" @click="associer(x)">{{ x.m.deviceId ? 'Association' : 'Associer' }}</Bouton><Bouton ico="move" @click="placement.commencer(x.m)">Déplacer</Bouton>
      <Bouton v-if="x.m.moved" ico="refresh" :occupe="placement.e.occupe" @click="placement.initiale(x.m)">Position initiale</Bouton><BoutonConfirme v-if="x.m.own" ico="trash" question="Retirer ?" :occupe="placement.e.occupe" @confirme="placement.retirer(x.m)">Retirer</BoutonConfirme></div></template>
    <template #fiche="{ x }"><Bouton v-if="gere && !placement.e.actif && !x.d && !x.s" primaire ico="link" @click="associer(x)">{{ x.m.deviceId ? 'Choisir un autre équipement' : 'Associer un équipement' }}</Bouton></template>
    <template #pied="{ reperes }"><div v-if="droits.commander && relais(reperes).length" class="rang jumeau-fin"><Bouton ico="power" @click="eteindre(reperes)">Tout éteindre…</Bouton></div></template>
    <template #aucun-repere>{{ gere ? 'Aucun repère. « Modifier les repères » permet d’en ajouter.' : 'Aucun équipement sur cette pièce.' }}</template>
    <template #bas><Bouton v-if="gere && vue?.moteur" ico="eye" @click="garderVue">Enregistrer cette vue</Bouton></template>
  </Jumeau>
  <Panneau v-if="droits.gerer && aRanger.length" class="espace-haut" titre="Jumeaux sans pièce" sous="Aucune pièce de ce nom dans Domotique. Rangez-y un équipement, ou changez la pièce du jumeau dans « Gérer la pièce »."><div class="quick-links"><button v-for="x in aRanger" :key="x.id" type="button" class="quick-link" @click="ouvrirPiece(x.id)"><Ico n="cube" :s="18" /><span>{{ x.archived ? `${x.name} (archivé)` : x.name }}</span><Ico n="arrow" :s="15" /></button></div></Panneau>
  <span class="sr" role="status">{{ fiche && gere && fiche.toLink ? `${fiche.toLink} ${plural(fiche.toLink, 'repère')} à associer` : '' }}</span>
</template>
