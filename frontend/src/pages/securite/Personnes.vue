<!-- Base des personnes (gestionnaire) : identification, portes, validité et envoi aux terminaux ; le nom ouvre la fiche -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Ico from '../../ui/Ico.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { cap1, nf } from '../../commun/outils.js';
import { ouvrir } from '../../ui/fenetres.js';
import { compter, dateFr } from './acces.js';
import Visage from './Visage.vue';

const p = defineProps({ lecture: { type: Object, required: true }, terminaux: { type: Array, required: true } });
const FILTRES = [['', 'Toutes'], ['actif', 'Actives'], ['suspendu', 'Suspendues'], ['hors', 'Expirées ou à venir']];
const filtre = ref(''), recherche = ref('');
const toutes = computed(() => (Array.isArray(p.lecture.v) ? p.lecture.v : []));
const liste = computed(() => { const q = recherche.value.trim().toLowerCase(); return toutes.value.filter((u) => (!filtre.value || (filtre.value === 'hors' ? ['expiré', 'à venir'].includes(u.state) : u.state === filtre.value)) && (!q || [u.name, u.id, u.department, u.card].join(' ').toLowerCase().includes(q))); });
const nom = (id) => p.terminaux.find((t) => t.id === id)?.name || id;
const identification = (u) => [u.face && ['camera', 'Visage'], u.fingers.length && ['finger', compter(u.fingers.length, 'empreinte')], u.card && ['card', 'Badge'], u.hasPin && ['key', 'Code']].filter(Boolean);
const portesDe = (u) => (u.doors === 'all' ? 'Toutes' : u.doors.map((id) => p.terminaux.find((t) => t.id === id)?.name).filter(Boolean).join(', ') || 'Aucune');
const validite = (u) => (u.validFrom || u.validTo ? `${u.validFrom ? `du ${dateFr(u.validFrom)}` : ''}${u.validTo ? ` au ${dateFr(u.validTo)}` : ''}`.trim() : 'Permanente');
function envoi(u) {
  const ts = u.terminals.filter((t) => t.state !== 'none'), err = ts.filter((t) => t.state === 'error'), encours = ts.filter((t) => ['pending', 'removing'].includes(t.state));
  if (err.length) return ['bad', compter(err.length, 'erreur'), err.map((t) => `${nom(t.id)} : ${t.error}`).join('\n')];
  if (encours.length) return ['', 'Envoi en cours', encours.map((t) => nom(t.id)).join(', ')];
  return ts.length ? ['', `À jour (${nf(ts.length)})`, ts.map((t) => nom(t.id)).join(', ')] : ['', 'Aucun terminal', ''];
}
const vide = computed(() => (p.lecture.erreur ? `Personnes illisibles : ${p.lecture.erreur}` : p.lecture.charge ? 'Lecture des personnes…' : toutes.value.length ? 'Aucune personne ne correspond.' : "Aucune personne pour l'instant. Ajoutez-en une, ou importez celles déjà enregistrées dans un terminal."));
</script>

<template>
  <SectionTitre titre="Personnes"><div class="rang sec-filtres"><template v-if="toutes.length"><input v-model="recherche" class="champ sec-cherche" type="search" placeholder="Nom, matricule, service…" aria-label="Rechercher une personne"><select v-model="filtre" class="champ" aria-label="Filtrer les personnes"><option v-for="[v, t] in FILTRES" :key="v" :value="v">{{ t }}</option></select></template><Bouton ico="plus" @click="ouvrir('personne', {})">Ajouter une personne</Bouton></div></SectionTitre>
  <Tableau titre="Personnes" :cols="['Personne', 'Matricule', 'Badge', 'Identification', 'Portes', 'Validité', 'État', 'Terminaux']" :nombre="liste.length" :vide="vide"><tr v-for="u in liste" :key="u.id">
    <td class="sec-nom"><div class="cell-flex"><Visage :u="u" /><div><button type="button" class="nom-lien" @click="ouvrir('personne', { id: u.id })">{{ u.name }}</button><small class="small sec-sous">{{ u.department || 'Sans service' }}</small></div></div></td>
    <td>{{ u.id }}</td><td>{{ u.card || '–' }}</td><td><span v-if="identification(u).length" class="sec-moyens"><span v-for="[i, t] in identification(u)" :key="i" :title="t"><Ico :n="i" :s="17" /><span class="sr">{{ t }}</span></span></span><template v-else>Aucune</template></td>
    <td class="sec-nom">{{ portesDe(u) }}</td><td>{{ validite(u) }}</td><td :class="{ warn: u.state !== 'actif' }">{{ cap1(u.state) }}</td><td :class="envoi(u)[0]" :title="envoi(u)[2]">{{ envoi(u)[1] }}</td></tr></Tableau>
</template>
