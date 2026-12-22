<!-- Carte complète du courant (mêmes textes que sur la supervision) -->
<script setup>
import { computed } from 'vue';
import { dayLabel, hhmm } from '../../commun/outils.js';
import { PW } from './releves.js';
import { PW_STATE, pwEvent, pwMetrics } from '../../supervision/courant.js';

const etat = computed(() => (PW.v ? PW_STATE[PW.v.state] || PW_STATE.normal : ['off', '–']));
const metrics = computed(() => (PW.v ? pwMetrics(PW.v) : []));
const events = computed(() => (PW.v?.events || []).map((e) => ({ e, x: pwEvent(e) })));
const sous = computed(() => {
  const p = PW.v; if (!p) return '';
  return p.state === 'dark' ? `Tous les modules sont injoignables depuis ${hhmm(p.since)} : ${p.darkWhy || 'coupure de courant ou panne du Wi-Fi'}. La passerelle le dira au retour des modules.`
    : p.state === 'low' ? `Tension trop basse depuis ${hhmm(p.since)} : les climatiseurs et les moteurs chauffent.`
      : p.state === 'high' ? `Tension trop haute depuis ${hhmm(p.since)} : risque pour les équipements électroniques.`
        : 'Tension mesurée par les modules ; coupures repérées au redémarrage des modules.';
});
</script>

<template>
  <section class="card stack" id="pw-full">
    <div class="card-h"><div><h2>Courant électrique</h2><p class="muted small" id="pw-sub">{{ sous }}</p></div><span class="pill" :class="etat[0]" id="pw-pill">{{ etat[1] }}</span></div>
    <div class="detail-grid num" id="pw-metrics"><div v-for="[k, v, u, s] in metrics" :key="k" class="metric"><span>{{ k }}</span><b>{{ v }}<small v-if="u">{{ u }}</small></b><small v-if="s" class="muted small">{{ s }}</small></div></div>
    <h3 class="pw-h">30 derniers jours</h3>
    <ol class="events pw-events" id="pw-events">
      <template v-if="PW.v">
        <li v-if="!events.length" class="muted small">Aucune coupure ni tension anormale sur les 30 derniers jours.</li>
        <li v-for="(l, i) in events" :key="i"><time class="num" :datetime="new Date(l.e.start).toISOString()" :title="new Date(l.e.start).toLocaleString('fr-FR')">{{ dayLabel(l.e.start) }}</time><div><span :class="l.x.warn ? 'warn-t' : ''">{{ l.x.title }}</span><small>{{ l.x.detail.filter(Boolean).join(' · ') }}</small></div></li>
      </template>
    </ol>
    <slot />
  </section>
</template>
