// Outils communs aux écrans : repris de pages/common.js, sans accès au DOM.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const nf = (n, d = 0) => (n == null || !Number.isFinite(Number(n)) ? '–' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const hhmmss = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const dur = (min) => (min == null ? '–' : min >= 60 ? `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}` : `${Math.round(min)} min`);
export const kwh = (wh) => nf((wh || 0) / 1000, (wh || 0) < 10000 ? 2 : 1);
export const hm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
export const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const plural = (n, s, p = `${s}s`) => (n > 1 ? p : s);
export const cap1 = (t) => { t = String(t ?? ''); return t.charAt(0).toUpperCase() + t.slice(1); };
export const CAL_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
export const CAL_ORDER = [1, 2, 3, 4, 5, 6, 0]; // lundi d'abord
export const calKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const CAL_MEMO = new WeakMap();
export function calDay(ts, cal) {
  if (!cal?.week) return null;
  const key = calKey(ts);
  let memo = CAL_MEMO.get(cal); if (!memo) CAL_MEMO.set(cal, (memo = new Map()));
  if (memo.has(key)) return memo.get(key);
  const holiday = (cal.holidays || []).find((h) => h.date === key) || null;
  const period = (cal.periods || []).filter((p) => p.from <= key && key <= p.to).sort((a, b) => b.from.localeCompare(a.from))[0] || null;
  const v = { key, ranges: holiday ? [] : (period ? period.week : cal.week)[new Date(ts).getDay()] || [], holiday, period };
  memo.set(key, v);
  return v;
}
// Hors horaires d'occupation (null : calendrier inconnu)
export function calOff(ts, cal) {
  const d = calDay(ts, cal); if (!d) return null;
  const m = new Date(ts).getHours() * 60 + new Date(ts).getMinutes();
  return !d.ranges.some(([s, e]) => m >= hm(s) && m < hm(e));
}
export const calRanges = (r) => (r.length ? r.map(([s, e]) => `${s}–${e}${hm(e) <= hm(s) ? ' (lendemain)' : ''}`).join(', ') : 'fermé');
// « lun.–jeu. 08:00–17:30 · ven. 08:00–13:00, 15:00–17:30 · sam., dim. fermé »
export function calDescribe(week) {
  const groups = [];
  for (const d of CAL_ORDER) {
    const t = calRanges(week[d] || []), g = groups[groups.length - 1];
    if (g && g.t === t) g.days.push(d); else groups.push({ t, days: [d] });
  }
  return groups.map((g) => `${g.days.length > 2 ? `${CAL_SHORT[g.days[0]]}–${CAL_SHORT[g.days[g.days.length - 1]]}` : g.days.map((d) => CAL_SHORT[d]).join(', ')} ${g.t}`).join(' · ');
}
// Jour férié ou période particulière aujourd'hui (bandeau), sinon ''
export function calTodayText(cal, ts = Date.now()) {
  const d = calDay(ts, cal); if (!d) return '';
  return d.holiday ? `Jour férié : ${d.holiday.name}` : d.period ? `${d.period.name} : ${calRanges(d.ranges)}` : '';
}
// « aujourd'hui à 17:40 », « demain à 07:45 », « lun. 14 déc. à 07:45 »
export function calWhen(ts) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(ts).setHours(0, 0, 0, 0) - d0.getTime()) / 86400000);
  const day = days === 0 ? "aujourd'hui" : days === 1 ? 'demain' : new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} à ${hhmm(ts)}`;
}
// Date d'un jour « AAAA-MM-JJ » : « jeu. 25 déc. 2026 »
export const calDate = (key, year = true) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) }); };
export function uptime(s) {
  if (s == null) return '–';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}
export function dayLabel(ts) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return ts >= today.getTime() ? hhmm(ts) : ts >= today.getTime() - 86400000 ? 'Hier' : new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}
export const senDeg = (x) => `${nf(x, 1)} °C`;
export const senLim = (x) => `${nf(x, Number.isInteger(x) ? 0 : 1)} °C`; // seuil réglé : « 24 °C », « 28,5 °C »
export const senIcon = (s) => (s.kind === 'motion' ? 'motion' : 'thermo');
// Heure du mouvement : vue par la passerelle (jamais inventée au premier relevé)
export function senMotion(s) {
  if (s.motion == null) return 'Mouvement inconnu';
  if (s.motion) return s.motionAt ? `Mouvement ${senWhen(s.motionAt)}` : 'Mouvement en cours';
  return s.motionAt ? `Dernier mouvement ${senWhen(s.motionAt)}` : 'Aucun mouvement';
}
// Valeurs en une ligne : « 26,2 °C · 37 % » ; « Mouvement il y a 1 min · 96 lx »
export function senValues(s) {
  const v = s.values || {}, out = [];
  if (s.kind === 'motion') out.push(senMotion(s));
  if (v.temperature != null) out.push(senDeg(v.temperature));
  if (v.humidity != null) out.push(`${nf(v.humidity)} %`);
  if (v.illuminance != null) out.push(`${nf(v.illuminance)} lx`);
  return out.join(' · ') || 'Aucune mesure';
}
// Ce qui demande attention, le plus grave d'abord : [classe, texte] ; null si tout va bien
export const SEN_STATE = { removed: ['warn', 'Module relais retiré'], missing: ['warn', 'Plus associé au module'], module: ['bad', 'Module relais injoignable'],
  error: ['bad', 'Lecture impossible'], wait: ['off', 'Première lecture en cours'] };
export function senIssue(s) {
  if (s.state === 'silent') return ['warn', s.heardAt ? `Aucune nouvelle, dernière mesure ${senWhen(s.heardAt)}` : 'Aucune mesure reçue'];
  if (SEN_STATE[s.state]) return SEN_STATE[s.state];
  if (s.tempState === 'high') return ['warn', `Au-dessus de ${senLim(s.tempMax)}`];
  if (s.tempState === 'low') return ['warn', `En dessous de ${senLim(s.tempMin)}`];
  if (s.values?.battery != null && s.values.battery < 20) return ['warn', `Pile faible (${nf(s.values.battery)} %)`];
  return null;
}
// Pastille d'état d'un capteur : ce qui demande attention, sinon le mouvement ou « En ligne »
export const senPill = (s) => senIssue(s) || (s.kind === 'motion' ? [s.motion ? 'on' : 'off', s.motion ? 'Mouvement' : 'Aucun mouvement'] : ['on', 'En ligne']);

export function senWhen(ts, now = Date.now()) {
  const m = Math.floor((now - ts) / 60000), today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (ts >= today.getTime()) return `à ${hhmm(ts)}`;
  if (ts >= today.getTime() - 86400000) return `hier à ${hhmm(ts)}`;
  return `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${hhmm(ts)}`;
}
export const inPart = (z, s) => z.subsystem === s.id || (z.linked || []).includes(s.id);
export function partState(s) {
  if (s.alarm) return ['alarm', 'Alarme en cours'];
  return [{ disarm: 'off', arming: 'pending' }[s.arming] || 'on', cap1(s.label || s.arming)];
}
export function zoneState(z) {
  if (z.alarm) return ['alarm', 'Alarme'];
  if (z.fault) return ['bad', z.fault[0].toUpperCase() + z.fault.slice(1)];
  if (z.tamper) return ['warn', 'Autoprotection'];
  if (z.status === 'trigger' || z.open) return ['act', z.contact ? 'Ouverte' : 'Détection'];
  return ['', z.contact ? 'Fermée' : 'Au repos'];
}

export function accResult(e) {
  if (e.kind === 'door') return e.code === 'button' ? ['m', 'Bouton de sortie'] : ['warn', e.text || 'Alarme de porte'];
  if (e.kind === 'remote') return ['acc', 'Ouverture à distance'];
  if (e.granted) return ['ok', `Autorisé${e.methodLabel ? ` · ${e.methodLabel}` : ''}`];
  return ['no', `Refusé${e.methodLabel ? ` · ${e.methodLabel}` : ''}`];
}
export function accWhen(ts) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return ts >= today.getTime() ? hhmmss(ts) : `${new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${hhmm(ts)}`;
}
export function accTermState(t) {
  if (t.pausedUntil || t.problem) return ['bad', 'Mot de passe refusé'];
  if (t.online === false) return ['bad', 'Hors ligne'];
  if (t.online) return ['ok', 'En ligne'];
  return ['off', t.brand === 'zkteco' ? 'En attente du terminal' : 'Vérification en cours'];
}

export const alarmMatches = (a, z, search) => !search || [a.name, z.name, z.subsystemName, z.detectorLabel].join(' ').toLowerCase().includes(search);
