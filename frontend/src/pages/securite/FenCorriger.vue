<!-- Corriger un pointage : heures oubliées ou absence justifiée, avec un motif. ctx : { r } ligne du jour -->
<script setup>
import { reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { post } from '../../etat/api.js';
import { relire } from '../../etat/lecture.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { dateFr } from './acces.js';
import { MOTIFS } from './pointage.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const r = p.ctx.r, f = reactive({ reason: r.reason || (r.arrival ? 'oubli' : ''), arrival: r.corrected ? r.arrival : '', departure: r.corrected ? r.departure : '', note: r.note || '' }), form = ref(null);
async function envoyer(corps, message) { await post('/access/attendance/fix', { userId: r.id, date: r.date, ...corps }); toast(message); relire('/access/attendance'); }
async function corriger() { if (!f.reason) throw new Error('Choisissez un motif.'); await envoyer({ reason: f.reason, arrival: f.arrival, departure: f.departure, note: f.note.trim() }, `Pointage de ${r.name} corrigé`); }
async function retirer() { if (await form.value.envoi.envoyer(() => envoyer({}, `Correction retirée pour ${r.name}`))) fermer(); }
</script>

<template>
  <FormFenetre ref="form" titre="Corriger le pointage" :texte="`${r.name}, ${dateFr(r.date)}. ${r.corrected ? 'Heures retenues' : 'Passages relevés'} : arrivée ${r.arrival || 'aucune'}, départ ${r.departure || 'aucun'}.`" :envoyer="corriger">
    <Champ v-slot="{ id }" libelle="Motif"><select :id="id" v-model="f.reason" name="reason"><option value="" disabled>Choisir un motif</option><option v-for="[v, t] in MOTIFS" :key="v" :value="v">{{ t }}</option></select></Champ>
    <div class="champs"><Champ v-slot="{ id }" libelle="Arrivée à ajouter"><input :id="id" v-model="f.arrival" name="arrival" type="time"></Champ><Champ v-slot="{ id }" libelle="Départ à ajouter"><input :id="id" v-model="f.departure" name="departure" type="time"></Champ></div>
    <p class="aide">Laissez les heures vides pour justifier une absence. La correction est notée au journal avec votre nom.</p>
    <Champ v-slot="{ id }" libelle="Note (facultatif)"><input :id="id" v-model="f.note" name="note" maxlength="120" autocomplete="off"></Champ>
    <template v-if="r.corrected" #gauche><Bouton class="sec-gauche" danger @click="retirer">Retirer la correction</Bouton></template>
  </FormFenetre>
</template>
