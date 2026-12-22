<!-- Export des mesures : équipements, période, pas de regroupement, plage horaire -->
<script setup>
import { computed, ref, watch } from 'vue';
import { CAL_ORDER, DAYS, nf } from '../../commun/outils.js';
import { API, api, download } from '../api.js';
import { S, can } from '../etat.js';
import { EXPORT } from './export.js';

const PERIODES = [['today', "Aujourd'hui"], ['yesterday', 'Hier'], ['7d', '7 derniers jours'], ['week', 'Cette semaine'], ['month', 'Ce mois-ci'], ['lastmonth', 'Mois dernier'], ['30d', '30 derniers jours']];
const PAS = [['5', '5 min (toutes les mesures)'], ['15', '15 min'], ['30', '30 min'], ['60', '1 heure'], ['day', '1 jour'], ['week', '1 semaine'], ['month', '1 mois']];
const PLAGES = { all: 'Toute la journée', occ: "Heures d'occupation (calendrier du site)", off: "Hors heures d'occupation", custom: 'Plage personnalisée…' };
const STEP_MIN = { day: 1440, week: 10080, month: 43200 };
const pad2 = (n) => String(n).padStart(2, '0');
const toLocal = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fromLocal = (v) => (v ? new Date(v).getTime() : NaN);
const dayStart = (ts, add = 0) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + add); return d.getTime(); };
const quand = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const info = ref(null), preset = ref('7d'), from = ref(''), to = ref(''), step = ref('60'), slot = ref('all'), slotStart = ref('08:00'), slotEnd = ref('18:00');
const decoches = ref(new Set()), jours = ref(null), erreur = ref(''), prepare = ref('');
let pasTouche = false;

function periode(p) {
  const now = Date.now(), d = new Date(), mon = dayStart(now, -((d.getDay() + 6) % 7));
  const first = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), prev = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const R = { today: [dayStart(now), now, '60'], yesterday: [dayStart(now, -1), dayStart(now), '60'], '7d': [now - 7 * 86400000, now, '60'],
    week: [mon, now, 'day'], month: [first, now, 'day'], lastmonth: [prev, first, 'day'], '30d': [now - 30 * 86400000, now, 'day'] }[p];
  if (!R) return;
  preset.value = p;
  from.value = toLocal(R[0]); to.value = toLocal(R[1]);
  if (!pasTouche) step.value = R[2];
}
watch(() => EXPORT.n, () => {
  if (!can('manage')) return; // rapports et exports : gestionnaire de site
  jours.value ||= new Set(S.cfg.occupancy.days);
  if (!from.value) periode(preset.value);
  api('/export/info').then((i) => { info.value = i; }).catch(() => {});
}, { immediate: true });

const choisis = computed(() => S.devices.filter((d) => !decoches.value.has(d.id)).map((d) => d.id));
const tous = computed(() => decoches.value.size === 0);
const cocherTout = (on) => { decoches.value = new Set(on ? [] : S.devices.map((d) => d.id)); };
function cocher(id, on) { const s = new Set(decoches.value); if (on) s.delete(id); else s.add(id); decoches.value = s; }
function cocherJour(d, on) { const s = new Set(jours.value); if (on) s.add(d); else s.delete(d); jours.value = s; }

// Paramètres de l'export, contrôlés avant l'envoi
const params = computed(() => {
  const a = fromLocal(from.value), b = Math.min(fromLocal(to.value), Date.now());
  const devs = choisis.value, days = CAL_ORDER.filter((d) => jours.value?.has(d));
  let error = null;
  if (!devs.length) error = 'Choisissez au moins un équipement.';
  else if (!Number.isFinite(a) || !Number.isFinite(b)) error = 'Indiquez le début et la fin de la période.';
  else if (a >= b) error = 'La fin de la période doit être après son début (et pas dans le futur).';
  else if (slot.value === 'custom' && (!slotStart.value || !slotEnd.value || slotStart.value === slotEnd.value)) error = 'Plage personnalisée : indiquez deux heures différentes.';
  else if (slot.value === 'custom' && !days.length) error = 'Plage personnalisée : cochez au moins un jour.';
  const q = new URLSearchParams({ from: String(a), to: String(b), step: step.value, slot: slot.value });
  if (devs.length !== S.devices.length) q.set('devices', devs.join(','));
  if (slot.value === 'custom') { q.set('slotStart', slotStart.value); q.set('slotEnd', slotEnd.value); q.set('days', days.join(',')); }
  return { q, from: a, to: b, devs, days, error };
});
// Nombre de lignes par équipement, compté comme le serveur (groupes calés sur l'heure locale)
function lignes(a, b, pas) {
  const gs = (ts) => {
    const d = new Date(ts);
    if (!STEP_MIN[pas]) { const m = Number(pas), min = d.getHours() * 60 + d.getMinutes(); d.setHours(0, Math.floor(min / m) * m, 0, 0); return d.getTime(); }
    d.setHours(0, 0, 0, 0);
    if (pas === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (pas === 'month') d.setDate(1);
    return d.getTime();
  };
  if (!STEP_MIN[pas]) return Math.ceil((b - gs(a)) / (Number(pas) * 60000));
  let n = 0;
  for (let t = gs(a); t < b && n < 1e6; n++) {
    const d = new Date(t);
    if (pas === 'day') d.setDate(d.getDate() + 1); else if (pas === 'week') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1);
    t = d.getTime();
  }
  return n;
}
function textePlage(days) {
  if (slot.value !== 'custom') { const t = PLAGES[slot.value]; return t.charAt(0).toLowerCase() + t.slice(1); }
  const wk = [1, 2, 3, 4, 5].every((d) => days.includes(d)) && days.length === 5 ? 'du lundi au vendredi'
    : days.length === 7 ? 'tous les jours' : days.map((d) => `${DAYS[d].slice(0, 3)}.`).join(' ');
  return `${slotStart.value} – ${slotEnd.value}${slotEnd.value < slotStart.value ? ' (jusqu\'au lendemain)' : ''}, ${wk}`;
}
const resume = computed(() => {
  S.tic;
  const p = params.value, i = info.value;
  if (p.error) return { texte: p.error, warn: true };
  const n = Math.max(1, lignes(p.from, p.to, step.value));
  const unit = { 5: '5 min', 15: '15 min', 30: '30 min', 60: 'heure', day: 'jour', week: 'semaine', month: 'mois' }[step.value];
  const parts = [`${p.devs.length} équipement${p.devs.length > 1 ? 's' : ''}`, `du ${quand(p.from)} au ${quand(p.to)}`, `une ligne par ${unit}`, `plage : ${textePlage(p.days)}`];
  const total = n * p.devs.length;
  let warn = '', bad = false;
  if (i && total > i.maxRows) { warn = ` Trop de lignes (≈ ${nf(total)}) : choisissez un pas plus grand ou une période plus courte.`; bad = true; }
  else if (i?.first && p.from < i.first) warn = ` Pas de mesure avant le ${quand(i.first)} : le fichier commencera à cette date.`;
  return { texte: `${parts.join(' · ')}. Au plus ${nf(n)} ligne${n > 1 ? 's' : ''} par équipement.${warn}`, warn: bad };
});
const disponibles = computed(() => (info.value?.first ? `Mesures conservées ${nf(info.value.retentionDays)} jours : disponibles depuis le ${quand(info.value.first)}.`
  : info.value ? 'Aucune mesure enregistrée pour l\'instant.' : ''));

async function exporter(e) {
  const fmt = e.submitter?.value || 'xlsx', p = params.value;
  erreur.value = '';
  if (p.error) { erreur.value = p.error; return; }
  prepare.value = fmt;
  try { await download(`${API}/export.${fmt}?${p.q}`); }
  catch (err) { erreur.value = err.message; }
  finally { prepare.value = ''; }
}
</script>

<template>
  <div class="card narrow">
    <h2>Mesures électriques</h2>
    <p class="muted">Choisissez les équipements, la période, le pas de regroupement et la plage horaire. Le classeur Excel
      contient un résumé, un comparatif des équipements et une feuille par équipement ; le CSV, une ligne par équipement et par pas.</p>
    <form id="export-form" class="exp-form" novalidate @submit.prevent="exporter">
      <fieldset class="exp-f">
        <legend>Équipements</legend>
        <label class="check"><input type="checkbox" id="exp-all" :checked="tous" @change="cocherTout($event.target.checked)">Tous les équipements</label>
        <div class="exp-devs" id="exp-devs">
          <label v-for="d in S.devices" :key="d.id" class="check"><input type="checkbox" name="dev" :value="d.id" :checked="!decoches.has(d.id)" @change="cocher(d.id, $event.target.checked)">{{ d.name }}<span v-if="d.room" class="muted small">{{ d.room }}</span></label>
          <p v-if="!S.devices.length" class="hint">Aucun équipement pour l'instant.</p>
        </div>
      </fieldset>
      <fieldset class="exp-f">
        <legend>Période</legend>
        <div class="seg exp-presets" id="exp-presets" role="group" aria-label="Période rapide">
          <button v-for="[k, l] in PERIODES" :key="k" type="button" :data-preset="k" :aria-pressed="preset === k" @click="periode(k)">{{ l }}</button>
        </div>
        <div class="form-grid">
          <label>Du<input type="datetime-local" name="from" required v-model="from" @input="preset = ''"></label>
          <label>Au<input type="datetime-local" name="to" required v-model="to" @input="preset = ''"></label>
        </div>
        <p class="hint" id="exp-avail">{{ disponibles }}</p>
      </fieldset>
      <div class="form-grid">
        <label>Pas (une ligne par…)<select name="step" id="exp-step" v-model="step" @change="pasTouche = true">
          <option v-for="[k, l] in PAS" :key="k" :value="k" :hidden="info ? !info.steps.includes(k) : false" :disabled="info ? !info.steps.includes(k) : false">{{ l }}</option>
        </select></label>
        <label>Plage horaire<select name="slot" id="exp-slot" v-model="slot">
          <option v-for="(l, k) in PLAGES" :key="k" :value="k">{{ l }}</option>
        </select></label>
      </div>
      <fieldset class="exp-f" id="exp-custom" :hidden="slot !== 'custom'">
        <legend>Plage personnalisée</legend>
        <div class="form-grid">
          <label>De<input type="time" name="slotStart" v-model="slotStart"></label>
          <label>À<input type="time" name="slotEnd" v-model="slotEnd"></label>
        </div>
        <div class="day-list" id="exp-days"><label v-for="d in CAL_ORDER" :key="d" class="check"><input type="checkbox" name="day" :value="d" :checked="jours?.has(d)" @change="cocherJour(d, $event.target.checked)">{{ DAYS[d][0].toUpperCase() + DAYS[d].slice(1) }}</label></div>
        <p class="hint">Une plage qui finit avant de commencer (ex. 22:00 – 06:00) court jusqu'au lendemain matin.</p>
      </fieldset>
      <p class="exp-sum" :class="{ warn: resume.warn }" id="exp-sum" aria-live="polite">{{ resume.texte }}</p>
      <p class="form-err" :hidden="!erreur">{{ erreur }}</p>
      <div class="form-actions">
        <button v-for="[fmt, cls, l] in [['xlsx', 'btn-primary', 'Télécharger en Excel'], ['pdf', 'btn-primary', 'Télécharger en PDF'], ['csv', 'btn-ghost', 'Télécharger en CSV']]" :key="fmt" type="submit" :class="cls" :value="fmt" :disabled="prepare === fmt">
          <template v-if="prepare === fmt">Préparation du fichier…</template><template v-else><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>{{ l }}</template></button>
      </div>
    </form>
  </div>
</template>
