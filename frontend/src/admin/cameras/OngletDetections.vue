<!-- Détections : ce que les caméras ont vu de nouveau, avec l'image ; filtres par sorte, caméra et plaque -->
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import BoutonConfirme from '../BoutonConfirme.vue';
import { nf, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { del, enc } from '../api.js';
import { S, can } from '../etat.js';
import { quand } from '../quand.js';
import { GENRES, RECO, chargerDetections, chargerEtat } from './reco.js';

const vue = ref(null);
const events = computed(() => RECO.events || []);
const titre = (e) => {
  if (e.genre === 'plaque') return e.plaque;
  if (e.genre === 'personne') return e.nombre > 1 ? `${e.nombre} personnes` : 'Personne';
  const n = [...new Set(e.objets)].join(', ');
  return n.charAt(0).toUpperCase() + n.slice(1) + (e.nombre > 1 ? ` (${e.nombre})` : '');
};
const image = (e) => `/api/detection/events/${enc(e.id)}/image`;
const cadre = ([x, y, w, h]) => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });

let minuteur = null;
// Nouvelles détections : la liste se met à jour seule tant qu'on en est à la première page
const relever = () => { if (S.page === 'cameras' && RECO.onglet === 'detections' && !document.hidden && events.value.length <= 60) chargerDetections(); };
const echap = (e) => { if (e.key === 'Escape') vue.value = null; };
onMounted(() => { minuteur = setInterval(relever, 5000); document.addEventListener('keydown', echap); });
onUnmounted(() => { clearInterval(minuteur); document.removeEventListener('keydown', echap); });
watch(() => [RECO.onglet, RECO.filtre.genre, RECO.filtre.camera, RECO.filtre.plaque], () => { if (RECO.onglet === 'detections') chargerDetections(); }, { immediate: true });
onMounted(chargerEtat);

async function effacer() {
  try { const r = await del('/detection/events'); toast(`${nf(r.effacees)} ${plural(r.effacees, 'détection effacée', 'détections effacées')}`); vue.value = null; chargerDetections(); chargerEtat(); }
  catch (e) { toast(e.message); }
}
</script>

<template>
  <div class="reco-bloc">
    <div class="reco-filtres">
      <label>Ce qui a été vu
        <select v-model="RECO.filtre.genre"><option value="">Tout</option><option v-for="(l, g) in GENRES" :key="g" :value="g">{{ l }}</option></select>
      </label>
      <label>Caméra
        <select v-model="RECO.filtre.camera"><option value="">Toutes</option><option v-for="c in S.cameras" :key="c.id" :value="c.id">{{ c.name }}</option></select>
      </label>
      <label>Plaque contenant<input v-model.lazy="RECO.filtre.plaque" maxlength="12" placeholder="DK 1234"></label>
      <span class="grow"></span>
      <BoutonConfirme v-if="can('admin') && events.length" class="btn-ghost sm btn-danger" confirm="Confirmer : tout effacer" @ok="effacer">Effacer toutes les détections</BoutonConfirme>
    </div>
    <p v-if="RECO.erreur" class="form-err" role="alert">{{ RECO.erreur }}</p>
    <p v-if="RECO.events === null && !RECO.erreur" class="muted">Lecture des détections…</p>
    <div v-else-if="!events.length" class="card muted">
      {{ RECO.filtre.genre || RECO.filtre.camera || RECO.filtre.plaque ? 'Aucune détection pour ce filtre.' : RECO.etat?.actif ? 'Rien à signaler pour le moment.' : 'La reconnaissance est arrêtée. Activez-la dans l’onglet Reconnaissance.' }}
    </div>
    <template v-else>
      <p class="muted small num">{{ nf(RECO.total) }} {{ plural(RECO.total, 'détection') }}, conservées {{ RECO.etat?.joursGardes }} jours.</p>
      <div class="reco-grille">
        <button v-for="e in events" :key="e.id" type="button" class="reco-carte" :aria-label="`Agrandir : ${titre(e)}, ${e.nom}, ${quand(e.ts)}`" @click="vue = e">
          <span class="reco-img"><img v-if="e.image" :src="image(e)" alt="" loading="lazy"></span>
          <span class="reco-t" :class="{ num: e.genre === 'plaque' }">{{ titre(e) }}</span>
          <span class="reco-s">{{ e.nom }} · {{ quand(e.ts) }}</span>
          <span v-if="e.genre === 'plaque'" class="state" :class="e.connu ? 'ok' : 'warn'">{{ e.connu ? e.vehicule || 'Véhicule autorisé' : 'Plaque non enregistrée' }}</span>
          <span v-if="e.hors" class="state warn">Hors horaires</span>
        </button>
      </div>
      <button v-if="RECO.suite" type="button" class="btn-ghost" @click="chargerDetections(true)">Voir les plus anciennes</button>
    </template>
    <Teleport to="body">
      <div v-if="vue" class="reco-voile" @click.self="vue = null">
        <div class="reco-vue" role="dialog" aria-modal="true" :aria-label="titre(vue)">
          <div class="reco-grand">
            <img :src="image(vue)" :alt="`${titre(vue)}, caméra ${vue.nom}`">
            <span v-for="(b, i) in vue.boites" :key="i" class="reco-boite" :style="cadre(b)" aria-hidden="true"></span>
          </div>
          <div class="card-h">
            <div><h3>{{ titre(vue) }}</h3><p class="muted small">{{ vue.nom }} · {{ quand(vue.ts) }}</p></div>
            <button type="button" class="btn-ghost" :ref="(el) => el?.focus()" @click="vue = null">Fermer</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
