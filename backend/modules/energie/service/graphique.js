'use strict';
// Graphique de consommation d'un site : journée (barres de 2 h), semaine (lundi à dimanche) ou mois (une barre par jour), d'une seule source.
// Le compteur général mesure tout le site : les équipements suivis ne s'y ajoutent jamais. La production solaire est une source à part.
const { WINDOW_MS } = require('./compteurs');
const { dayKey } = require('./economies');

const DAY_MS = 86400000, CACHE_MS = 30000;
const MIN_PREV_KWH = 0.05; // en dessous, un pourcentage ne veut rien dire
const PERIODS = ['day', 'week', 'month'], SOURCES = ['auto', 'meter', 'devices', 'solar'];
const httpError = (status, message) => Object.assign(new Error(message), { status });
const round2 = (x) => Math.round(x * 100) / 100;
const kwh = (wh) => (wh === null ? null : round2(wh / 1000));
const addDays = (ts, n) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); };

// Barres de la période en cours et celles de la période précédente, dans le même ordre (un mois plus court en a moins)
function frame(period, now) {
  const d = new Date(now), today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = (from, n) => Array.from({ length: n }, (_, i) => ({ ts: addDays(from, i), end: addDays(from, i + 1) }));
  if (period === 'day') {
    const slots = (ts) => { const x = new Date(ts), at = (h) => new Date(x.getFullYear(), x.getMonth(), x.getDate(), h).getTime(); return Array.from({ length: 12 }, (_, i) => ({ ts: at(i * 2), end: at(i * 2 + 2) })); };
    return { bars: slots(today), before: slots(addDays(today, -1)) };
  }
  if (period === 'week') {
    const monday = addDays(today, -((d.getDay() + 6) % 7));
    return { bars: days(monday, 7), before: days(addDays(monday, -7), 7) };
  }
  const month = (k) => { const a = new Date(d.getFullYear(), d.getMonth() + k, 1).getTime(), b = new Date(d.getFullYear(), d.getMonth() + k + 1, 0).getDate(); return days(a, b); };
  return { bars: month(0), before: month(-1) };
}

// ---------- Lecture d'une source ----------
// read(a, b) → { <id>: { wh, off, peak, n } } sur [a, b[ (n : tranches mesurées ; off et peak : null si la source ne les donne pas),
// ou null si la source ne garde plus un détail aussi ancien ; first(a, b, ids) → premier instant mesuré de cette barre
function meterSource(meters, id, since, peak) {
  const m = meters.get(id), list = m.windows.filter((w) => w.ts >= since);
  if (m.current) list.push(meters.record(m.current));
  return { slot: WINDOW_MS, first: (a) => list.find((w) => w.ts >= a).ts, read: (a, b) => {
    const w = list.filter((x) => x.ts >= a && x.ts < b), sum = (k) => w.reduce((s, x) => s + x[k], 0);
    return w.length ? { [id]: { wh: sum('wh'), off: null, peak: peak ? sum('peakWh') : null, n: w.length } } : {};
  } };
}
// Équipements du site : journées closes d'après les résumés du bilan (mêmes totaux, même règle « hors horaires »), le reste d'après les mesures
function deviceSource(economies, site, now) {
  const slot = economies.bucketMs, oldest = now - economies.retentionDays * DAY_MS;
  const keep = (id) => !economies.sites || economies.siteOf(id) === site;
  // Journée connue par son seul résumé (mesures détaillées plus gardées) : son début
  const first = (a, b, ids) => (a < oldest ? a : Math.min(...ids.map((id) => economies.store.history(id, a)[0]?.ts ?? a).map((t) => (t < b ? t : a))));
  return { slot, first, read: (a, b) => {
    const day = b === addDays(a, 1) && b <= now ? economies.state.days[dayKey(a)] : null;
    if (!day && a < oldest) return null;
    const rows = day ? Object.entries(day).filter(([id]) => keep(id)) : Object.entries(economies.dayLive(a, b, keep));
    return Object.fromEntries(rows.map(([id, r]) => [id, { wh: r.wh, off: r.offWh, peak: null, n: r.n || 0 }]));
  } };
}

// ---------- Calcul ----------
function build(period, src, now) {
  const { bars, before } = frame(period, now), { read, slot } = src;
  const cur = new Map(), back = new Map(); // id → { wh, n } sur la partie comparée de chaque période
  const add = (map, rows) => { for (const [id, r] of Object.entries(rows)) { const x = map.get(id) || { wh: 0, n: 0 }; x.wh += r.wh; x.n += r.n; map.set(id, x); } };
  let wh = null, peak = null, first = null, n = 0, compared = 0;
  const ids = new Set();
  const out = bars.map(({ ts, end }, i) => {
    if (ts > now) return { ts, end, kwh: null, offKwh: null, peakKwh: null, future: true };
    const rows = read(ts, Math.min(end, now + 1)) || {}, list = Object.values(rows);
    const sum = (k) => (list.length && list[0][k] !== null ? list.reduce((s, r) => s + r[k], 0) : null);
    const bar = { wh: list.length ? sum('wh') : null, off: sum('off'), peak: sum('peak') };
    for (const id of Object.keys(rows)) ids.add(id);
    if (bar.wh !== null) {
      wh = (wh || 0) + bar.wh; n += list.reduce((s, r) => s + r.n, 0);
      first ??= src.first(ts, end, Object.keys(rows));
    }
    if (bar.peak !== null) peak = (peak || 0) + bar.peak;
    // Période précédente sur la même durée : la barre en cours s'arrête à la dernière tranche terminée, des deux côtés
    const p = before[i];
    if (p) {
      const length = end <= now ? null : Math.floor((now - ts) / slot) * slot;
      const old = length === 0 ? null : read(p.ts, length === null ? p.end : p.ts + length);
      if (old) {
        add(back, old);
        add(cur, length === null ? rows : read(ts, ts + length) || {});
        compared += (length === null ? end - ts : length) / slot;
      }
    }
    return { ts, end, kwh: kwh(bar.wh), offKwh: kwh(bar.off), peakKwh: kwh(bar.peak), future: false };
  });
  const total = (map) => (map.size ? [...map.values()].reduce((s, x) => s + x.wh, 0) : null);
  const all = new Set([...cur.keys(), ...back.keys()]);
  // Part mesurée du temps écoulé : moyenne des équipements vus d'un côté ou de l'autre
  const cover = (k, count, slots) => (count && slots > 0 ? Math.min(100, Math.round((k * 100) / (count * slots))) : 0);
  const measured = (map) => [...map.values()].reduce((s, x) => s + x.n, 0);
  const prevWh = total(back), curWh = total(cur);
  // 80 % des tranches des deux côtés, pour chaque équipement : sinon l'écart viendrait des mesures absentes, pas de la consommation
  const ok = all.size > 0 && [...all].every((id) => (cur.get(id)?.n || 0) >= compared * 0.8 && (back.get(id)?.n || 0) >= compared * 0.8);
  const from = bars[0].ts, elapsed = (now - from) / slot;
  for (const id of all) ids.add(id);
  return {
    from, to: bars[bars.length - 1].end, bars: out, wh, peak, kwh: kwh(wh), coverage: cover(n, ids.size, elapsed),
    since: first !== null && first > from + slot ? first : null,
    previous: { kwh: kwh(prevWh), coverage: cover(measured(back), all.size, compared) },
    cmpPct: ok && prevWh / 1000 >= MIN_PREV_KWH ? Math.round(((curWh - prevWh) / prevWh) * 100) : null
  };
}

exports.build = build;
exports.frame = frame;
exports.meterSource = meterSource;
exports.deviceSource = deviceSource;

exports.fonctions = (app) => {
const cache = new Map(); // « site|période|source|compteur » → { at, body }
app.energyChart = function energyChart({ site, period, source }, now = Date.now()) {
  const where = site || 'principal', kind = period || 'day', asked = source || 'auto';
  if (!app.localSites.has(where)) throw httpError(400, 'Site inconnu');
  if (!PERIODS.includes(kind)) throw httpError(400, 'Période inconnue (day, week ou month)');
  if (!SOURCES.includes(asked)) throw httpError(400, 'Source inconnue (auto, meter, devices ou solar)');
  const general = app.meters.list().find((m) => app.localSites.of(m) === where), solar = asked === 'solar' ? app.solarOfSite(where) : null;
  if (asked === 'meter' && !general) throw httpError(404, "Ce site n'a pas de compteur général");
  if (asked === 'solar' && !solar) throw httpError(404, "Ce site n'a pas de production solaire");
  const src = asked === 'solar' ? 'solar' : asked !== 'devices' && general ? 'meter' : 'devices';
  const cfg = src === 'solar' ? solar : src === 'meter' ? general : null;
  const key = [where, kind, src, cfg?.id || ''].join('|'), hit = cache.get(key);
  if (hit && now - hit.at >= 0 && now - hit.at < CACHE_MS) return hit.body;
  const since = frame(kind, now).before[0].ts;
  const r = build(kind, src === 'devices' ? deviceSource(app.economies, where, now) : meterSource(src === 'solar' ? app.solar : app.meters, cfg.id, since, src === 'meter'), now);
  const body = { period: kind, source: src, name: cfg ? cfg.name : 'Équipements suivis', from: r.from, to: r.to, bars: r.bars, kwh: r.kwh, coverage: r.coverage,
    since: r.since, previous: r.previous, cmpPct: r.cmpPct, cost: cost(src, r, where, general), currency: app.config.currency || 'FCFA' };
  cache.set(key, { at: now, body });
  return body;
};
// Montant : prix de pointe et hors pointe de l'abonnement du compteur s'ils existent (sans la prime fixe), sinon prix du kWh du site
function cost(src, r, site, general) {
  if (src === 'solar' || r.wh === null) return null;
  const c = src === 'meter' ? app.meters.contract(app.meters.get(general.id)) : null, price = app.localSites.tariff(site);
  if (c && c.peakPrice != null && c.offPrice != null) return Math.round((r.peak * c.peakPrice + Math.max(0, r.wh - r.peak) * c.offPrice) / 1000);
  return price == null ? null : Math.round((r.wh / 1000) * price);
}
};
