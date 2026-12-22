<script setup>
import { computed, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import Semaine from './Semaine.vue';
import { lsCal, lsQ } from './sites-locaux.js';
import { setCal } from './calendrier.js';

const form = ref(null), semaine = ref(null), id = ref(null), periode = ref(null);
const envoi = useEnvoi('period');
const conseil = computed(() => (periode.value?.estimated
  ? "Dates estimées d'après le calendrier hégirien : à ajuster à l'annonce officielle. Réglez ci-dessous les horaires de la période (journée continue, fermeture avancée…)."
  : 'La période remplace la semaine type du premier au dernier jour inclus. Les jours fériés restent fermés.'));
useFenetre('period', (ctx) => {
  const c = lsCal(), p = ctx?.id ? c.periods.find((x) => x.id === ctx.id) : ctx?.preset;
  id.value = ctx?.id || null; periode.value = p || null;
  const f = form.value; f.reset();
  f.name.value = p?.name || ''; f.from.value = p?.from || ''; f.to.value = p?.to || '';
  semaine.value.set(p?.week || c.week);
});
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const f = form.value, p = periode.value;
  const body = { name: f.name.value.trim(), from: f.from.value, to: f.to.value, week: semaine.value.value(),
    estimated: Boolean(p?.estimated) && f.from.value === p.from && f.to.value === p.to };
  const v = await post(lsQ(id.value ? `/calendar/periods/${enc(id.value)}` : '/calendar/periods'), body);
  closeModal(); toast(`${body.name} : période ${id.value ? 'modifiée' : 'ajoutée'}`);
  setCal(v);
});
</script>

<template>
  <form class="modal wide wk-modal" id="m-period" ref="form" :hidden="fenetre.nom !== 'period'" @submit.prevent="enregistrer">
    <h3 id="m-period-t">{{ id ? 'Modifier la période' : 'Période particulière' }}</h3>
    <label>Nom<input name="name" maxlength="60" required placeholder="ex. Ramadan 2027, vacances scolaires"></label>
    <div class="form-grid">
      <label>Du<input type="date" name="from" required></label>
      <label>Au (inclus)<input type="date" name="to" required></label>
    </div>
    <p class="hint" id="m-period-hint">{{ conseil }}</p>
    <fieldset class="days">
      <legend>Horaires pendant la période</legend>
      <Semaine id="per-week" ref="semaine" />
    </fieldset>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
