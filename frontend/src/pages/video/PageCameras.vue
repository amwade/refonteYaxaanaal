<!-- Vidéosurveillance (cas « cameras » de advancedPage) : les vignettes du site, puis l'affichage et la reconnaissance -->
<script setup>
import { computed, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Segments from '../../ui/Segments.vue';
import { ouvrir } from '../../ui/fenetres.js';
import Cameras from '../../blocs/Cameras.vue';
import { nf, plural } from '../../commun/outils.js';
import { parametre } from '../../coque/navigation.js';
import { SUPERVISION } from '../../etat/api.js';
import { S, cameras } from '../../etat/donnees.js';
import { compteLimite, droits } from '../../etat/session.js';
import { AFFICHAGES, affichage, camera, choisirAffichage, noteVideo } from './textes.js';
import Reconnaissance from './Reconnaissance.vue';

// Au-delà d'un écran de vignettes : recherche par nom, pièce, et dans l'espace client par marque et modèle
const recherche = ref('');
const vues = computed(() => { const q = recherche.value.trim().toLowerCase(); return q ? cameras.value.filter((c) => [c.name, c.room, ...(SUPERVISION ? [] : [c.manufacturer, c.model])].filter(Boolean).join(' ').toLowerCase().includes(q)) : cameras.value; });
const enLigne = computed(() => cameras.value.filter((c) => c.online).length);
const sous = computed(() => {
  const n = cameras.value.length;
  return `Mur de caméras · ${n ? `${nf(enLigne.value)} ${plural(enLigne.value, 'caméra')} en ligne sur ${nf(n)}` : 'aucune caméra sur ce site'}${droits.operer ? '' : ' · lecture seule'}.`;
});
// Images de personnes et plaques : espace client seulement ; le serveur ferme ces routes à un compte limité par site
const reconnaissance = computed(() => !SUPERVISION && droits.operer && !compteLimite.value);
const reco = ref(null);
const allerReconnaissance = () => { const e = reco.value; e?.scrollIntoView({ block: 'start' }); e?.focus({ preventScroll: true }); };

// #cameras/<id> : lien du mur de caméras, une seule ouverture par adresse
watch([parametre, () => S.lu], ([id, lu]) => {
  if (!id || !lu) return;
  parametre.value = '';
  const c = camera(id);
  if (c) ouvrir(droits.gerer && !c.restricted ? 'camera-image' : 'camera-vue', { id });
}, { immediate: true, flush: 'post' });
</script>

<template>
  <Entete titre="Vidéosurveillance" :sous="sous"><div v-if="cameras.length || droits.administrer" class="meter-actions"><Bouton v-if="reconnaissance && cameras.length" ico="eye" @click="allerReconnaissance">Reconnaissance</Bouton><Bouton v-if="cameras.length" ico="screen" href="/mur-cameras">Mur de caméras</Bouton><Bouton v-if="droits.administrer" ico="plus" primaire @click="ouvrir('ajouter-camera')">Ajouter une caméra</Bouton></div></Entete>
  <Etat v-if="!S.lu" :charge="S.gw !== 'down'" :erreur="S.gw === 'down' ? 'La passerelle ne répond pas. Nouvel essai automatique toutes les 5 secondes.' : ''" attente="Lecture des caméras…" />
  <template v-else>
    <div v-if="cameras.length > 4" class="filterbar"><input v-model="recherche" type="search" placeholder="Rechercher une caméra…" aria-label="Rechercher une caméra"></div>
    <div v-if="cameras.length && !vues.length" class="panel empty">Aucune caméra ne correspond à la recherche.</div>
    <Cameras v-else-if="cameras.length" :liste="vues" :direct="affichage === 'live' ? 'sub' : ''" />
    <div v-else class="panel empty">Aucune caméra sur ce site.{{ droits.administrer ? ' « Ajouter une caméra » cherche celles du réseau.' : '' }}</div>
    <section v-if="cameras.length" class="panel espace-haut"><LigneReglage titre="Affichage des caméras" :texte="noteVideo"><Segments v-if="S.video.running" :model-value="affichage" :options="AFFICHAGES" libelle="Affichage des caméras" @update:model-value="choisirAffichage" /></LigneReglage></section>
    <div v-if="reconnaissance" ref="reco" tabindex="-1" class="vid-ancre"><Reconnaissance /></div>
  </template>
</template>
