// Équipements : état en toutes lettres, regroupements par bâtiment ou pièce et leurs totaux (repris de pages/app.js).
import { shallowReactive } from 'vue';
import { calWhen, dur, hhmm, kwh, nf, senIssue, senMotion, senWhen, senDeg } from '../commun/outils.js';
import { PW, S, bOf, isOffHours, linkWaiting, matches, midnight, place, rOf, step, watts, when } from './etat.js';

// accordé avec « équipement » (allumé, éteint, arrêté), et sa couleur
export function devState(d) {
  const s = d.status || {}, on = Boolean(s.output), light = d.type === 'light';
  const since = (ts) => (ts ? ` depuis ${when(ts)}` : ''); // absente si la passerelle ne la connaît pas
  if (linkWaiting(d)) return ['off', 'En attente de raccordement'];
  if (!d.online) return ['bad', `Hors ligne${since(d.lastSeen)}, ${PW.v?.state === 'dark' ? PW.v.darkWhy || 'coupure de courant ou panne du Wi-Fi' : d.internet ? 'liaison par Internet coupée' : 'module injoignable'}`];
  if (s.overtemp) return ['bad', 'Surchauffe du module, relais coupé'];
  const extra = [];
  if (s.timerEndsAt > Date.now()) extra.push(`arrêt à ${hhmm(s.timerEndsAt)}`);
  else if (d.nextAction && d.nextAction.on !== on) extra.push(`${d.nextAction.on ? 'allumage' : 'arrêt'} programmé ${calWhen(d.nextAction.ts)}`);
  else if (on && d.autoOffAt) extra.push(`arrêt automatique à ${d.autoOffAt}`);
  if (on && d.offHoursNow && (s.apower || 0) >= (d.onThresholdW ?? 3)) return ['warn', [`En marche hors horaires${since(d.offHoursSince ?? d.stateSince)}`, ...extra].join(', ')];
  if (!on && d.offHours24hWh >= 50) extra.push(`${dur(d.offHours24hMin)} de marche hors horaires sur 24 h`);
  return [on ? 'on' : 'off', [(on ? (light ? 'Allumé' : 'En marche') : (light ? 'Éteint' : 'Arrêté')) + since(d.stateSince), ...extra].join(', ')];
}

export function senRowState(s) {
  const issue = senIssue(s);
  if (issue) return issue;
  if (s.kind === 'motion') return [s.motion ? 'on' : 'off', senMotion(s)];
  return ['on', s.heardAt ? `Dernière mesure ${senWhen(s.heardAt)}` : 'En ligne'];
}
export const senShort = (s) => {
  const v = s.values || {};
  if (s.kind === 'motion') return v.illuminance != null ? `${nf(v.illuminance)} lx` : '–';
  return [v.temperature != null && senDeg(v.temperature), v.humidity != null && `${nf(v.humidity)} %`].filter(Boolean).join(' · ') || '–';
};

// par bâtiment, « Sans bâtiment » en dernier ; un seul groupe « Équipements » si aucun bâtiment n'est renseigné
export function buildingGroups(list) {
  const m = new Map();
  for (const d of list) { const b = bOf(d); if (!m.has(b)) m.set(b, []); m.get(b).push(d); }
  const named = [...m.keys()].some(Boolean);
  return [...m.entries()].sort(([a], [z]) => (!a - !z) || a.localeCompare(z, 'fr', { numeric: true }))
    .map(([b, items]) => ({ b, items, label: b || (named ? 'Sans bâtiment' : 'Équipements') }));
}
// Énergie du jour hors horaires : valeur de la passerelle, sinon calculée sur l'historique chargé
export function offTodayWh(d) {
  if (d.offHoursTodayWh != null) return d.offHoursTodayWh;
  const mid = midnight(), thr = d.onThresholdW ?? 3;
  let wh = 0;
  for (const [ts, r] of S.hist[d.id] || []) if (ts >= mid && (r.avgPower || 0) >= thr && isOffHours(ts + step() / 2)) wh += r.energyWh || 0;
  return wh;
}

// Groupes de la page Domotique et énergie (null : sans regroupement)
export function placeGroups(list) {
  const g = place.group;
  if (g !== 'building' && g !== 'room') return null;
  const m = new Map();
  for (const d of list) {
    const b = bOf(d), r = g === 'room' ? rOf(d) : '', k = JSON.stringify([b, r]);
    if (!m.has(k)) m.set(k, { k, b, r, items: [] });
    m.get(k).items.push(d);
  }
  const cmp = (x, y) => (!x - !y) || x.localeCompare(y, 'fr', { numeric: true }); // lieu sans nom en dernier
  return [...m.values()].sort((a, z) => cmp(a.b, z.b) || cmp(a.r, z.r)).map((x) => ({
    ...x, label: g === 'building' ? x.b || 'Sans bâtiment' : [x.b, x.r || 'Sans pièce'].filter(Boolean).join(' › ')
  }));
}
export function placeSum(list) {
  const on = list.filter((d) => d.online && d.status?.output).length;
  const w = list.reduce((a, d) => a + (d.online ? d.status?.apower || 0 : 0), 0);
  const wh = list.reduce((a, d) => a + (d.todayWh || 0), 0);
  return `${on} en marche sur ${list.length} · ${nf(w, w < 100 ? 1 : 0)} W · ${kwh(wh)} kWh aujourd'hui`;
}
// Filtre d'état de la liste des équipements (Domotique et énergie) ; non gardé sur le poste, pour ne rien cacher au retour
export const filtre = shallowReactive({ etat: '' });
export const ETATS = [['', 'Tous'], ['marche', 'En marche'], ['horaires', 'Hors horaires'], ['ligne', 'Hors ligne']];
export function dansEtat(d, k) {
  if (k === 'marche') return d.online && (d.relay ? Boolean(d.status?.output) : (d.status?.apower || 0) >= (d.onThresholdW ?? 3));
  if (k === 'horaires') return devState(d)[0] === 'warn';
  if (k === 'ligne') return !d.online && !linkWaiting(d);
  return true;
}
export const montre = (d) => matches(d) && dansEtat(d, filtre.etat);
export const aucunIci = () => Boolean((S.devices.length || S.sensors.length) && !S.devices.some(matches) && !S.sensors.some(matches));
export { watts };
