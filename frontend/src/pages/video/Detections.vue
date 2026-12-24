<!-- Détections : ce que les caméras ont vu, avec l'image ; filtres par sorte, caméra et plaque ; relues toutes les 5 s en tête de liste -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Etat from '../../ui/Etat.vue';
import Pastille from '../../ui/Pastille.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { nf, plural } from '../../commun/outils.js';
import { api, del } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';
import { quand } from '../../etat/equipements.js';
import { useLecture, useSondage } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { GENRES, imageDetection, plaqueConnue, titreDetection } from './detection.js';

const reglages = useLecture('/detection', 60000);
const filtre = reactive({ genre: '', camera: '', plaque: '' }), filtree = computed(() => Object.values(filtre).some(Boolean));
const liste = ref(null), total = ref(0), suite = ref(false), erreur = ref(''), occupe = ref(false);
let demande = 0;
async function lire(plus = false) {
  const n = ++demande, avant = plus ? liste.value?.at(-1)?.ts : 0;
  const q = new URLSearchParams(Object.entries({ ...filtre, ...(avant && { avant }) }).filter(([, v]) => v)).toString();
  try {
    const r = await api(`/detection/events?${q}`);
    if (n !== demande) return;
    liste.value = plus ? [...(liste.value || []), ...r.events] : r.events;
    total.value = r.total; suite.value = r.suite; erreur.value = '';
  } catch (e) { if (n === demande) erreur.value = e.message; }
}
watch(filtre, () => { liste.value = null; lire(); }, { immediate: true });
useSondage(() => ((liste.value?.length || 0) <= 60 ? lire() : null), 5000, { immediat: false });
async function effacer() {
  occupe.value = true;
  try { const r = await del('/detection/events'); toast(`${nf(r.effacees)} ${plural(r.effacees, 'détection effacée', 'détections effacées')}`); await Promise.all([lire(), reglages.recharger()]); }
  catch (e) { toast(e.message); } finally { occupe.value = false; }
}
const vide = computed(() => (filtree.value ? 'Aucune détection pour ce filtre.' : reglages.v && !reglages.v.actif ? 'La reconnaissance est arrêtée. Elle s\'active dans Réglages.' : 'Rien à signaler pour le moment.'));
</script>

<template>
  <section class="panel">
    <div class="filterbar vid-filtres"><input v-model.lazy="filtre.plaque" maxlength="12" placeholder="Plaque, ex. DK 1234" aria-label="Plaque contenant"><select v-model="filtre.genre" aria-label="Ce qui a été vu"><option value="">Tout</option><option v-for="[g, l] in GENRES" :key="g" :value="g">{{ l }}</option></select><select v-model="filtre.camera" aria-label="Caméra"><option value="">Toutes les caméras</option><option v-for="c in S.tous.cameras" :key="c.id" :value="c.id">{{ c.name }}</option></select></div>
    <Etat v-if="!liste" nu :charge="!erreur" :erreur="erreur" attente="Lecture des détections…" @essayer="lire()" />
    <div v-else-if="!liste.length" class="empty">{{ vide }}</div>
    <template v-else>
      <p v-if="erreur" class="error form-erreur" role="alert">{{ erreur }}</p>
      <div class="defile vid-grille"><button v-for="e in liste" :key="e.id" type="button" class="vid-carte" :aria-label="`Agrandir : ${titreDetection(e)}, ${e.nom}, ${quand(e.ts)}`" @click="ouvrir('detection', { e })"><span class="camera"><img v-if="e.image" :src="imageDetection(e)" alt="" loading="lazy" @error="e.image = false"><span v-else class="cam-center">Sans image</span></span><b>{{ titreDetection(e) }}</b><span class="small">{{ e.nom }} · {{ quand(e.ts) }}</span><span v-if="e.genre === 'plaque' || e.hors" class="rang"><Pastille v-if="e.genre === 'plaque'" :ton="e.connu ? 'good' : 'warn'">{{ plaqueConnue(e) }}</Pastille><Pastille v-if="e.hors" ton="warn">Hors horaires</Pastille></span></button></div>
      <div class="rang espace-haut"><Bouton v-if="suite" ico="down" @click="lire(true)">Voir les plus anciennes</Bouton><span class="small">{{ nf(total) }} {{ plural(total, 'détection') }}{{ reglages.v?.joursGardes ? `, conservées ${nf(reglages.v.joursGardes)} ${plural(reglages.v.joursGardes, 'jour')}` : '' }}.</span><BoutonConfirme v-if="droits.administrer" class="pousse" ico="trash" :occupe="occupe" question="Confirmer : tout effacer" @confirme="effacer">Effacer toutes les détections</BoutonConfirme></div>
    </template>
  </section>
</template>
