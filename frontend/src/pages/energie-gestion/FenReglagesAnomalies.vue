<!-- Règles de détection : chacune se coupe, ses seuils se règlent -->
<script setup>
import { reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';
import { REGLES } from './anomalies.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const f = reactive(JSON.parse(JSON.stringify({ enabled: p.ctx.reglages?.enabled !== false, rules: p.ctx.reglages?.rules || {} })));
const regles = REGLES.filter(([k]) => f.rules[k]);
async function envoyer() {
  const rules = Object.fromEntries(regles.map(([k, , , champs]) => [k, { on: f.rules[k].on !== false, ...Object.fromEntries(champs.map(([n]) => [n, f.rules[k][n]])) }]));
  await post('/anomalies/settings', { enabled: f.enabled, rules }); await relire('/anomalies');
  toast('Réglages des anomalies enregistrés');
}
</script>

<template>
  <FormFenetre large titre="Réglages des anomalies" texte="Valeurs de départ proposées, à ajuster d'après vos équipements. Un seuil trop bas donne des fausses alertes. Ces règles valent pour tous les sites." :envoyer="envoyer">
    <label class="coche"><input v-model="f.enabled" name="enabled" type="checkbox"><span>Détection active<small>Coupée : aucun calcul ni message.</small></span></label>
    <fieldset v-for="[k, titre, aide, champs] in regles" :key="k"><legend>{{ titre }}</legend>
      <label class="coche"><input v-model="f.rules[k].on" :name="`${k}-on`" type="checkbox"><span>Règle active<small>{{ aide }}</small></span></label>
      <div v-if="champs.length" class="champs"><Champ v-for="[n, t] in champs" :key="n" v-slot="{ id }" :libelle="t"><input :id="id" v-model.number="f.rules[k][n]" :name="`${k}-${n}`" type="number" step="any" min="0" inputmode="decimal" :disabled="!f.rules[k].on"></Champ></div></fieldset>
  </FormFenetre>
</template>
