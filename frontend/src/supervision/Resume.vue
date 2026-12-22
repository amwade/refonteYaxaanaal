<!-- Puissance actuelle, énergie du jour par bâtiment (part hors horaires en orange), consommation et économies du mois -->
<script setup>
import { computed } from 'vue';
import ProfilJour from './ProfilJour.vue';
import { DAYS, hhmm, kwh, nf, plural } from '../commun/outils.js';
import { S, siteTariff } from './etat.js';
import { buildingGroups, offTodayWh } from './lieux.js';

const power = computed(() => S.devices.filter((d) => d.online).reduce((a, d) => a + (d.status?.apower || 0), 0));
const today = computed(() => S.devices.reduce((a, d) => a + (d.todayWh || 0), 0));
const horsHoraires = computed(() => buildingGroups(S.devices).reduce((a, g) => a + Math.min(g.items.reduce((x, d) => x + (d.todayWh || 0), 0), g.items.reduce((x, d) => x + offTodayWh(d), 0)), 0));
const note = computed(() => {
  if (!S.lu) return ['num', ''];
  if (!(today.value > 0)) return ['muted', S.devices.length ? "Pas encore de consommation mesurée aujourd'hui." : ''];
  return horsHoraires.value >= 5 ? ['warn', `${kwh(horsHoraires.value)} kWh consommés hors horaires aujourd'hui`] : ['muted', "Rien consommé hors horaires aujourd'hui."];
});

const pointe = computed(() => (S.energy?.peak ? `Pointe sur 5 min : ${nf(S.energy.peak.w)} W à ${hhmm(S.energy.peak.ts)}` : ''));
const comparaison = computed(() => {
  const c = S.energy?.compare, day = DAYS[new Date().getDay()];
  if (!c) return '';
  return Math.abs(c.pct) < 1 ? `Autant que ${day} dernier à la même heure` : `${nf(Math.abs(c.pct))} % de ${c.pct < 0 ? 'moins' : 'plus'} que ${day} dernier à la même heure`;
});

const mois = computed(() => S.savings?.label.replace(/\s\d{4}$/, ''));
const argent = computed(() => S.savings?.savedCost != null);
const coupures = computed(() => {
  const v = S.savings;
  if (!v) return '';
  return v.cuts ? `${argent.value ? `${kwh(v.savedWh)} kWh évités · ` : ''}${v.cuts} ${plural(v.cuts, 'coupure')}`
    : `Aucune coupure comptée pour l'instant${argent.value ? '' : ', tarif non renseigné'}`;
});

// Consommation depuis le 1er du mois (tout le site), face aux mêmes jours du mois précédent si les mesures sont complètes
const conso = computed(() => {
  const v = S.month;
  if (!v?.devices?.length) return null;
  let wh = 0, debut = null;
  for (const b of v.buckets) {
    const jour = Object.values(b.d);
    if (jour.length && debut == null) debut = b.ts;
    wh += jour.reduce((a, [w]) => a + w, 0);
  }
  const comptes = v.devices.filter((d) => d.cmp && (d.cmp.wh > 0 || d.cmp.prevWh > 0));
  const avant = comptes.reduce((a, d) => a + d.cmp.prevWh, 0), pendant = comptes.reduce((a, d) => a + d.cmp.wh, 0);
  const pct = comptes.length && comptes.every((d) => d.cmp.ok) && avant >= 50 ? Math.round(((pendant - avant) / avant) * 100) : null;
  const premier = new Date(v.buckets[0].ts);
  const nom = (d) => d.toLocaleDateString('fr-FR', { month: 'long' });
  const precedent = nom(new Date(premier.getFullYear(), premier.getMonth() - 1, 1));
  const de = /^[aeio]/.test(precedent) ? `d'${precedent}` : `de ${precedent}`;
  let texte = '';
  if (pct != null) texte = pct === 0 ? `Autant que les mêmes jours ${de}` : `${nf(Math.abs(pct))} % de ${pct < 0 ? 'moins' : 'plus'} que les mêmes jours ${de}`;
  else if (debut != null && debut > v.buckets[0].ts) texte = `Mesures depuis le ${new Date(debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
  else if (v.days) texte = `Pas de comparaison, mesures de ${precedent} incomplètes`;
  return { mois: nom(premier), wh, texte, mesure: debut != null };
});

// Objectif du mois réglé dans Paramètres du site ; orange à partir de l'alerte (80 %)
const objectif = computed(() => {
  const o = S.month?.objective;
  if (!o) return null;
  const fin = new Date();
  fin.setMonth(fin.getMonth() + 1, 0);
  return {
    cible: kwh(o.targetWh), pct: o.pct, alerte: o.wh >= o.targetWh * 0.8,
    depasse: o.wh > o.targetWh ? `Objectif dépassé de ${kwh(o.wh - o.targetWh)} kWh` : '',
    rythme: o.projectedWh ? `Au rythme actuel : environ ${kwh(o.projectedWh)} kWh au ${fin.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : '',
    trop: o.projectedWh > o.targetWh
  };
});

</script>

<template>
  <section class="card sum" aria-label="Consommation du site">
    <div class="sum-k"><span class="sum-l">Puissance actuelle</span><span class="sum-v num"><span id="k-power">{{ S.lu && S.devices.length ? nf(power, power < 100 && power > 0 ? 1 : 0) : '–' }}</span><small>W</small></span><span class="sum-s num" id="k-peak">{{ pointe }}</span></div>
    <div class="sum-e">
      <div class="sum-eh"><span class="sum-l">Énergie aujourd'hui</span><span class="num"><b id="k-today">{{ S.lu ? `${kwh(today)} kWh` : '–' }}</b> <span class="muted" id="k-today-s">{{ S.lu && siteTariff() ? `≈ ${nf((today / 1000) * siteTariff())} ${S.cfg.currency}` : '' }}</span></span></div>
      <div class="sum-f"><p class="ebar-off" :class="note[0]" id="k-off-s">{{ note[1] }}</p><p class="sum-s num" id="k-cmp">{{ comparaison }}</p></div>
      <ProfilJour />
    </div>
    <div class="sum-k" id="k-month-box"><span class="sum-l">{{ conso ? `Consommé en ${conso.mois}` : 'Consommé ce mois' }}</span><span class="sum-v num"><span id="k-month">{{ conso?.mesure ? kwh(conso.wh) : '–' }}</span><small>kWh</small></span>
      <template v-if="objectif && conso?.mesure">
        <span class="sum-s num" id="k-obj">sur un objectif de {{ objectif.cible }} kWh · {{ objectif.pct }} %</span>
        <div class="obj-bar" :class="{ warn: objectif.alerte }" role="progressbar" aria-label="Part de l'objectif du mois consommée" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.min(objectif.pct, 100)" :aria-valuetext="`${objectif.pct} %`"><span :style="{ width: `${Math.min(objectif.pct, 100)}%` }"></span></div>
        <span v-if="objectif.depasse" class="sum-s num warn" id="k-obj-over">{{ objectif.depasse }}</span>
      </template>
      <span class="sum-s num" id="k-month-c">{{ conso?.mesure && siteTariff() ? `≈ ${nf((conso.wh / 1000) * siteTariff())} ${S.cfg.currency}` : '' }}</span><span class="sum-s num" id="k-month-s">{{ conso?.texte }}</span>
      <span v-if="objectif?.rythme && conso?.mesure" class="sum-s num" :class="{ warn: objectif.trop }" id="k-obj-pace">{{ objectif.rythme }}</span></div>
    <div class="sum-k"><span class="sum-l" id="k-save-l">{{ S.savings ? `Économisé en ${mois}` : 'Économisé ce mois' }}</span><span class="sum-v num"><span id="k-save">{{ !S.savings ? '–' : argent ? nf(S.savings.savedCost) : kwh(S.savings.savedWh) }}</span><small id="k-save-u">{{ !S.savings ? 'FCFA' : argent ? S.savings.currency : 'kWh' }}</small></span><span class="sum-s num" id="k-save-s">{{ coupures }}</span>
      <div class="sum-mo" id="k-moff" :hidden="S.savings?.offWh == null"><span class="sum-l" id="k-moff-l">{{ S.savings?.offWh == null ? 'Consommé hors horaires ce mois' : `Consommé hors horaires en ${mois}` }}</span>
        <span class="sum-m num" :class="{ warn: S.savings?.offWh >= 5 }" id="k-moff-v"><template v-if="S.savings?.offWh != null">{{ kwh(S.savings.offWh) }} kWh <small v-if="S.savings.offCost != null">≈ {{ nf(S.savings.offCost) }} {{ S.savings.currency }}</small></template></span></div></div>
  </section>
</template>
