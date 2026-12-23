<!-- Passages récents (tableau de la maquette). Sur la supervision : ni nom, ni matricule, ni badge, ni auteur. -->
<script setup>
import { computed, ref, watch } from 'vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { accWhen } from '../../commun/outils.js';
import { SUPERVISION, enc } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { quiPasse, resultat } from './acces.js';

const p = defineProps({ terminaux: { type: Array, required: true } });
const filtre = ref(''), terminal = ref(''), recherche = ref('');
watch(() => p.terminaux, (l) => { if (terminal.value && !l.some((t) => t.id === terminal.value)) terminal.value = ''; });
const l = useLecture(() => `/access/events?limit=200${terminal.value ? `&terminal=${enc(terminal.value)}` : ''}${filtre.value ? '&refused=1' : ''}`, 3000);
const ici = computed(() => new Map(p.terminaux.map((t) => [t.id, t])));
const tous = computed(() => (Array.isArray(l.v) ? l.v : []).filter((e) => ici.value.has(e.terminal)));
const lignes = computed(() => { const q = recherche.value.trim().toLowerCase(); return !q ? tous.value : tous.value.filter((e) => [e.name, e.userId, e.department, e.terminalName, e.card].join(' ').toLowerCase().includes(q)); });
const sous = (e) => [e.userId && `matricule ${e.userId}`, e.department, e.reason, e.by && `par ${e.by}`].filter(Boolean).join(' · ');
const porte = (e) => `${e.terminalName}${ici.value.get(e.terminal)?.doors > 1 && e.door != null ? ` · porte ${e.door}` : ''}`;
const vide = computed(() => (l.erreur ? `Passages illisibles : ${l.erreur}` : l.charge ? 'Lecture des passages…' : !p.terminaux.length ? 'Aucun terminal sur ce site : aucun passage.' : recherche.value ? 'Aucun passage ne correspond à la recherche.' : filtre.value ? 'Aucun refus ni alarme de porte.' : "Aucun passage enregistré pour l'instant."));
</script>

<template>
  <SectionTitre titre="Passages récents"><div v-if="terminaux.length" class="rang sec-filtres"><input v-if="!SUPERVISION" v-model="recherche" class="champ sec-cherche" type="search" placeholder="Rechercher une personne…" aria-label="Rechercher dans les passages">
    <select v-model="filtre" class="champ" aria-label="Filtrer les passages"><option value="">Tous les passages</option><option value="refus">Refus et alarmes de porte</option></select><select v-if="terminaux.length > 1" v-model="terminal" class="champ" aria-label="Terminal"><option value="">Toutes les portes</option><option v-for="t in terminaux" :key="t.id" :value="t.id">{{ t.name }}</option></select></div></SectionTitre>
  <Tableau titre="Passages récents" :cols="[SUPERVISION ? 'Identification' : 'Personne', 'Porte', 'Heure', 'Résultat']" :nombre="lignes.length" :vide="vide"><tr v-for="(e, i) in lignes" :key="`${e.ts}-${i}`">
    <td v-if="SUPERVISION">{{ e.methodLabel || '–' }}</td><td v-else class="sec-nom">{{ quiPasse(e) }}<small v-if="sous(e)" class="small sec-sous">{{ sous(e) }}</small></td>
    <td class="sec-nom">{{ porte(e) }}</td><td :title="new Date(e.ts).toLocaleString('fr-FR')">{{ accWhen(e.ts) }}</td><td :class="resultat(e).ton">{{ resultat(e).texte }}<small v-if="!SUPERVISION && e.methodLabel && e.kind === 'access'" class="small sec-sous">{{ e.methodLabel }}</small></td></tr></Tableau>
</template>
