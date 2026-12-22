// Export des mesures électriques : période libre, pas de regroupement et plage horaire.
// Fonctions pures (heure locale de la passerelle), utilisées par server.js pour le classeur Excel et le CSV.
'use strict';

const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const DAY_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const STEP_LABEL = { 5: '5 min', 10: '10 min', 15: '15 min', 30: '30 min', 60: '1 h', day: 'jour', week: 'semaine', month: 'mois' };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_ROWS = 250000;
const MAX_SPAN_DAYS = 400;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const hm = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const isMinutes = (step) => typeof step === 'number';

// « du lundi au vendredi », « tous les jours », « lun., mer., sam. »
function daysLabel(days) {
  const set = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (set.length === 7) return 'tous les jours';
  const mon = set.map((d) => (d + 6) % 7); // lundi = 0
  const run = mon.every((d, i) => i === 0 || d === mon[i - 1] + 1);
  if (run && set.length >= 3) return `du ${DAY_NAMES[set[0]]} au ${DAY_NAMES[set[set.length - 1]]}`;
  return set.map((d) => DAY_SHORT[d]).join(' ');
}

function parseTime(v, name) {
  if (v === null || v === undefined || v === '') return null;
  const n = /^\d+$/.test(String(v)) ? Number(v) : Date.parse(v);
  if (!Number.isFinite(n)) throw httpError(400, `${name} : date invalide`);
  return n;
}

/**
 * Lit les paramètres d'un export (query string) et les valide.
 * devices=a,b (ou device=a) · from, to (ms ou ISO ; sinon hours=N avant maintenant) ·
 * step=5|10|15|30|60|day|week|month · slot=all|occ|off|custom (+ slotStart, slotEnd HH:MM, days=1,2,…)
 */
function parseExport(q, { now = Date.now(), bucketMin = 5, occupancy, deviceIds }) {
  const list = (q.get('devices') || q.get('device') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ids = list.length ? list : deviceIds;
  const unknown = ids.filter((id) => !deviceIds.includes(id));
  if (unknown.length) throw httpError(400, `Équipement inconnu : ${unknown.join(', ')}`);
  if (!ids.length) throw httpError(404, 'Aucun équipement à exporter');

  let to = parseTime(q.get('to'), 'Fin de la période') ?? now;
  if (to > now) to = now;
  const hours = Number(q.get('hours'));
  let from = parseTime(q.get('from'), 'Début de la période') ?? to - (hours > 0 ? hours : 168) * 3600000;
  if (from >= to) throw httpError(400, 'La fin de la période doit être après son début (et pas dans le futur)');
  if (to - from > MAX_SPAN_DAYS * 86400000) throw httpError(400, `Période trop longue : ${MAX_SPAN_DAYS} jours au plus`);

  const rawStep = String(q.get('step') || (hours && hours <= 48 ? bucketMin : 60));
  const step = STEP_LABEL[rawStep] && !/^\d+$/.test(rawStep) ? rawStep : Number(rawStep);
  if (isMinutes(step) && (!STEP_LABEL[step] || step < bucketMin || step % bucketMin)) {
    throw httpError(400, `Pas invalide : ${Object.keys(STEP_LABEL).filter((k) => !/^\d+$/.test(k) || (Number(k) >= bucketMin && Number(k) % bucketMin === 0)).map((k) => STEP_LABEL[k]).join(', ')}`);
  }

  const kind = q.get('slot') || 'all';
  let slot;
  if (kind === 'all') slot = { kind, label: 'toute la journée' };
  else if (kind === 'occ') slot = { kind, label: `heures d'occupation (${occupancy.label || `${occupancy.start}–${occupancy.end}, ${daysLabel(occupancy.days)}`})` };
  else if (kind === 'off') slot = { kind, label: "hors heures d'occupation" };
  else if (kind === 'custom') {
    const start = q.get('slotStart') || '', end = q.get('slotEnd') || '';
    if (!HHMM.test(start) || !HHMM.test(end)) throw httpError(400, 'Plage horaire : heures de début et de fin au format HH:MM');
    if (start === end) throw httpError(400, 'Plage horaire : le début et la fin sont identiques');
    const days = (q.get('days') ?? '0,1,2,3,4,5,6').split(',').filter((d) => d !== '').map(Number);
    if (!days.length || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw httpError(400, 'Plage horaire : choisissez au moins un jour');
    slot = { kind, start, end, days: [...new Set(days)], label: `${start}–${end}${hm(end) < hm(start) ? ' (jusqu\'au lendemain)' : ''}, ${daysLabel(days)}` };
  } else throw httpError(400, 'Plage horaire inconnue');

  const groups = countGroups(from, to, step);
  if (groups * ids.length > MAX_ROWS) {
    throw httpError(400, `Trop de lignes (${groups * ids.length}) : choisissez un pas plus grand, une période plus courte ou moins d'équipements`);
  }
  return { ids, from, to, step, stepLabel: STEP_LABEL[step], slot, unit: isMinutes(step) && step < 60 ? 'Wh' : 'kWh' };
}

// Début du groupe (heure locale) qui contient ts
function groupStart(ts, step) {
  const d = new Date(ts);
  if (isMinutes(step)) {
    const min = d.getHours() * 60 + d.getMinutes();
    d.setHours(0, Math.floor(min / step) * step, 0, 0);
    return d.getTime();
  }
  d.setHours(0, 0, 0, 0);
  if (step === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // lundi
  if (step === 'month') d.setDate(1);
  return d.getTime();
}
function groupEnd(start, step) {
  const d = new Date(start);
  if (isMinutes(step)) return start + step * 60000;
  if (step === 'day') d.setDate(d.getDate() + 1);
  if (step === 'week') d.setDate(d.getDate() + 7);
  if (step === 'month') d.setMonth(d.getMonth() + 1);
  return d.getTime();
}
function countGroups(from, to, step) {
  if (isMinutes(step)) return Math.ceil((to - groupStart(from, step)) / (step * 60000));
  let n = 0;
  for (let s = groupStart(from, step); s < to && n <= MAX_ROWS; s = groupEnd(s, step)) n++;
  return n;
}

// La tranche (repérée par son milieu) est-elle dans la plage horaire demandée ?
function inSlot(mid, slot, isOffHours) {
  if (slot.kind === 'all') return true;
  if (slot.kind === 'occ') return !isOffHours(mid);
  if (slot.kind === 'off') return isOffHours(mid);
  const d = new Date(mid), min = d.getHours() * 60 + d.getMinutes(), a = hm(slot.start), b = hm(slot.end);
  if (a < b) return slot.days.includes(d.getDay()) && min >= a && min < b;
  // Plage de nuit (ex. 22:00–06:00) : le matin appartient au jour où la plage a commencé
  if (min >= a) return slot.days.includes(d.getDay());
  if (min < b) return slot.days.includes((d.getDay() + 6) % 7);
  return false;
}

/**
 * Regroupe les tranches d'un équipement : une ligne par groupe qui contient au moins une tranche mesurée.
 * buckets : [{ ts, avgPower, maxPower, energyWh, voltage, current, tempC, partial? }] (ordre chronologique)
 */
function aggregate(buckets, { from, to, step, slot, bucketMin, thresholdW = 3, isOffHours }) {
  const half = (bucketMin * 60000) / 2;
  const rows = new Map();
  for (const b of buckets) {
    if (b.ts < from || b.ts >= to) continue;
    const mid = b.ts + half;
    if (!inSlot(mid, slot, isOffHours)) continue;
    const g = groupStart(b.ts, step);
    let r = rows.get(g);
    if (!r) {
      r = { start: Math.max(g, from), end: Math.min(groupEnd(g, step), to), energyWh: 0, offWh: 0, sumP: 0, maxP: 0, n: 0,
        sumV: 0, nV: 0, sumI: 0, nI: 0, sumT: 0, nT: 0, onMin: 0, partial: false };
      rows.set(g, r);
    }
    const e = b.energyWh || 0;
    r.energyWh += e;
    if (isOffHours(mid)) r.offWh += e;
    r.sumP += b.avgPower || 0; r.maxP = Math.max(r.maxP, b.maxPower || 0); r.n += 1;
    if (b.voltage != null) { r.sumV += b.voltage; r.nV += 1; }
    if (b.current != null) { r.sumI += b.current; r.nI += 1; }
    if (b.tempC != null) { r.sumT += b.tempC; r.nT += 1; }
    if ((b.avgPower || 0) >= thresholdW) r.onMin += bucketMin;
    if (b.partial) r.partial = true;
  }
  const rd = (x, d) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
  return [...rows.values()].map((r) => ({
    start: r.start, end: r.end, energyWh: rd(r.energyWh, 3), offWh: rd(r.offWh, 3),
    avgPower: rd(r.sumP / r.n, 1), maxPower: rd(r.maxP, 1),
    voltage: r.nV ? rd(r.sumV / r.nV, 1) : null, current: r.nI ? rd(r.sumI / r.nI, 3) : null, tempC: r.nT ? rd(r.sumT / r.nT, 1) : null,
    onMin: r.onMin, buckets: r.n, partial: r.partial
  }));
}

module.exports = { parseExport, aggregate, groupStart, groupEnd, inSlot, daysLabel, STEP_LABEL, MAX_ROWS };
