<!-- Jours fériés (avec ceux du Sénégal) et périodes particulières du site réglé -->
<script setup>
import { computed, ref, watch } from 'vue';
import Icone from '../../commun/Icone.vue';
import { calDate, calDescribe, calKey, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { api, del, enc, post } from '../api.js';
import { S, reglages } from '../etat.js';
import { openModal, useEnvoi } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { LS, lsCal, lsQ } from './sites-locaux.js';
import { CAL, anneeCourante, setCal } from './calendrier.js';

// Fêtes musulmanes : seules à date estimée, seules déplacées par « Corriger la date »
const ISLAMIQUES = ['Korité', 'Tabaski', 'Tamkharit', 'Grand Magal de Touba', 'Maouloud'];
CAL.year ||= anneeCourante();
const form = ref(null), remplace = ref(null);
const envoi = useEnvoi();
const c = computed(() => (S.page === 'settings' ? lsCal() : null));
const today = computed(() => { S.tic; return calKey(Date.now()); });
const annees = computed(() => {
  const now = new Date().getFullYear();
  return [...new Set([now, now + 1, now + 2, CAL.year, ...(c.value?.holidays || []).map((h) => Number(h.date.slice(0, 4)))])].filter((y) => y >= now - 1).sort();
});
const feries = computed(() => (c.value?.holidays || []).filter((h) => h.date.startsWith(`${CAL.year}-`)));
const periodes = computed(() => [...(c.value?.periods || [])].sort((a, b) => a.from.localeCompare(b.from)));

// Jours fériés et ramadan proposés pour l'année choisie
let seq = 0;
watch(() => [S.page, LS.site, CAL.year, CAL.version, reglages.n, Boolean(c.value)], async ([page, , year]) => {
  if (page !== 'settings' || !c.value) return;
  const n = ++seq;
  try { const r = await api(lsQ(`/calendar/suggest?year=${year}`)); if (n === seq) CAL.sug = { ...r, year, site: LS.site }; }
  catch { if (n === seq) CAL.sug = null; }
}, { immediate: true });
const sug = computed(() => (CAL.sug && CAL.sug.year === CAL.year && CAL.sug.site === LS.site ? CAL.sug : null));
const manquants = computed(() => sug.value?.missing || []);
const conseil = computed(() => (!sug.value ? '' : manquants.value.length
  ? `${manquants.value.length} ${plural(manquants.value.length, 'jour férié', 'jours fériés')} de ${CAL.year} à ajouter : ${manquants.value.map((h) => `${h.name} (${calDate(h.date, false)}${h.estimated ? ', estimée' : ''})`).join(', ')}.`
  : `Tous les jours fériés du Sénégal ${CAL.year} sont saisis.`));
const ramadan = computed(() => {
  const r = sug.value?.ramadan?.[0];
  return r && !(c.value?.periods || []).some((p) => p.from <= r.to && r.from <= p.to) ? r : null;
});

function annuler() { form.value.reset(); remplace.value = null; }
watch(() => [LS.site, reglages.n], () => { envoi.erreur = ''; });
const ajouter = () => envoi.envoyer('Enregistrement…', async () => {
  const f = form.value, name = f.name.value.trim(), date = f.date.value, rp = remplace.value;
  // date déjà fériée (autre fête) : une seule entrée « A et B », comme deux fêtes le même jour
  const other = lsCal().holidays.find((h) => h.date === date && h.date !== rp?.date);
  let v = await post(lsQ('/calendar/holidays'), { date, name: other && !other.name.split(' et ').includes(name) ? `${other.name} et ${name}` : name });
  // correction : l'ancienne date garde les fêtes non déplacées, sinon elle est retirée
  if (rp && rp.date !== date) v = rp.keep ? await post(lsQ('/calendar/holidays'), { date: rp.date, name: rp.keep }) : await del(lsQ(`/calendar/holidays/${enc(rp.date)}`));
  toast(rp ? `${name} : date corrigée (${calDate(date)})` : `Jour férié ajouté : ${name} (${calDate(date)})`);
  CAL.year = Number(date.slice(0, 4));
  annuler(); setCal(v);
});
function corriger(h) {
  const f = form.value, parts = h.name.split(' et '), mobiles = parts.filter((n) => ISLAMIQUES.includes(n));
  const move = mobiles.length ? mobiles : parts;
  remplace.value = { date: h.date, keep: parts.filter((n) => !move.includes(n)).join(' et ') };
  f.date.value = h.date; f.name.value = move.join(' et ');
  f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); f.date.focus();
}
async function retirerFerie(h) {
  try { setCal(await del(lsQ(`/calendar/holidays/${enc(h.date)}`))); toast(`Jour férié retiré : ${h.name || ''}`); } catch (err) { toast(err.message); }
}
async function retirerPeriode(p) {
  try { setCal(await del(lsQ(`/calendar/periods/${enc(p.id)}`))); toast(`Période retirée : ${p.name || ''}`); } catch (err) { toast(err.message); }
}
const enCours = ref(false);
async function senegal() {
  enCours.value = true;
  try {
    const v = await post(lsQ('/calendar/holidays/senegal'), { year: CAL.year });
    toast(v.added.length ? `${v.added.length} ${plural(v.added.length, 'jour férié ajouté', 'jours fériés ajoutés')} pour ${CAL.year}${v.added.some((h) => h.estimated) ? ' : vérifiez les dates estimées à leur annonce' : ''}` : 'Rien à ajouter');
    setCal(v);
  } catch (err) { toast(err.message); }
  finally { enCours.value = false; }
}
const nouvelleRamadan = () => openModal('period', { preset: { name: `Ramadan ${CAL.year}`, from: ramadan.value.from, to: ramadan.value.to, week: lsCal().week, estimated: true } });
</script>

<template>
  <div class="card narrow" id="cal-card">
    <h2>Jours fériés et périodes particulières</h2>
    <p class="muted small">Un jour férié est fermé toute la journée : sa consommation compte « hors horaires » et rien n'est allumé par les plannings. Une période particulière (ramadan, vacances, horaires d'été) remplace la semaine type du premier au dernier jour inclus.</p>
    <h3 class="cal-h">Jours fériés</h3>
    <div class="cal-bar">
      <label class="cal-y">Année<select id="cal-year" v-model.number="CAL.year"><option v-for="y in annees" :key="y" :value="y">{{ y }}</option></select></label>
      <button type="button" class="btn-ghost sm" data-cal="senegal" :disabled="enCours || (Boolean(sug) && !manquants.length)" @click="senegal"><Icone n="cal" /><span>Ajouter les jours fériés du Sénégal {{ CAL.year }}</span></button>
    </div>
    <p class="hint" id="cal-sen-hint">{{ conseil }}</p>
    <ul class="cal-list" id="cal-holidays">
      <li v-for="h in feries" :key="h.date" class="cal-it" :class="{ past: h.date < today }">
        <span class="cal-d num">{{ calDate(h.date) }}</span>
        <span class="grow"><b>{{ h.name }}</b><span v-if="h.estimated" class="tag" title="Fête musulmane : la date dépend de l'observation de la lune. Corrigez-la à l'annonce officielle.">date estimée</span></span>
        <span class="tools tools-r"><button v-if="h.estimated" type="button" class="btn-ghost sm" :data-hol-fix="h.date" @click="corriger(h)">Corriger la date</button><BoutonConfirme class="btn-ghost sm btn-danger" :data-hol-del="h.date" confirm="Confirmer le retrait" @ok="retirerFerie(h)">Retirer</BoutonConfirme></span>
      </li>
      <li v-if="c && !feries.length" class="muted small">Aucun jour férié saisi pour {{ CAL.year }}.</li>
    </ul>
    <form class="cal-add" id="cal-hol-form" ref="form" @submit.prevent="ajouter">
      <label>Date<input type="date" name="date" required></label>
      <label class="grow">Nom<input name="name" maxlength="60" required placeholder="ex. Journée de l'établissement"></label>
      <div class="cal-add-a"><button type="button" class="btn-ghost sm" id="cal-hol-cancel" :hidden="!remplace" @click="annuler">Annuler</button><button class="btn-primary sm" :disabled="Boolean(envoi.attente)">{{ envoi.attente || (remplace ? 'Enregistrer la date' : 'Ajouter') }}</button></div>
      <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    </form>
    <p class="hint">Fêtes musulmanes (Korité, Tabaski, Tamkharit, Grand Magal, Maouloud) : dates calculées d'avance, à un jour près ; corrigez-les à l'annonce officielle.</p>
    <h3 class="cal-h">Périodes particulières</h3>
    <ul class="cal-list" id="cal-periods">
      <li v-for="p in periodes" :key="p.id" class="cal-it" :class="{ past: p.to < today }">
        <span class="cal-d num"><template v-if="p.from === p.to">{{ calDate(p.from) }}</template><template v-else>du {{ calDate(p.from, p.from.slice(0, 4) !== p.to.slice(0, 4)) }}<br>au {{ calDate(p.to) }}</template></span>
        <span class="grow"><b>{{ p.name }}</b><span v-if="p.estimated" class="tag" title="Dates calculées d'après le calendrier hégirien : à ajuster à l'annonce officielle.">dates estimées</span><span v-if="p.from <= today && today <= p.to" class="tag on">en cours</span><small class="muted">{{ calDescribe(p.week) }}</small></span>
        <span class="tools tools-r"><button type="button" class="btn-ghost sm" :data-per-edit="p.id" @click="openModal('period', { id: p.id })"><Icone n="edit" />Modifier</button><BoutonConfirme class="btn-ghost sm btn-danger" :data-per-del="p.id" confirm="Confirmer le retrait" @ok="retirerPeriode(p)">Retirer</BoutonConfirme></span>
      </li>
      <li v-if="c && !periodes.length" class="muted small">Aucune période particulière.</li>
    </ul>
    <div class="tools">
      <button type="button" class="btn-ghost sm" data-cal="ramadan" :hidden="!ramadan" @click="nouvelleRamadan"><Icone n="cal" /><span>{{ ramadan ? `Ramadan ${CAL.year} (du ${calDate(ramadan.from, false)} au ${calDate(ramadan.to, false)}, dates estimées)` : 'Ramadan' }}</span></button>
      <button type="button" class="btn-ghost sm" data-cal="period-new" @click="openModal('period', {})"><Icone n="plus" /><span>Ajouter une période</span></button>
    </div>
  </div>
</template>
