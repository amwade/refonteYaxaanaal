<!-- Positions enregistrées dans la caméra : y aller ; pour un gestionnaire, en ajouter et en effacer -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import { toast } from '../../ui/message.js';
import { api, del, enc, post } from '../../etat/api.js';
import { droits } from '../../etat/session.js';
import { pauseEnCours } from './textes.js';

const p = defineProps({ c: { type: Object, required: true } });
const emit = defineEmits(['erreur']);
const id = enc(p.c.id);
const positions = ref(null), nom = ref(''), occupe = ref(false);
async function agir(faire) {
  if (occupe.value) return;
  occupe.value = true; emit('erreur', '');
  try { await faire(); } catch (e) { emit('erreur', e.message); } finally { occupe.value = false; positions.value ||= []; }
}
const pause = pauseEnCours(p.c);
if (pause) { positions.value = []; emit('erreur', pause); } else agir(async () => { positions.value = await api(`/cameras/${id}/presets`); });
const aller = (x) => agir(async () => { await post(`/cameras/${id}/presets/${enc(x.id)}/goto`); toast(`Position « ${x.name} » demandée`); });
const garder = () => { const name = nom.value.trim(); if (name) agir(async () => { positions.value = await post(`/cameras/${id}/presets`, { name }); nom.value = ''; toast('Position enregistrée dans la caméra'); }); };
const effacer = (x) => agir(async () => { positions.value = await del(`/cameras/${id}/presets/${enc(x.id)}`); });
</script>

<template>
  <div><h3>Positions enregistrées</h3>
    <p v-if="positions === null" class="aide" role="status">Lecture…</p>
    <p v-else-if="!positions.length" class="aide">Aucune position.{{ droits.gerer ? ' Orientez la caméra, puis enregistrez-la sous un nom.' : '' }}</p>
    <div v-else class="defile vid-positions"><div v-for="x in positions" :key="x.id" class="site-row"><b>{{ x.name }}</b><div class="rang"><Bouton :disabled="occupe" @click="aller(x)">Aller</Bouton><BoutonConfirme v-if="droits.gerer" question="Confirmer" :disabled="occupe" @confirme="effacer(x)">Effacer</BoutonConfirme></div></div></div>
    <form v-if="droits.gerer" @submit.prevent="garder"><Champ v-slot="champ" libelle="Nom de la position"><div class="avec-bouton"><input :id="champ.id" v-model="nom" maxlength="40" placeholder="Ex. Portail" autocomplete="off"><Bouton type="submit" :disabled="occupe || !nom.trim()">Enregistrer la position</Bouton></div></Champ></form>
  </div>
</template>
