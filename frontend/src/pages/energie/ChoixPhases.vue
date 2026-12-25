<!-- Type de compteur : choisi par une personne d'après l'arrivée électrique du site, jamais deviné d'après la mesure -->
<script setup>
defineProps({ change: Boolean }); // réglage d'un compteur en service, dont le type vient d'être changé
const phases = defineModel({ type: String, required: true });
const TYPES = [['1', 'Monophasé (L + N)', 'Une phase et un neutre : une seule courbe de puissance, de tension et de courant.'],
  ['3', 'Triphasé (L1, L2, L3)', 'Trois phases : le total, puis chaque phase, le déséquilibre et le courant de neutre.']];
</script>

<template>
  <fieldset><legend>Type de compteur</legend>
    <label v-for="[v, nom, texte] in TYPES" :key="v" class="coche"><input v-model="phases" type="radio" name="phases" :value="v"><span>{{ nom }}<small>{{ texte }}</small></span></label>
    <small v-if="change" class="aide">Les totaux déjà mesurés sont gardés. Le détail par phase repart avec le nouveau type.</small>
  </fieldset>
</template>
