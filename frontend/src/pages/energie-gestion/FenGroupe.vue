<!-- Réglages du groupe électrogène : contact de l'inverseur, entretien, carburant. Aucune valeur d'entretien ni de carburant proposée. -->
<script setup>
import { reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';
import { relire } from '../../etat/lecture.js';
import { nomSite, plusieursSites } from '../../etat/site.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } }), s = p.ctx.reglages;
const f = reactive({ enabled: s.enabled || !s.deviceId, deviceId: s.deviceId || '', inputId: s.inputId ?? 0, closedIsRunning: s.closedIsRunning !== false, offGridMin: s.offGridMin ?? 30, everyH: s.everyH ?? '', initialH: s.initialH ?? 0, tankL: s.tankL ?? '', lph: s.lph ?? '', warnH: s.warnH ?? '' });
const modules = S.tous.devices, retire = Boolean(s.deviceId) && !modules.some((d) => d.id === s.deviceId);
const SAISIES = [['everyH', 'Entretien tous les (heures de marche)', 10, 5000], ['initialH', 'Heures déjà faites avant le suivi', 0], ['tankL', 'Capacité du réservoir (litres)', 1], ['lph', 'Consommation (litres par heure)', 0.1], ['warnH', 'Alerte carburant sous (heures de marche)', 0.5]];
async function envoyer() {
  await post('/generator/settings', { ...f, deviceId: f.deviceId || null, inputId: Number(f.inputId), offGridMin: Number(f.offGridMin), initialH: Number(f.initialH) });
  await relire('/generator'); toast('Réglages du groupe enregistrés');
}
</script>

<template>
  <FormFenetre large titre="Groupe électrogène" texte="Câblez le contact auxiliaire de l'inverseur réseau/groupe (contact sec) sur une entrée d'un module. La passerelle lit seulement l'entrée. Elle ne commande jamais le groupe ni ce module." :envoyer="envoyer">
    <label class="coche"><input v-model="f.enabled" name="enabled" type="checkbox"><span>Suivre le groupe électrogène</span></label>
    <div class="champs">
      <Champ v-slot="{ id }" libelle="Module qui reçoit le contact"><select :id="id" v-model="f.deviceId" name="deviceId"><option value="">Choisir un module</option><option v-if="retire" :value="s.deviceId">Module retiré</option><option v-for="d in modules" :key="d.id" :value="d.id">{{ d.name }}{{ plusieursSites ? ` · ${nomSite(d.site)}` : '' }}</option></select></Champ>
      <Champ v-slot="{ id }" libelle="Numéro d'entrée"><input :id="id" v-model="f.inputId" name="inputId" type="number" min="0" max="7" step="1" inputmode="numeric"></Champ>
      <Champ v-slot="{ id }" libelle="Sens du contact"><select :id="id" v-model="f.closedIsRunning" name="closedIsRunning"><option :value="true">Contact fermé : groupe en marche</option><option :value="false">Contact ouvert : groupe en marche</option></select></Champ>
      <Champ v-slot="{ id }" libelle="Alerte sans coupure du réseau, après (minutes)"><input :id="id" v-model="f.offGridMin" name="offGridMin" type="number" min="5" max="720" step="1" inputmode="numeric"></Champ>
    </div>
    <p class="aide">Aucune valeur par défaut pour l'entretien et le carburant : saisissez celles du constructeur de votre groupe.</p>
    <div class="champs"><Champ v-for="[k, t, min, max] in SAISIES" :key="k" v-slot="{ id }" :libelle="t"><input :id="id" v-model="f[k]" :name="k" type="number" :min="min" :max="max" step="any" inputmode="decimal"></Champ></div>
  </FormFenetre>
</template>
