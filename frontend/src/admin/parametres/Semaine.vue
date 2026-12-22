<!-- Éditeur de semaine : 7 jours (lundi d'abord), 3 plages au plus par jour. nuit : plage jusqu'au lendemain permise
     (plannings d'équipements). Une fin « 00:00 » vaut minuit. -->
<script setup>
import { nextTick, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import { CAL_ORDER, DAYS, hm } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';

const p = defineProps({ nuit: Boolean });
const emit = defineEmits(['change']);
const DEFAUT = ['08:00', '17:30'];
const vide = () => Array.from({ length: 7 }, () => []);
const semaine = ref(vide());
const boite = ref(null);
let version = 0;
const cles = ref(0);

const nom = (d) => DAYS[d][0].toUpperCase() + DAYS[d].slice(1);
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const copie = (w) => (w || vide()).map((r) => r.map((x) => [...x]));
const lendemain = (r) => Boolean(r[0] && r[1] && r[1] !== '00:00' && hm(r[1]) <= hm(r[0]));

function set(w) {
  semaine.value = Array.from({ length: 7 }, (_, d) => ((w || [])[d] || []).map(([a, b]) => [a === '24:00' ? '00:00' : a, b === '24:00' ? '00:00' : b]));
  cles.value = ++version;
}
// Valeur envoyée à la passerelle (qui valide : chevauchements, ordre, plage de nuit)
function value() {
  return semaine.value.map((r, d) => r.map(([a, b]) => {
    if (!a || !b) throw new Error(`${nom(d)} : heures de début et de fin requises`);
    return [a, b === '00:00' ? '24:00' : b];
  }));
}
const ligne = (d) => boite.value.querySelector(`.wk-row[data-day="${d}"]`);
function fini(d, focus) {
  cles.value = ++version;
  nextTick(() => {
    const row = ligne(d);
    (focus ? focus(row) : row.querySelector('[data-wk-open]'))?.focus();
    emit('change');
  });
}
function ajouter(d) {
  const r = semaine.value[d], dern = r[r.length - 1], s = hm(dern[0]), e = hm(dern[1]);
  if (e <= s) { toast('La plage qui finit le lendemain doit rester la dernière de la journée'); return; }
  const debut = Math.min(e + 60, 1380);
  if (debut <= e) { toast('Plus de place après la dernière plage'); return; }
  r.push([hhmm(debut), hhmm(Math.min(debut + 120, 1439))]);
  fini(d, (row) => [...row.querySelectorAll('.wk-r')].pop()?.querySelector('input'));
}
function retirer(d, i) { semaine.value[d].splice(i, 1); fini(d); }
// « Ouvert » : ouvre le jour avec les plages du jour ouvert précédent (sinon 08:00 – 17:30), ou le ferme
function ouvrir(d, on) {
  if (!on) semaine.value[d] = [];
  else {
    const avant = CAL_ORDER.slice(0, CAL_ORDER.indexOf(d)).reverse().map((x) => semaine.value[x]).find((r) => r.length);
    semaine.value[d] = avant ? avant.map((x) => [...x]) : [[...DEFAUT]];
  }
  fini(d);
}
function recopier() {
  const w = copie(semaine.value);
  for (const d of [2, 3, 4, 5]) w[d] = w[1].map((x) => [...x]);
  semaine.value = w;
  cles.value = ++version;
  nextTick(() => { boite.value.querySelector('[data-wk-copy]')?.focus(); emit('change'); });
  toast(w[1].length ? 'Horaires du lundi recopiés du mardi au vendredi' : 'Lundi fermé : mardi à vendredi fermés aussi');
}
defineExpose({ set, value });
</script>

<template>
  <div class="wk" ref="boite" :data-overnight="p.nuit ? '1' : undefined">
    <div v-for="d in CAL_ORDER" :key="d" class="wk-row" :data-day="d">
      <label class="check wk-d"><input type="checkbox" data-wk-open :checked="semaine[d].length > 0" @change.stop="ouvrir(d, $event.target.checked)">{{ nom(d) }}</label>
      <div class="wk-rs">
        <template v-if="semaine[d].length">
          <span v-for="(r, i) in semaine[d]" :key="`${cles}-${i}`" class="wk-r">
            <input type="time" v-model="r[0]" :aria-label="`${nom(d)}, plage ${i + 1} : début`" required><span class="wk-sep" aria-hidden="true">–</span><input type="time" v-model="r[1]" :aria-label="`${nom(d)}, plage ${i + 1} : fin`" required><small class="wk-n" :hidden="!(p.nuit && lendemain(r))">le lendemain</small><button type="button" class="wk-x" :data-wk-del="i" :aria-label="`Retirer : ${nom(d)}, plage ${i + 1}`" title="Retirer cette plage" @click="retirer(d, i)"><Icone n="x" /></button></span>
        </template>
        <span v-else class="muted small">{{ p.nuit ? 'rien ce jour-là' : 'fermé' }}</span>
        <button v-if="semaine[d].length && semaine[d].length < 3" type="button" class="btn-ghost sm wk-add" data-wk-add @click="ajouter(d)"><Icone n="plus" />Plage</button>
      </div>
    </div>
    <div class="wk-tools"><button type="button" class="btn-ghost sm" data-wk-copy @click="recopier"><Icone n="copy" />Recopier le lundi du mardi au vendredi</button></div>
  </div>
</template>
