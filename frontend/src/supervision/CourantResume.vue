<!-- Tableau de bord : une ligne d'état et le nombre de coupures du mois -->
<script setup>
import { computed } from 'vue';
import { hhmm, nf, plural } from '../commun/outils.js';
import { PW } from './etat.js';
import { pwWhen } from './courant.js';

const titre = computed(() => {
  const p = PW.v; if (!p) return 'Courant électrique';
  const v = p.now, volts = v.voltage != null ? `, ${nf(v.voltage)} V` : '';
  // sans tension relevée (aucun module joignable), rien ne permet de dire que le courant est stable
  return p.state === 'dark' ? `Tous les modules injoignables depuis ${hhmm(p.since)}`
    : p.state === 'low' ? `Tension trop basse${volts}` : p.state === 'high' ? `Tension trop haute${volts}`
    : v.voltage != null ? `Courant stable${volts}` : 'Tension non mesurée';
});
const detail = computed(() => {
  const p = PW.v; if (!p) return '';
  const lastCut = p.events.find((e) => e.kind === 'cut' || e.kind === 'partial');
  return p.state === 'dark' ? 'Coupure de courant ou panne du Wi-Fi.'
    : p.month.cuts ? `${nf(p.month.cuts)} ${plural(p.month.cuts, 'coupure')} ce mois${lastCut ? `, la dernière : ${pwWhen(lastCut.start)}` : ''}`
    : !p.now.modules ? 'Aucun module joignable pour relever la tension.' : 'Aucune coupure ce mois.';
});
const st = computed(() => (!PW.v ? undefined : PW.v.state === 'dark' ? 'bad' : PW.v.state === 'normal' ? '' : 'warn'));
</script>

<template>
  <section class="card pw-mini" id="dash-pw-card" :data-st="st">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>
    <div><b id="dash-pw">{{ titre }}</b><span class="muted" id="dash-power">{{ detail }}</span></div>
  </section>
</template>
