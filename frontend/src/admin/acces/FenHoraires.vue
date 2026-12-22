<!-- Horaires de pointage : tolérance de retard, puis horaires propres à un service (sinon ceux du site) -->
<script setup>
import { computed, nextTick, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import Semaine from '../parametres/Semaine.vue';
import { lsCal } from '../parametres/sites-locaux.js';
import { ACC } from './acces.js';
import { ptCharger, ptRegler, ptReglages } from './pointage.js';

const form = ref(null), semaine = ref(null), tolerance = ref(10), service = ref(''), propres = ref(false), reglages = ref(null);
const envoi = useEnvoi('att-hours');
const services = computed(() => [...new Set([...ACC.users.map((u) => u.department), ...(reglages.value?.services || []).map((s) => s.name)].filter(Boolean))]
  .sort((a, b) => a.localeCompare(b, 'fr')));
const reglage = (nom) => reglages.value?.services.find((s) => s.name.toLocaleLowerCase('fr') === nom.toLocaleLowerCase('fr'));
async function montrer() {
  const s = reglage(service.value);
  propres.value = Boolean(s);
  await nextTick();
  semaine.value.set(s?.week || lsCal()?.week);
}
useFenetre('att-hours', async () => {
  service.value = ''; propres.value = false; reglages.value = null;
  try {
    reglages.value = await ptReglages();
    tolerance.value = reglages.value.tolerance;
    service.value = services.value[0] || '';
    await montrer();
  } catch (e) { envoi.erreur = e.message; }
});
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const body = { tolerance: Number(tolerance.value) };
  if (service.value) Object.assign(body, { service: service.value, week: propres.value ? semaine.value.value() : null });
  reglages.value = await ptRegler(body);
  closeModal(); toast('Horaires de pointage enregistrés'); await ptCharger();
});
</script>

<template>
  <form class="modal wide wk-modal" id="m-att-hours" ref="form" :hidden="fenetre.nom !== 'att-hours'" @submit.prevent="enregistrer">
    <h3>Horaires de pointage</h3>
    <p class="muted small">Par défaut, chacun suit les horaires du site (Paramètres du site), avec ses jours fériés. Un service peut avoir ses propres horaires.</p>
    <label>Tolérance de retard (minutes)<input type="number" id="pt-tol" min="0" max="120" step="1" v-model="tolerance" required></label>
    <label v-if="services.length">Service<select id="pt-service" v-model="service" @change="montrer"><option v-for="s in services" :key="s" :value="s">{{ s }}{{ reglage(s) ? ' (horaires propres)' : '' }}</option></select></label>
    <p class="hint" v-else>Aucun service : indiquez le service sur la fiche des personnes pour lui donner des horaires.</p>
    <label class="check" v-if="service"><input type="checkbox" id="pt-propres" v-model="propres">Ce service a ses propres horaires</label>
    <fieldset class="days" :hidden="!service || !propres">
      <legend>Horaires du service</legend>
      <Semaine id="pt-week" ref="semaine" />
    </fieldset>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
