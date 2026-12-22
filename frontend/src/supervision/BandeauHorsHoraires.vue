<!-- Équipements en marche hors horaires sur le bâtiment affiché ; « Éteindre » pour un poste connecté -->
<script setup>
import { computed } from 'vue';
import Icone from '../commun/Icone.vue';
import { can, session } from '../commun/session.js';
import { nf, plural } from '../commun/outils.js';
import { BACK, S, openOffModal, placeOk, siteTariff } from './etat.js';
import { devState, watts } from './lieux.js';

const liste = computed(() => S.devices.filter((d) => placeOk(d) && devState(d)[0] === 'warn'));
const k = computed(() => (session.control ? liste.value.filter((d) => d.relay).length : 0));
const texte = computed(() => {
  const w = liste.value.reduce((a, d) => a + (d.status?.apower || 0), 0), t = siteTariff(), sans = liste.value.filter((d) => !d.relay).length;
  return `${watts(w)} en ce moment${t ? `, soit ≈ ${nf((w / 1000) * t)} ${S.cfg.currency} par heure` : ''}.`
    + (sans ? ` ${sans} sans relais, à éteindre sur place.` : '');
});
</script>

<template>
  <section class="oh-band" id="oh-band" aria-label="Équipements en marche hors horaires" :hidden="!liste.length">
    <template v-if="liste.length">
      <Icone n="clock" /><div class="oh-t"><b>{{ liste.length }} {{ plural(liste.length, 'équipement') }} en marche hors horaires</b><span class="num" data-oh-w>{{ texte }}</span></div>
      <a v-if="session.control && can('manage')" class="btn-ghost" :href="`${BACK}#devices`">Programmer l'arrêt</a>
      <button v-if="k" type="button" class="btn-primary" data-oh-off @click="openOffModal(devState)">{{ k === 1 ? "Éteindre l'équipement" : `Éteindre les ${k}` }}</button>
    </template>
  </section>
</template>
