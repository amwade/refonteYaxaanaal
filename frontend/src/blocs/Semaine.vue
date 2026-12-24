<!-- Éditeur de semaine : sept jours, lundi d'abord, trois plages au plus par jour. v-model : semaine de semaine.js (pourEditer).
     nuit : une plage peut finir le lendemain matin (horaires propres d'un équipement). -->
<script setup>
import { nextTick, ref } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Ico from '../ui/Ico.vue';
import { CAL_ORDER, DAYS, cap1, hm } from '../commun/outils.js';
import { toast } from '../ui/message.js';
import { lendemain } from './semaine.js';

const p = defineProps({ nuit: Boolean });
const semaine = defineModel({ type: Array, required: true });
const boite = ref(null);
const poser = (d, plages) => { semaine.value = semaine.value.map((r, i) => (i === d ? plages : r)); };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const changer = (d, i, k, v) => poser(d, semaine.value[d].map((r, j) => (j === i ? (k ? [r[0], v] : [v, r[1]]) : r)));
async function ajouter(d) {
  const r = semaine.value[d], dern = r[r.length - 1];
  if (lendemain(dern)) { toast('La plage qui finit le lendemain doit rester la dernière de la journée'); return; }
  const fin = hm(dern[1]), debut = Math.min(fin + 60, 1380);
  if (debut <= fin) { toast('Plus de place après la dernière plage'); return; }
  poser(d, [...r, [hhmm(debut), hhmm(Math.min(debut + 120, 1439))]]);
  await nextTick();
  boite.value.querySelectorAll(`[data-jour="${d}"] input[type=time]`)[r.length * 2]?.focus();
}
// Un jour ouvert reprend les plages du jour ouvert précédent, sinon 08:00 à 17:30
function ouvrir(d, oui) {
  const avant = CAL_ORDER.slice(0, CAL_ORDER.indexOf(d)).reverse().map((x) => semaine.value[x]).find((r) => r.length);
  poser(d, !oui ? [] : avant ? avant.map((x) => [...x]) : [['08:00', '17:30']]);
}
function recopier() {
  const lundi = semaine.value[1];
  semaine.value = semaine.value.map((r, d) => (d >= 2 && d <= 5 ? lundi.map((x) => [...x]) : r));
  toast(lundi.length ? 'Horaires du lundi recopiés du mardi au vendredi' : 'Lundi fermé : mardi à vendredi fermés aussi');
}
</script>

<template>
  <div ref="boite" class="semaine">
    <div v-for="d in CAL_ORDER" :key="d" class="semaine-jour" :data-jour="d"><label class="coche"><input type="checkbox" :checked="semaine[d].length > 0" @change="ouvrir(d, $event.target.checked)">{{ cap1(DAYS[d]) }}</label>
      <div class="semaine-plages"><span v-for="(r, i) in semaine[d]" :key="i" class="semaine-plage"><input class="champ" type="time" :value="r[0]" :aria-label="`${cap1(DAYS[d])}, plage ${i + 1} : début`" @change="changer(d, i, 0, $event.target.value)"> à <input class="champ" type="time" :value="r[1]" :aria-label="`${cap1(DAYS[d])}, plage ${i + 1} : fin`" @change="changer(d, i, 1, $event.target.value)"><small v-if="nuit && lendemain(r)" class="small">le lendemain</small><button type="button" class="text-btn" :aria-label="`Retirer : ${cap1(DAYS[d])}, plage ${i + 1}`" @click="poser(d, semaine[d].filter((_, j) => j !== i))"><Ico n="close" :s="15" /></button></span>
        <span v-if="!semaine[d].length" class="small">{{ nuit ? "rien ce jour-là" : 'fermé' }}</span><button v-else-if="semaine[d].length < 3" type="button" class="text-btn" @click="ajouter(d)">Ajouter une plage</button></div></div>
    <Bouton ico="copy" @click="recopier">Recopier le lundi du mardi au vendredi</Bouton>
  </div>
</template>
