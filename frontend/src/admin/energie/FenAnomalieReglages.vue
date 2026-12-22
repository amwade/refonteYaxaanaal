<!-- Règles de détection : case pour couper chaque règle et seuils réglables -->
<script setup>
import { reactive, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { chargerAnomalies } from './anomalies.js';

const REGLES = [
  ['puissance', 'Puissance en hausse', 'Puissance moyenne en marche supérieure à la médiane des 28 jours précédents, 3 jours de suite.', [['pct', 'Hausse minimale (%)', 'pct']]],
  ['duree', 'Marche plus longue que d\'habitude', 'Durée de marche d\'hier face au même jour de la semaine (4 semaines de référence au moins).', [['pct', 'Écart minimal (%)', 'pct'], ['minHours', 'Et au moins (heures)', 'minHours']]],
  ['sansconso', 'Allumé sans consommer', 'Relais allumé alors que la puissance est sous le seuil de marche.', [['minutes', 'Depuis (minutes)', 'minutes']]],
  ['fond', 'Charge de fond du site en hausse', 'Plus petite puissance de nuit du compteur général, sur 3 nuits (14 nuits de référence).', [['pct', 'Hausse minimale (%)', 'pct'], ['minW', 'Et au moins (W)', 'minW']]],
  ['pic', 'Puissance maximale record', 'Information seulement : aucun message n\'est envoyé.', []]
];
const f = reactive({ enabled: true, rules: {} }), form = ref(null);
const envoi = useEnvoi('anomreglages');
useFenetre('anomreglages', (ctx) => {
  const s = ctx?.s;
  f.enabled = s ? s.enabled : true;
  f.rules = JSON.parse(JSON.stringify(s?.rules || {}));
});
const envoyer = () => envoi.envoyer('Enregistrement…', async () => {
  const rules = {};
  for (const [k, , , champs] of REGLES) {
    const r = f.rules[k] || {};
    rules[k] = { on: r.on !== false, ...Object.fromEntries(champs.map(([n]) => [n, r[n]])) };
  }
  await post('/anomalies/settings', { enabled: f.enabled, rules });
  closeModal(); toast('Réglages enregistrés');
  await chargerAnomalies();
});
</script>

<template>
  <form class="modal wide" id="m-anomreglages" ref="form" :hidden="fenetre.nom !== 'anomreglages'" @submit.prevent="envoyer">
    <h3>Réglages des anomalies</h3>
    <p class="muted small">Valeurs de départ proposées, à ajuster d'après vos équipements. Un seuil trop bas donne des faux positifs.</p>
    <label class="check"><input v-model="f.enabled" type="checkbox"> Détection active</label>
    <fieldset v-for="[k, titre, aide, champs] in REGLES" :key="k" class="anom-rule" v-show="f.rules[k]">
      <legend><label class="check"><input v-if="f.rules[k]" v-model="f.rules[k].on" type="checkbox"> {{ titre }}</label></legend>
      <p class="muted small">{{ aide }}</p>
      <div v-if="f.rules[k] && champs.length" class="form-grid">
        <label v-for="[n, l] in champs" :key="n">{{ l }}<input v-model.number="f.rules[k][n]" type="number" step="any" :disabled="!f.rules[k].on"></label>
      </div>
    </fieldset>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
