<!-- Ignorer une anomalie : durée et motif, gardés avec elle -->
<script setup>
import { ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const jours = ref('30'), motif = ref('');
async function envoyer() { await post(`/anomalies/${enc(p.ctx.a.id)}/ignore`, { days: Number(jours.value), reason: motif.value }); await relire('/anomalies'); toast('Anomalie ignorée'); }
</script>

<template>
  <FormFenetre titre="Ignorer cette anomalie" :texte="`${ctx.a.label} : ${ctx.a.name}. Elle n'est plus comptée ni signalée pendant la durée choisie, puis le calcul la rouvre si l'écart persiste.`" ok="Ignorer" :envoyer="envoyer">
    <Champ v-slot="{ id }" libelle="Durée"><select :id="id" v-model="jours" name="days" autofocus><option value="7">7 jours</option><option value="30">30 jours</option><option value="90">90 jours</option><option value="0">Définitivement</option></select></Champ>
    <Champ v-slot="{ id }" libelle="Motif (facultatif)"><input :id="id" v-model="motif" name="reason" maxlength="200" autocomplete="off" placeholder="Salle en travaux"></Champ>
  </FormFenetre>
</template>
