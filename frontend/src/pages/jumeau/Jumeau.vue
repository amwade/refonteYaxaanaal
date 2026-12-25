<!-- Jumeau numérique d'une pièce : vue 3D (ou plan 2D), équipements avec leurs relevés, comparaison avec les photos. Le même composant pour
     toutes les pièces, dans l'espace client et la supervision ; l'édition et la gestion arrivent par les emplacements (slots) de PageJumeau.vue. -->
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Ico from '../../ui/Ico.vue';
import Panneau from '../../ui/Panneau.vue';
import Segments from '../../ui/Segments.vue';
import { nf } from '../../commun/outils.js';
import { useSondage } from '../../etat/lecture.js';
import { SUPERVISION } from '../../etat/api.js';
import FicheRepere from './FicheRepere.vue';
import ListeReperes from './ListeReperes.vue';
import PhotoCote from './PhotoCote.vue';
import PhotosPiece from './PhotosPiece.vue';
import Plan2D from './Plan2D.vue';
import Scene3D from './Scene3D.vue';
import { MURS, RENDUS, decrire, etatsDe, pointsDeVue } from './jumeau.js';
import { webgl } from './webgl.js';

const p = defineProps({ jumeaux: { type: Object, required: true }, placement: { type: Object, default: null } });
const { liste, acces, pieces, id, lecture, fiche, ouvrirPiece } = p.jumeaux;
const maintenant = ref(Date.now());
useSondage(async () => { maintenant.value = Date.now(); }, 5000);

// ---------- Choix de la pièce ----------
const batiments = computed(() => [...new Set(pieces.value.map((x) => x.building))].sort((a, b) => !a - !b || a.localeCompare(b, 'fr', { numeric: true })));
const batiment = computed(() => pieces.value.find((x) => x.id === id.value)?.building ?? '');
const duBatiment = computed(() => pieces.value.filter((x) => x.building === batiment.value));
const choisirBatiment = (b) => ouvrirPiece(pieces.value.find((x) => x.building === b)?.id || '');
const nomPiece = (x) => (x.archived ? `${x.name} (archivée)` : x.name);

// ---------- Vue ----------
const secours = ref(webgl() ? '' : "Ce poste n'affiche pas la 3D (WebGL absent ou désactivé). Le plan 2D et la liste la remplacent.");
const rendu = ref('amenage'), murs = ref('auto'), masquer = ref(false), vueId = ref(''), scene = ref(null), comparer = ref(false), photo = ref('');
const moteur = computed(() => scene.value?.moteur || null);
const enPlan = computed(() => Boolean(secours.value) || rendu.value === 'plan2d');
const vues = computed(() => (fiche.value ? pointsDeVue(fiche.value) : []));
// Un scan d'un seul tenant (photogrammétrie) n'a pas d'éléments à montrer séparément ; sans rendu aménagé, le scan le remplace
const rendus = computed(() => RENDUS.filter(([r]) => (r === 'amenage' ? fiche.value.model.furnished : r === 'structure' ? fiche.value.model.furnished || fiche.value.model.parts.some((x) => x.kind === 'wall') : true)));
function choisirVue(v) {
  const x = vues.value.find((y) => y.id === v);
  if (!x) return;
  vueId.value = v; if (x.photo) photo.value = x.photo;
  moteur.value?.vue(x);
}
const recadrer = () => choisirVue(vueId.value || vues.value[0]?.id);
function choisirPhoto(x) { photo.value = x; const v = vues.value.find((y) => y.photo === x); if (v) choisirVue(v.id); }
function comparerPhotos() { comparer.value = !comparer.value; if (comparer.value && !fiche.value.photos.some((x) => x.id === photo.value)) photo.value = vues.value.find((v) => v.id === vueId.value)?.photo || fiche.value.photos[0].id; }
function abandon3D(raison) { secours.value = `${raison} Le plan 2D et la liste la remplacent.`; }
function reessayer() { if (webgl()) secours.value = ''; }
// Autre pièce ou autre version : la 3D est essayée de nouveau, l'échec d'un fichier ne vaut que pour lui
const depart = () => { reessayer(); choisi.value = ''; comparer.value = false; photo.value = ''; rendu.value = fiche.value?.model.furnished ? 'amenage' : 'scan'; vueId.value = vues.value[0]?.id || ''; };

// ---------- Équipements ----------
const choisi = ref(''), surImage = ref(false); // surImage : choisi sur la vue, et non dans la liste
const prepare = computed(() => p.placement?.e || null);
const reperes = computed(() => (fiche.value?.marks || []).map((m, i) => ({ ...decrire(m, maintenant.value), num: i + 1 })));
const etats = computed(() => etatsDe(reperes.value));
const balises = computed(() => {
  const e = prepare.value, out = reperes.value.filter((x) => x.xyz && x.id !== e?.id).map((x) => ({ id: x.id, num: x.num, nom: x.nom, xyz: x.xyz, ton: x.ton, on: x.on === true, choisi: x.id === choisi.value, etat: x.etat, court: x.court }));
  if (e?.id && e.xyz) out.push({ id: e.id, num: reperes.value.find((x) => x.id === e.id)?.num || '+', nom: e.nom, xyz: e.xyz, ton: '', provisoire: true, choisi: true, etat: 'position à enregistrer', court: 'à enregistrer' });
  return out;
});
const ouvert = computed(() => reperes.value.find((x) => x.id === choisi.value) || null);
const cadreListe = ref(null);
// Repère touché : sa fiche s'ouvre. Nom choisi dans la liste : la vue se recadre sur l'équipement.
function choisirRepere(x) {
  surImage.value = true; choisi.value = choisi.value === x ? '' : x;
  if (!choisi.value) return;
  if (!surVue.value) nextTick(() => cadreListe.value?.querySelector(`[data-id="${CSS.escape(x)}"]`)?.scrollIntoView?.({ block: 'nearest' }));
  else if (etroit.value) { const r = reperes.value.find((y) => y.id === x); if (r?.xyz) moteur.value?.degager(r.xyz, 0.36); }
}
function choisirNom(x) {
  surImage.value = false; choisi.value = choisi.value === x ? '' : x;
  const r = choisi.value && reperes.value.find((y) => y.id === x);
  if (!r || enPlan.value) return;
  murs.value = 'auto'; // des murs entiers pourraient cacher l'équipement
  if (r.m.view && !r.m.moved) choisirVue(r.m.view); else if (r.xyz) { vueId.value = ''; moteur.value?.cibler(r.xyz); }
}

watch(() => fiche.value && `${fiche.value.id}|${fiche.value.model.v}`, depart, { immediate: true });

// ---------- Plein écran ----------
// Toute la page passe en plein écran : les fenêtres et les messages restent visibles. Sans cette fonction (iPhone), la vue couvre la page.
const plein = ref(false), etroit = ref(false), surVue = computed(() => plein.value || (etroit.value && surImage.value));
async function basculerPlein() {
  plein.value = !plein.value;
  try { if (plein.value) await document.documentElement.requestFullscreen?.(); else if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* refusé par le navigateur : la vue couvre quand même la page */ }
}
const sortie = () => { if (!document.fullscreenElement) plein.value = false; };
const echap = (e) => { if (e.key === 'Escape' && plein.value && !document.querySelector('dialog[open]')) { plein.value = false; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } };
const largeur = window.matchMedia?.('(max-width: 1000px)'), mesurer = () => { etroit.value = Boolean(largeur?.matches); };
onMounted(() => { mesurer(); largeur?.addEventListener('change', mesurer); document.addEventListener('fullscreenchange', sortie); document.addEventListener('keydown', echap); });
onBeforeUnmount(() => { largeur?.removeEventListener('change', mesurer); document.removeEventListener('fullscreenchange', sortie); document.removeEventListener('keydown', echap); if (plein.value && document.fullscreenElement) document.exitFullscreen().catch(() => {}); });

// ---------- Textes ----------
const sous = computed(() => {
  const f = fiche.value, a = f.model.floor?.area, h = f.model.bounds.max[1] - f.model.bounds.min[1];
  return [f.building, f.rooms.join(', '), `scan ${f.model.scan}`, a && `≈ ${nf(a, 1)} m² au sol`, h > 1.5 && h < 8 && `hauteur ≈ ${nf(h, 2)} m`].filter(Boolean).join(' · ');
});
const aide = computed(() => (prepare.value?.id ? (enPlan.value ? 'Touchez le plan à l’endroit de l’équipement, puis réglez sa hauteur.' : 'Touchez la surface où se trouve l’équipement. Le repère se fait aussi glisser.')
  : enPlan.value ? 'Plan dessiné d’après les éléments du scan.' : 'Glissez pour tourner, pincez ou molette pour zoomer, deux doigts ou Maj et glisser pour déplacer.'));
const note = computed(() => {
  const f = fiche.value;
  return [f.model.furnished && 'Les volumes suivent le scan ; les finitions sont estimées d’après les photos.', 'L’éclairage du rendu illustre l’état des lampes : ce n’est jamais une mesure en lux.', f.model.floor?.area && 'La surface est projetée au sol et reste indicative.', f.model.floor?.fixed && 'Le sol affiché est redécoupé dans une copie, le scan d’origine est gardé.', 'Chaque pièce a son propre repère : aucune position ne relie deux scans.'].filter(Boolean).join(' ');
});
const refus = computed(() => ({ grant: "Les jumeaux numériques et leurs photos montrent l'intérieur des lieux. Votre compte n'est pas habilité à les voir pour ce site.", internet: "Les jumeaux numériques de ce site ne sont pas ouverts à votre compte depuis Internet. Connectez-vous depuis le réseau du site.", site: "Ce site n'est pas ouvert à votre compte." }[acces.value]));
defineExpose({ moteur });
</script>

<template>
  <Entete titre="Jumeaux numériques" :sous="SUPERVISION ? 'Lecture seule' : 'Chaque pièce en 3D, avec ses équipements à leur place.'"><slot name="actions" /></Entete>
  <Etat v-if="!liste.v" :charge="liste.charge" :erreur="liste.erreur" @essayer="liste.recharger()" />
  <Panneau v-else-if="acces" titre="Accès non ouvert à ce compte"><p>{{ refus }}</p><slot name="refus" :raison="acces"><p v-if="acces === 'grant'" class="small no-margin">Un administrateur peut l'ouvrir depuis l'espace client, page Jumeaux numériques.</p></slot></Panneau>
  <Etat v-else-if="!pieces.length"><slot name="aucun">Aucune pièce en 3D pour ce site.</slot></Etat>
  <template v-else>
    <div v-if="pieces.length > 1" class="filterbar jumeau-pieces">
      <select v-if="batiments.length > 1" :value="batiment" aria-label="Bâtiment" @change="choisirBatiment($event.target.value)"><option v-for="b in batiments" :key="b" :value="b">{{ b || 'Sans bâtiment' }}</option></select>
      <Segments v-if="duBatiment.length < 6" :model-value="id" :options="duBatiment.map((x) => [x.id, nomPiece(x)])" libelle="Pièce" @update:model-value="ouvrirPiece" />
      <select v-else :value="id" aria-label="Pièce" @change="ouvrirPiece($event.target.value)"><option v-for="x in duBatiment" :key="x.id" :value="x.id">{{ nomPiece(x) }}</option></select></div>
    <Etat v-if="!fiche" :charge="lecture.charge || !lecture.erreur" :erreur="lecture.erreur" @essayer="lecture.recharger()" />
    <template v-else>
      <slot name="avis" :fiche="fiche" />
      <div class="jumeau-grille">
        <Panneau class="jumeau-vue" :class="{ plein }" :titre="fiche.name" :sous="sous">
          <template #tete><div class="rang jumeau-boutons"><Bouton v-if="fiche.photos.length" ico="image" :class="{ actif: comparer }" :aria-pressed="comparer" @click="comparerPhotos">{{ comparer ? 'Fermer la photo' : 'Comparer à la photo' }}</Bouton><Bouton ico="screen" :aria-pressed="plein" @click="basculerPlein">{{ plein ? 'Quitter le plein écran' : 'Plein écran' }}</Bouton></div></template>
          <div class="jumeau-outils"><Segments v-if="!enPlan" :model-value="vueId" :options="vues.map((v) => [v.id, v.label])" libelle="Point de vue" @update:model-value="choisirVue" />
            <div class="jumeau-choix-rendu"><select v-if="!secours" v-model="rendu" class="champ" aria-label="Rendu"><option v-for="[v, t] in rendus" :key="v" :value="v">{{ t }}</option></select><select v-if="!enPlan" v-model="murs" class="champ" aria-label="Murs"><option v-for="[v, t] in MURS" :key="v" :value="v">{{ t }}</option></select></div></div>
          <p v-if="secours" class="small jumeau-secours" role="status">{{ secours }} <button v-if="webgl()" type="button" class="text-btn" @click="reessayer">Réessayer la 3D</button></p>
          <div class="jumeau-cadre" :class="{ double: comparer }">
            <Scene3D v-if="!enPlan" ref="scene" :key="fiche.id" :fiche="fiche" :reperes="balises" :etats="etats" :rendu="rendu" :murs="murs" :masquer="masquer" :vise="Boolean(prepare?.id)" @choisir="choisirRepere" @viser="placement?.viser($event)" @recadrer="recadrer" @secours="abandon3D">
              <div class="jumeau-barre" role="group" aria-label="Commandes de la vue">
                <button type="button" :title="masquer ? 'Montrer les repères' : 'Masquer les repères'" :aria-label="masquer ? 'Montrer les repères' : 'Masquer les repères'" :class="{ actif: !masquer }" @click="masquer = !masquer"><Ico n="pin" /></button>
                <button type="button" title="Pivoter" aria-label="Pivoter la vue" @click="moteur?.tourner(Math.PI / 4, 0)"><Ico n="refresh" /></button><button type="button" title="Réduire" aria-label="Réduire" @click="moteur?.zoomer(0.8)"><Ico n="minus" /></button>
                <button type="button" title="Agrandir" aria-label="Agrandir" @click="moteur?.zoomer(1.25)"><Ico n="plus" /></button><button type="button" title="Recadrer" aria-label="Recadrer la vue" @click="recadrer"><Ico n="home" /></button></div></Scene3D>
            <Plan2D v-else :fiche="fiche" :reperes="balises" :masquer="masquer" :vise="Boolean(prepare?.id)" @choisir="choisirRepere" @viser="placement?.viser($event)" />
            <PhotoCote v-if="comparer" :fiche="fiche" :photo="photo" @choisir="choisirPhoto" />
            <section v-if="ouvert && surVue && !prepare?.id" class="jumeau-carte" :aria-label="ouvert.nom"><div class="panel-head"><h2>{{ ouvert.nom }}</h2><button type="button" class="icon-btn" aria-label="Fermer la fiche" @click="choisi = ''"><Ico n="close" :s="16" /></button></div><p class="small no-margin">{{ ouvert.etat }}</p><FicheRepere :x="ouvert"><slot name="fiche" :x="ouvert" /></FicheRepere></section>
          </div>
          <div class="rang jumeau-sous"><p class="small no-margin jumeau-aide">{{ aide }}</p><slot name="bas" /></div>
        </Panneau>
        <div ref="cadreListe" class="pile jumeau-cote"><slot name="edition" :fiche="fiche" :en-plan="enPlan" />
          <Panneau titre="Équipements" :sous="fiche.name"><template #tete><slot name="equipements" :reperes="reperes" /></template>
            <ListeReperes :reperes="reperes" :choisi="choisi" @choisir="choisirNom"><template #fiche="{ x }"><slot name="fiche" :x="x" /></template><template v-if="$slots.repere && placement?.e.actif" #edition="{ x }"><slot name="repere" :x="x" /></template><template #vide><slot name="aucun-repere">Aucun équipement sur cette pièce.</slot></template></ListeReperes>
            <slot name="pied" :fiche="fiche" :reperes="reperes" /></Panneau></div>
      </div>
      <PhotosPiece class="espace-haut" :fiche="fiche"><slot name="photos" :fiche="fiche" /></PhotosPiece>
      <p class="small jumeau-note">{{ note }}</p>
    </template>
  </template>
</template>
