<!-- Gérer une pièce : nom et lieu, versions (publier, retour arrière, remplacer), correction du sol, vues enregistrées, archive, suppression -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import ChoixPieces from './ChoixPieces.vue';
import { nf, plural } from '../../commun/outils.js';
import { del, enc, post, telecharger } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { mo } from './fichiers.js';
import { poserFiche } from './jumeau.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const f = ref(p.ctx.fiche), route = `/twins/${enc(f.value.id)}`;
const nom = ref(f.value.name), batiment = ref(f.value.building), pieces = ref([...f.value.rooms]), occupe = ref(''), erreur = ref('');
const sol = computed(() => f.value.model.floor), versions = computed(() => [...f.value.versions].reverse());
const poser = (x) => { f.value = x; poserFiche(p.ctx.lecture, x); };
async function faire(quoi, action, dit) {
  if (occupe.value) return;
  occupe.value = quoi; erreur.value = '';
  try { const x = await action(); if (x?.id) poser(x); if (dit) toast(dit); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
}
async function enregistrer() { poser(await post(route, { name: nom.value.trim(), building: batiment.value.trim(), rooms: pieces.value })); toast('Pièce enregistrée'); }
const supprimer = () => faire('supprimer', async () => { await del(route); fermer(); await relire('/twins?'); }, `« ${f.value.name} » supprimée`);
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const details = (v) => `Importée le ${jour(v.addedAt)}, ${mo(v.bytes)}, ${nf(v.triangles)} ${plural(v.triangles, 'triangle')}${v.furnished ? ', rendu aménagé' : ', scan seul'}`;
</script>

<template>
  <FormFenetre titre="Gérer la pièce" :texte="f.name" large annuler="Fermer" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Nom de la pièce"><input :id="id" v-model="nom" name="name" maxlength="60" autocomplete="off"></Champ>
    <ChoixPieces v-model:batiment="batiment" v-model:pieces="pieces" :site="f.site" />
    <h3>Versions</h3>
    <p class="aide">Les opérateurs et la supervision voient la version publiée. Publier une version plus ancienne revient en arrière sans rien effacer.</p>
    <LigneReglage v-for="v in versions" :key="v.v" :titre="`Version ${v.v} · scan ${v.scan}`" :texte="details(v)">
      <div class="rang"><Pastille v-if="v.v === f.published" ton="good">Publiée</Pastille><Pastille v-if="v.v === f.model.v && v.v !== f.published" ton="neutre">Brouillon affiché</Pastille>
        <Bouton v-if="v.v !== f.published && !f.archived" ico="check" :primaire="v.v === f.model.v" :occupe="occupe === `p${v.v}`" @click="faire(`p${v.v}`, () => post(`${route}/publish`, { v: v.v }), `Version ${v.v} publiée`)">Publier</Bouton>
        <Bouton v-if="v.v !== f.model.v" ico="eye" :occupe="occupe === `v${v.v}`" @click="faire(`v${v.v}`, () => post(`${route}/version`, { v: v.v }), `Version ${v.v} affichée`)">Afficher</Bouton>
        <BoutonConfirme v-if="v.v !== f.model.v && v.v !== f.published" ico="trash" question="Supprimer ?" :occupe="occupe === `x${v.v}`" @confirme="faire(`x${v.v}`, () => del(`${route}/versions/${v.v}`), `Version ${v.v} supprimée`)">Supprimer</BoutonConfirme></div></LigneReglage>
    <div class="rang"><Bouton v-if="!f.archived" ico="upload" @click="ctx.importer(f.id)">Importer une nouvelle version</Bouton><Bouton v-if="f.published" ico="close" :occupe="occupe === 'retrait'" @click="faire('retrait', () => post(`${route}/publish`, { v: null }), 'Publication retirée')">Retirer la publication</Bouton></div>
    <template v-if="sol?.fixable || sol?.fixed"><h3>Sol du scan</h3>
      <LigneReglage :titre="sol.fixed ? 'Sol redécoupé dans une copie' : 'Les triangles du sol se recouvrent'" :texte="`Contour de ${sol.vertices} sommets, ${nf(sol.area, 2)} m² projetés${sol.fixed ? '.' : `, mais ${nf(sol.covered, 2)} m² de triangles.`} La correction garde le contour et les textures ; le scan reçu n’est jamais modifié.`">
        <Bouton :primaire="!sol.fixed" :occupe="occupe === 'sol'" @click="faire('sol', () => post(`${route}/floor`, { correct: !sol.fixed }), sol.fixed ? 'Sol d’origine rétabli' : 'Sol redécoupé dans une copie')">{{ sol.fixed ? 'Revenir au sol du scan' : 'Corriger dans une copie' }}</Bouton></LigneReglage></template>
    <template v-if="f.views.length"><h3>Vues enregistrées</h3><LigneReglage v-for="v in f.views" :key="v.id" :titre="v.name"><BoutonConfirme ico="trash" question="Supprimer ?" :occupe="occupe === v.id" @confirme="faire(v.id, () => del(`${route}/views/${enc(v.id)}`), 'Vue supprimée')">Supprimer</BoutonConfirme></LigneReglage></template>
    <h3>Garder ou retirer</h3>
    <LigneReglage titre="Fichier de la pièce" texte="Paquet complet de la version affichée : scan, rendu, vues et repères, sans aucune association. Les photos importées avec la pièce y restent aussi, sans jamais être affichées. Il sert à restaurer la pièce ; gardez-le en lieu sûr."><div class="rang"><Bouton ico="download" :occupe="occupe === 'paquet'" @click="faire('paquet', () => telecharger(`${route}/package`, { defaut: 'piece.yaxjumeau.json' }))">Télécharger</Bouton><Bouton ico="download" :occupe="occupe === 'source'" @click="faire('source', () => telecharger(`${route}/model?source=1`, { defaut: 'scan.glb' }))">Scan reçu (GLB)</Bouton></div></LigneReglage>
    <LigneReglage :titre="f.archived ? 'Pièce archivée' : 'Archiver'" :texte="f.archived ? 'Elle n’est montrée qu’aux gestionnaires habilités.' : 'La pièce n’est plus montrée, tout est gardé.'"><Bouton :occupe="occupe === 'archive'" @click="faire('archive', () => post(`${route}/archive`, { archived: !f.archived }), f.archived ? 'Pièce sortie des archives' : 'Pièce archivée')">{{ f.archived ? 'Sortir des archives' : 'Archiver' }}</Bouton></LigneReglage>
    <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
    <template #gauche><BoutonConfirme ico="trash" question="Supprimer ce jumeau et ses versions ?" :occupe="occupe === 'supprimer'" @confirme="supprimer">Supprimer la pièce</BoutonConfirme></template>
  </FormFenetre>
</template>
