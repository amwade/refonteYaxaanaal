<!-- Choix d'équipements : par type (ceux ajoutés plus tard compris) ou un par un. autres : ce que l'autre liste d'une scène commande
     déjà ; un même équipement ne peut pas être activé et désactivé à la fois. -->
<script setup>
import { computed } from 'vue';

const p = defineProps({ legende: { type: String, required: true }, types: { type: Array, required: true }, equipements: { type: Array, required: true }, autres: { type: Object, default: () => ({ types: [], devices: [] }) }, disabled: Boolean });
const parType = defineModel('choixTypes', { type: Array, required: true }), unParUn = defineModel('choixUn', { type: Array, required: true });
const couvert = (d) => parType.value.includes(d.type);
const typePris = (t) => p.autres.types.includes(t) || p.equipements.some((d) => d.type === t && p.autres.devices.includes(d.id));
const pris = (d) => p.autres.types.includes(d.type) || p.autres.devices.includes(d.id);
const cocher = (d, oui) => { unParUn.value = oui ? [...unParUn.value, d.id] : unParUn.value.filter((x) => x !== d.id); };
const seuls = computed(() => p.equipements.filter((d) => !couvert(d) && unParUn.value.includes(d.id)).length);
const deplie = seuls.value > 0; // ouvert au départ s'il y a déjà un choix, puis laissé à l'utilisateur
</script>

<template>
  <fieldset :disabled="disabled"><legend>{{ legende }}</legend>
    <p v-if="!types.length" class="aide">Aucun équipement à relais enregistré.</p>
    <template v-else>
      <label v-for="t in types" :key="t.id" class="coche"><input v-model="parType" type="checkbox" :value="t.id" :disabled="typePris(t.id)"><span>{{ t.label }} ({{ t.count }})</span></label>
      <p class="aide">Un type comprend les équipements ajoutés plus tard.</p>
      <details v-if="equipements.length" :open="deplie"><summary>Un par un{{ seuls ? ` (${seuls})` : '' }}</summary>
        <div class="defile"><label v-for="d in equipements" :key="d.id" class="coche"><input type="checkbox" :checked="couvert(d) || unParUn.includes(d.id)" :disabled="couvert(d) || pris(d)" @change="cocher(d, $event.target.checked)"><span>{{ d.name }}<small v-if="d.sous">{{ d.sous }}</small></span></label></div>
      </details>
    </template>
  </fieldset>
</template>
