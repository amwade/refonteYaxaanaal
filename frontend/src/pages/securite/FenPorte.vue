<!-- Ouvrir une porte à distance (« lock » de la maquette). ctx : { terminal?, porte? } ; sans terminal, on choisit la porte. -->
<script setup>
import { computed, ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { relire } from '../../etat/lecture.js';
import { site } from '../../etat/site.js';
import { ouvrable, ouvrirPorte, portes, useTerminaux } from './acces.js';

const p = defineProps({ ctx: { type: Object, default: () => ({}) } });
const t = useTerminaux();
const choix = computed(() => t.liste.filter((x) => ouvrable(x) && (!p.ctx?.terminal || x.id === p.ctx.terminal)).flatMap((x) => portes(x).filter((d) => !p.ctx?.porte || d.no === p.ctx.porte).map((d) => ({ cle: `${x.id}|${d.no}`, x, d, nom: x.doors > 1 ? `${x.name} · porte ${d.no}` : x.name }))));
const cle = ref('');
const c = computed(() => choix.value.find((x) => x.cle === cle.value) || choix.value.find((x) => x.x.online !== false) || choix.value[0]);
async function envoyer() { if (!c.value) throw new Error('Aucune porte à ouvrir.'); await ouvrirPorte(c.value.x, c.value.d.no); relire('/access'); }
</script>

<template>
  <FormFenetre simple ico="lock" :titre="c && (choix.length === 1 || cle) ? `Ouvrir la porte ${c.nom} ?` : 'Ouvrir une porte ?'" :texte="`${site.name} · la serrure est déverrouillée le temps réglé dans le terminal. L'ouverture est notée au journal.`" ok="Confirmer" attente="Ouverture…" :disabled="!c" :envoyer="envoyer">
    <Champ v-if="choix.length > 1" v-slot="{ id }" libelle="Porte"><select :id="id" :value="c.cle" @change="cle = $event.target.value"><option v-for="x in choix" :key="x.cle" :value="x.cle">{{ x.nom }}{{ x.x.online === false ? ' (hors ligne)' : '' }}</option></select></Champ>
  </FormFenetre>
</template>
