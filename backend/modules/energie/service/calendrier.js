// Calendrier du site : horaires d'ouverture par jour de la semaine, jours fériés, périodes particulières (ramadan, vacances).
// « Hors horaires » (alertes, économies, scénarios, courbes, exports, redémarrage échelonné) suit ce calendrier.
//
// config.calendar = {
//   week: [[], [['08:00', '17:30']], …],   // index = jour (0 dimanche … 6 samedi), 3 plages au plus par jour, fin « 24:00 » permise
//   holidays: [{ date: 'AAAA-MM-JJ', name, estimated }],   // jour férié = journée fermée
//   periods: [{ id, name, from: 'AAAA-MM-JJ', to: 'AAAA-MM-JJ', week, estimated }]   // remplace la semaine du from au to inclus
// }
// Ancienne forme config.occupancy { start, end, days } : convertie au démarrage (migrateOccupancy) et tenue à jour (résumé).

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const DAY_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // lundi d'abord
const MAX_RANGES = 3;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const pad = (n) => String(n).padStart(2, '0');
const hm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
const toHHMM = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayStart = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const keyStart = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const addDays = (ts, n) => { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); };
const validDate = (s) => { if (!DATE.test(s || '')) return false; const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d; };
const fmtDate = (key) => new Date(keyStart(key)).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

// ---------- Plages horaires ----------
// overnight : plage qui passe minuit permise (fin < début : jusqu'au lendemain), pour les plannings d'équipements
function checkRanges(list, { overnight = false, label = '' } = {}) {
  if (!Array.isArray(list)) throw httpError(400, `${label}plages horaires invalides`);
  if (list.length > MAX_RANGES) throw httpError(400, `${label}${MAX_RANGES} plages au plus par jour`);
  const out = list.map((r) => {
    const [s, e] = Array.isArray(r) ? r : [r?.start, r?.end];
    if (!HHMM.test(s || '') || !(HHMM.test(e || '') || e === '24:00')) throw httpError(400, `${label}heures au format HH:MM`);
    if (s === e || (!overnight && hm(e) <= hm(s))) throw httpError(400, `${label}la fin de chaque plage doit suivre son début`);
    return [s, e];
  }).sort((a, b) => hm(a[0]) - hm(b[0]));
  for (let i = 1; i < out.length; i++) {
    const prevEnd = hm(out[i - 1][1]) <= hm(out[i - 1][0]) ? 1440 : hm(out[i - 1][1]);
    if (hm(out[i][0]) < prevEnd) throw httpError(400, `${label}plages qui se chevauchent`);
  }
  const night = out.filter((r) => hm(r[1]) <= hm(r[0]));
  if (night.length > 1 || (night.length && out[out.length - 1] !== night[0])) throw httpError(400, `${label}une seule plage jusqu'au lendemain, la dernière de la journée`);
  return out;
}
function checkWeek(week, opts = {}) {
  if (!Array.isArray(week) || week.length !== 7) throw httpError(400, 'Semaine invalide : 7 jours attendus');
  return week.map((day, i) => checkRanges(day || [], { ...opts, label: `${DAY_NAMES[i][0].toUpperCase()}${DAY_NAMES[i].slice(1)} : ` }));
}
const fromOccupancy = (o = {}) => Array.from({ length: 7 }, (_, d) => ((o.days || [1, 2, 3, 4, 5]).includes(d) ? [[o.start || '07:30', o.end || '18:30']] : []));
// Résumé dans l'ancienne forme (premier jour ouvert le plus courant), pour les anciens clients
function toOccupancy(week) {
  const days = week.map((r, d) => (r.length ? d : null)).filter((d) => d !== null);
  const first = WEEK_ORDER.map((d) => week[d]).find((r) => r.length) || [['07:30', '18:30']];
  return { start: first[0][0], end: first[first.length - 1][1] === '24:00' ? '23:59' : first[first.length - 1][1], days };
}

const rangesText = (r) => (r.length ? r.map(([s, e]) => `${s}–${e}${hm(e) <= hm(s) ? ' (lendemain)' : ''}`).join(', ') : 'fermé');
// « lun.–jeu. 08:00–17:30 · ven. 08:00–13:00, 15:00–17:30 · sam., dim. fermé »
function describeWeek(week) {
  const groups = [];
  for (const d of WEEK_ORDER) {
    const t = rangesText(week[d]);
    const g = groups[groups.length - 1];
    if (g && g.t === t) g.days.push(d); else groups.push({ t, days: [d] });
  }
  return groups.map((g) => {
    const names = g.days.length > 2 ? `${DAY_SHORT[g.days[0]]}–${DAY_SHORT[g.days[g.days.length - 1]]}` : g.days.map((d) => DAY_SHORT[d]).join(', ');
    return `${names} ${g.t}`;
  }).join(' · ');
}

// ---------- Jours fériés du Sénégal (loi n° 74-52 et décrets) ----------
// Fêtes musulmanes : calendrier hégirien arithmétique (islamic-civil d'ICU, fourni avec Node), qui donne les dates observées au
// Sénégal en 2024-2026 à un jour près ; la date dépend de l'observation de la lune : « estimée », à confirmer à l'annonce officielle.
function easter(year) { // algorithme de Meeus/Jones/Butcher (calendrier grégorien)
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day).getTime();
}
let hijriFmt = null;
function hijri(ts) {
  try {
    hijriFmt = hijriFmt || new Intl.DateTimeFormat('en-u-ca-islamic-civil', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
    const d = new Date(ts);
    const p = Object.fromEntries(hijriFmt.formatToParts(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))).map((x) => [x.type, x.value]));
    return { month: Number(p.month), day: Number(p.day) };
  } catch { return null; } // Node sans calendrier hégirien : fêtes musulmanes à saisir à la main
}
function hijriDays(year, month, day) {
  const out = [];
  for (let t = new Date(year, 0, 1).getTime(); new Date(t).getFullYear() === year; t = addDays(t, 1)) {
    const h = hijri(t);
    if (!h) return [];
    if (h.month === month && h.day === day) out.push(dayKey(t));
  }
  return out;
}
const ISLAMIC = [[10, 1, 'Korité'], [12, 10, 'Tabaski'], [1, 10, 'Tamkharit'], [2, 18, 'Grand Magal de Touba'], [3, 12, 'Maouloud']];
// Deux fêtes le même jour (2027 : Tabaski et Lundi de Pentecôte, Maouloud et Assomption) : une seule entrée « A et B »
function mergeSameDay(list) {
  const by = new Map();
  for (const h of list) {
    const g = by.get(h.date);
    if (g) { g.name = `${g.name} et ${h.name}`; g.estimated = g.estimated || h.estimated; } else by.set(h.date, { ...h });
  }
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}
const holidayNames = (name) => String(name).split(' et ');
function senegalHolidays(year, { merge = true } = {}) {
  const e = easter(year);
  const list = [
    [`${year}-01-01`, "Jour de l'an"], [`${year}-04-04`, "Fête de l'Indépendance"], [`${year}-05-01`, 'Fête du Travail'],
    [`${year}-08-15`, 'Assomption'], [`${year}-11-01`, 'Toussaint'], [`${year}-12-25`, 'Noël'],
    [dayKey(addDays(e, 1)), 'Lundi de Pâques'], [dayKey(addDays(e, 39)), 'Ascension'], [dayKey(addDays(e, 50)), 'Lundi de Pentecôte']
  ].map(([date, name]) => ({ date, name, estimated: false }));
  for (const [m, d, name] of ISLAMIC) for (const date of hijriDays(year, m, d)) list.push({ date, name, estimated: true });
  return merge ? mergeSameDay(list) : list.sort((a, b) => a.date.localeCompare(b.date));
}
// Ramadan : du 1er ramadan à la veille de la Korité (estimé)
function ramadan(year) {
  const out = [];
  for (const from of hijriDays(year, 9, 1)) {
    let t = keyStart(from);
    while (hijri(addDays(t, 1))?.month === 9) t = addDays(t, 1);
    out.push({ from, to: dayKey(t) });
  }
  return out;
}

// ---------- Calendrier ----------
class Calendar {
  constructor(config) { this.config = config; this.cache = new Map(); }
  get cal() {
    if (!this.config.calendar) this.config.calendar = { week: fromOccupancy(this.config.occupancy), holidays: [], periods: [] };
    const c = this.config.calendar;
    c.holidays = c.holidays || []; c.periods = c.periods || [];
    return c;
  }
  invalidate() { this.cache.clear(); this.config.occupancy = toOccupancy(this.cal.week); }
  holiday(key) { return this.cal.holidays.find((h) => h.date === key) || null; }
  // période particulière : la plus récemment commencée si plusieurs se chevauchent
  period(key) { return this.cal.periods.filter((p) => p.from <= key && key <= p.to).sort((a, b) => b.from.localeCompare(a.from))[0] || null; }
  // Journée : plages d'ouverture, jour férié, période
  day(ts) {
    const key = typeof ts === 'string' ? ts : dayKey(ts);
    if (this.cache.has(key)) return this.cache.get(key);
    const d = new Date(keyStart(key)).getDay();
    const holiday = this.holiday(key), period = this.period(key);
    const ranges = holiday ? [] : (period ? period.week : this.cal.week)[d] || [];
    const v = { date: key, weekday: d, ranges, holiday: holiday ? { name: holiday.name, estimated: Boolean(holiday.estimated) } : null,
      period: period ? { id: period.id, name: period.name } : null, closed: !ranges.length };
    if (this.cache.size > 800) this.cache.clear();
    this.cache.set(key, v);
    return v;
  }
  isOffHours(ts) {
    const min = new Date(ts).getHours() * 60 + new Date(ts).getMinutes();
    return !this.day(ts).ranges.some(([s, e]) => min >= hm(s) && min < hm(e));
  }
  // Pour la supervision et le bandeau : aujourd'hui
  today(now = Date.now()) {
    const d = this.day(now);
    return { ...d, text: d.holiday ? `Jour férié : ${d.holiday.name}` : d.period ? `${d.period.name} : ${rangesText(d.ranges)}` : null };
  }
  publicView() {
    const c = this.cal;
    return { week: c.week, holidays: c.holidays, periods: c.periods, weekText: describeWeek(c.week) };
  }

  // ---------- Modifications (back-office) ----------
  setWeek(week) { this.cal.week = checkWeek(week); this.invalidate(); }
  addHoliday({ date, name, estimated = false }) {
    if (!validDate(date)) throw httpError(400, 'Date invalide (AAAA-MM-JJ)');
    const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!n) throw httpError(400, 'Nom du jour férié requis');
    const list = this.cal.holidays.filter((h) => h.date !== date);
    list.push({ date, name: n, estimated: Boolean(estimated) });
    this.cal.holidays = list.sort((a, b) => a.date.localeCompare(b.date));
    this.invalidate();
    return { date, name: n };
  }
  removeHoliday(date) {
    const h = this.holiday(date);
    if (!h) throw httpError(404, 'Jour férié inconnu');
    this.cal.holidays = this.cal.holidays.filter((x) => x.date !== date);
    this.invalidate();
    return h;
  }
  // Jours fériés du Sénégal d'une année : ajoute ceux qui manquent (une date déjà saisie n'est jamais remplacée)
  // Jours fériés du Sénégal manquants : une fête déjà saisie (même à une autre date, après l'annonce officielle) ou une date
  // déjà prise ne sont jamais proposées
  missingSenegal(year) {
    const have = new Set(this.cal.holidays.map((h) => h.date));
    const names = new Set(this.cal.holidays.filter((h) => h.date.startsWith(`${year}-`)).flatMap((h) => holidayNames(h.name)));
    return mergeSameDay(senegalHolidays(year, { merge: false }).filter((h) => !have.has(h.date) && !names.has(h.name)));
  }
  addSenegal(year) {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw httpError(400, 'Année invalide');
    const added = this.missingSenegal(year);
    for (const h of added) this.cal.holidays.push(h);
    this.cal.holidays.sort((a, b) => a.date.localeCompare(b.date));
    this.invalidate();
    return added;
  }
  savePeriod(p, id = null) {
    const name = String(p.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) throw httpError(400, 'Nom de la période requis');
    if (!validDate(p.from) || !validDate(p.to)) throw httpError(400, 'Dates de la période invalides (AAAA-MM-JJ)');
    if (p.to < p.from) throw httpError(400, 'La fin de la période doit suivre son début');
    if (keyStart(p.to) - keyStart(p.from) > 366 * 86400000) throw httpError(400, 'Une période dure un an au plus');
    const week = checkWeek(p.week);
    const list = this.cal.periods;
    const v = { id: id || `per-${Date.now().toString(36)}${require('crypto').randomBytes(3).toString('hex')}`, name, from: p.from, to: p.to, week, estimated: Boolean(p.estimated) };
    const i = id ? list.findIndex((x) => x.id === id) : -1;
    if (id && i < 0) throw httpError(404, 'Période inconnue');
    if (i >= 0) list[i] = v; else list.push(v);
    list.sort((a, b) => a.from.localeCompare(b.from));
    this.invalidate();
    return v;
  }
  removePeriod(id) {
    const p = this.cal.periods.find((x) => x.id === id);
    if (!p) throw httpError(404, 'Période inconnue');
    this.cal.periods = this.cal.periods.filter((x) => x.id !== id);
    this.invalidate();
    return p;
  }
  // Propositions pour une année : jours fériés du Sénégal (avec « déjà saisi ») et ramadan
  suggest(year) {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw httpError(400, 'Année invalide');
    const missing = this.missingSenegal(year), miss = new Set(missing.map((h) => h.date));
    return { year, holidays: senegalHolidays(year).map((h) => ({ ...h, present: !miss.has(h.date) })), missing, ramadan: ramadan(year) };
  }
  // Ménage : jours fériés et périodes terminés depuis plus de 400 jours
  prune(now = Date.now()) {
    const min = dayKey(addDays(now, -400));
    const h = this.cal.holidays.length, p = this.cal.periods.length;
    this.cal.holidays = this.cal.holidays.filter((x) => x.date >= min);
    this.cal.periods = this.cal.periods.filter((x) => x.to >= min);
    if (h !== this.cal.holidays.length || p !== this.cal.periods.length) { this.invalidate(); return true; }
    return false;
  }
}

module.exports = { Calendar, checkRanges, checkWeek, fromOccupancy, toOccupancy, describeWeek, rangesText, senegalHolidays, ramadan, easter,
  hm, toHHMM, dayKey, dayStart, keyStart, addDays, validDate, fmtDate, DAY_NAMES, DAY_SHORT, WEEK_ORDER, HHMM, httpError };
