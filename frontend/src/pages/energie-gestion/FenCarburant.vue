<!-- Niveau relevé dans le réservoir du groupe : point de départ de l'estimation -->
<script setup>
import { ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';

defineProps({ ctx: { type: Object, required: true } });
const niveau = ref('');
async function envoyer() {
  if (niveau.value === '') throw new Error('Saisissez le niveau relevé');
  await post('/generator/refill', { levelL: Number(niveau.value) }); await relire('/generator'); toast('Niveau de carburant noté');
}
</script>

<template>
  <FormFenetre titre="Noter le niveau de carburant" texte="La suite est estimée d'après les heures de marche et la consommation réglée." ok="Noter le niveau" :envoyer="envoyer">
    <Champ v-slot="{ id }" libelle="Niveau relevé dans le réservoir (litres)"><input :id="id" v-model="niveau" name="levelL" type="number" min="0" :max="ctx.max" step="any" inputmode="decimal" autofocus></Champ>
  </FormFenetre>
</template>
