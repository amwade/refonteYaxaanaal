<!-- Programmer l'arrêt : minuterie du module, ou arrêt à la même heure chaque jour -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { dur, hhmm } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { droits } from '../../etat/session.js';
import { minuterie } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const d = computed(() => S.tous.devices.find((x) => x.id === p.ctx.id));
const quand = ref('60'), heure = ref(d.value?.autoOffAt || S.cfg.occupancy?.end || '18:30');
const quotidien = computed(() => Boolean(d.value?.autoOffAt && droits.gerer));
const enPlace = computed(() => {
  const x = [minuterie(d.value) && `arrêt prévu à ${hhmm(minuterie(d.value))}`, d.value.autoOffAt && `arrêt quotidien à ${d.value.autoOffAt}`].filter(Boolean);
  return x.length ? `En place : ${x.join(' et ')}.` : "Aucun arrêt programmé pour l'instant.";
});
async function programmer() {
  if (quand.value === 'jour') {
    if (!heure.value) throw new Error("Saisissez l'heure de l'arrêt.");
    await post(`/devices/${enc(p.ctx.id)}/settings`, { autoOffAt: heure.value });
    toast(`Arrêt quotidien programmé à ${heure.value}`);
  } else {
    await post(`/devices/${enc(p.ctx.id)}/timer`, { minutes: Number(quand.value) })
      .catch((e) => { throw e.message === "L'équipement est déjà éteint" ? new Error("L'équipement est éteint : allumez-le d'abord, ou choisissez un arrêt quotidien.") : e; });
    toast(`Arrêt programmé dans ${dur(Number(quand.value))}`);
  }
  await rafraichir();
}
const retrait = ref(false);
async function supprimer(envoi) {
  retrait.value = true;
  const ok = await envoi.envoyer(async () => {
    if (minuterie(d.value)) await post(`/devices/${enc(p.ctx.id)}/timer`, { minutes: 0 });
    if (quotidien.value) await post(`/devices/${enc(p.ctx.id)}/settings`, { autoOffAt: null });
    toast('Arrêts programmés supprimés'); await rafraichir();
  });
  retrait.value = false;
  if (ok) fermer();
}
const form = ref(null);
</script>

<template>
  <FormFenetre v-if="d" ref="form" titre="Programmer l'arrêt" :texte="`${d.name} · ${d.status?.output ? 'en marche' : 'arrêté'}`" ok="Programmer" attente="Envoi…" :envoyer="programmer">
    <fieldset><legend>Quand éteindre</legend>
      <label v-for="[v, t] in [['30', 'Dans 30 minutes'], ['60', 'Dans 1 heure'], ['120', 'Dans 2 heures']]" :key="v" class="coche"><input v-model="quand" type="radio" name="quand" :value="v">{{ t }}</label>
      <label v-if="droits.gerer" class="coche dom-heure"><input v-model="quand" type="radio" name="quand" value="jour">Chaque jour à <input v-model="heure" class="champ" type="time" aria-label="Heure de l'arrêt quotidien" @focus="quand = 'jour'"></label>
    </fieldset>
    <p v-if="droits.gerer">Des horaires différents selon les jours, les jours fériés ou le ramadan : <button type="button" class="text-btn" @click="ouvrir('planning', { id: d.id })">planning de la semaine</button>.</p>
    <p>{{ enPlace }}</p>
    <template #gauche><Bouton v-if="minuterie(d) || quotidien" danger class="dom-gauche" :disabled="retrait" @click="supprimer(form.envoi)">Supprimer les arrêts</Bouton></template>
  </FormFenetre>
</template>
