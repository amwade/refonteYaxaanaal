<script setup>
import { computed, onMounted, ref } from 'vue';
import VignetteCamera from './VignetteCamera.vue';
import { closeModal, fenetre, surveiller } from '../commun/fenetres.js';
import FenRelais from '../commun/FenRelais.vue';
import { plural } from '../commun/outils.js';
import { S, bOf, camLabel, canLive, eteindre, eteindreCoches, placeOk, rOf, when } from './etat.js';
import { devState, watts } from './lieux.js';

const fond = ref(null);
onMounted(() => surveiller(fond.value));
const camera = computed(() => S.cameras.find((c) => c.id === S.view));
const sous = computed(() => (camera.value ? [camera.value.room, camLabel(camera.value), camera.value.online === false ? 'hors ligne' : null].filter(Boolean).join(' · ') : ''));
const depuis = (d) => (d.stateSince ? `en marche depuis ${when(d.stateSince)}` : d.offHoursSince ? `hors horaires depuis ${when(d.offHoursSince)}` : eteindre.lieu ? 'en marche' : 'en marche hors horaires');
const n = computed(() => eteindre.coches.size);
const lieuDe = (d) => [bOf(d), eteindre.lieu && rOf(d)];
const titre = computed(() => {
  const l = eteindre.liste;
  if (eteindre.lieu) return `Éteindre : ${eteindre.lieu.label}`;
  return !l.length ? 'Éteindre les équipements ?' : l.length === 1 ? `Éteindre ${l[0].name} ?` : `Éteindre ${l.length} équipements ?`;
});
const explication = computed(() => {
  if (!eteindre.lieu) return "Ils sont en marche en dehors des horaires d'occupation. Décochez un équipement qui doit rester allumé.";
  const tous = S.devices.filter((d) => eteindre.lieu.ids.includes(d.id) && placeOk(d));
  const horsLigne = tous.filter((d) => !d.online).length, sansRelais = tous.filter((d) => !d.relay && d.online && (d.status?.apower || 0) >= (d.onThresholdW ?? 3)).length;
  const autres = eteindre.liste.some((d) => d.type !== 'light' && d.type !== 'ac');
  return [`Les éclairages et les climatiseurs en marche sont cochés${autres ? ' ; cochez les autres seulement s\'ils peuvent être coupés' : ''}.`,
    horsLigne && `${horsLigne} hors ligne, non ${plural(horsLigne, 'proposé')}.`,
    sansRelais && `${sansRelais} sans relais, à éteindre sur place.`].filter(Boolean).join(' ');
});
const cocher = (id, on) => (on ? eteindre.coches.add(id) : eteindre.coches.delete(id));
</script>

<template>
  <div class="modal-bg" id="modal-bg" ref="fond" :hidden="!fenetre.nom" @click.self="closeModal">
    <div class="modal wide" id="m-view" role="dialog" aria-modal="true" aria-labelledby="m-view-t" :hidden="fenetre.nom !== 'view'">
      <div class="card-h">
        <div><h3 id="m-view-t">{{ camera?.name }}</h3><p class="muted small num" id="m-view-sub">{{ sous }}</p></div>
        <button type="button" class="btn-ghost sm" data-close @click="closeModal">Fermer</button>
      </div>
      <div id="m-view-cam"><VignetteCamera v-if="fenetre.nom === 'view' && camera" :c="camera" :zoomable="false" :live="canLive(camera) ? 'main' : null" /></div>
    </div>
    <form class="modal" id="m-off" role="dialog" aria-modal="true" aria-labelledby="m-off-t" :hidden="fenetre.nom !== 'off'" @submit.prevent="eteindreCoches(devState)">
      <h3 id="m-off-t">{{ titre }}</h3>
      <p class="muted small">{{ explication }}</p>
      <fieldset class="off-list" :class="{ lieu: eteindre.lieu }" id="m-off-l">
        <template v-if="eteindre.liste.length">
          <legend class="sr">Équipements à éteindre</legend>
          <label v-for="d in eteindre.liste" :key="d.id" class="off-it">
            <input type="checkbox" name="off" :value="d.id" :checked="eteindre.coches.has(d.id)" @change="cocher(d.id, $event.target.checked)">
            <span class="grow"><b>{{ d.name }}</b><small>{{ [...lieuDe(d), depuis(d)].filter(Boolean).join(' · ') }}</small></span>
            <span class="num">{{ watts(d.status?.apower || 0) }}</span></label>
        </template>
      </fieldset>
      <p class="muted small">Un arrêt pendant la fermeture du site compte dans les économies du mois. Chaque équipement peut être rallumé depuis le tableau de bord.</p>
      <p class="form-err" :hidden="!eteindre.erreur">{{ eteindre.erreur }}</p>
      <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" id="m-off-ok" :disabled="eteindre.liste.length > 0 && (!n || eteindre.envoi)">{{ eteindre.envoi ? 'Arrêt en cours…' : !eteindre.liste.length ? 'Éteindre' : n ? `Éteindre ${n} ${plural(n, 'équipement')}` : 'Aucun équipement coché' }}</button></div>
    </form>
    <FenRelais />
  </div>
</template>
