'use strict';
// Anomalies de consommation : règles chiffrées et expliquées (pas d'IA). Un calcul chaque nuit à 6 h et à la demande,
// à partir des résumés par jour d'Economies (Wh, minutes de marche, nombre de tranches mesurées) et, pour la charge de fond
// et le pic, des tranches de 10 min du compteur général. Une règle ne juge qu'avec 80 % de mesures et assez de jours de
// référence ; sinon elle dit « pas assez de mesures », elle ne devine pas. Une anomalie = règle + cible ; un seul message
// part à son ouverture, jamais de renvoi tant qu'elle reste ouverte.
//
// Règles : puissance (puissance moyenne en marche en hausse), duree (marche plus longue que le même jour de la semaine),
// sansconso (allumé sans consommer), fond (charge de fond de nuit du site en hausse), pic (puissance maximale record, information).

const depot = require('../../../core/repository/stockage');

const DAY_MS = 86400000;
const KEEP_DAYS = 400;
const COVERAGE = 0.8;          // part des tranches mesurées pour qu'un jour compte
const IDLE_MS = 30 * 60000;    // allumé sans consommer depuis cette durée
const TICK_MS = 60000;
const RUN_HOUR = 6;

const DEFAULTS = {
  enabled: true,
  rules: {
    puissance: { on: true, pct: 25, days: 3, refDays: 28, minRef: 7 },
    duree: { on: true, pct: 50, minHours: 2, weeks: 4 },
    sansconso: { on: true, minutes: 30 },
    fond: { on: true, pct: 20, minW: 200, nights: 3, refNights: 14 },
    pic: { on: true }
  }
};
const LABEL = {
  puissance: 'Puissance en hausse', duree: 'Marche plus longue que d\'habitude', sansconso: 'Allumé sans consommer',
  fond: 'Charge de fond en hausse', pic: 'Puissance maximale record'
};

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const round = (v, d = 0) => { const p = 10 ** d; return Math.round(v * p) / p; };
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayStart = (ts) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const addDays = (ts, n) => { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); };
const nf = (v, d = 0) => Number(v).toLocaleString('fr-FR', { maximumFractionDigits: d });
const hm = (min) => `${Math.floor(min / 60)} h ${pad(Math.round(min % 60))}`;

// Réglages complets (valeurs de départ + ce qui est enregistré), bornés
function settings(cfg) {
  const c = cfg || {}, out = { enabled: c.enabled !== false, rules: {} };
  for (const [k, d] of Object.entries(DEFAULTS.rules)) {
    const r = (c.rules && c.rules[k]) || {};
    out.rules[k] = { ...d, ...Object.fromEntries(Object.keys(d).filter((f) => r[f] !== undefined).map((f) => [f, r[f]])) };
    out.rules[k].on = r.on !== false && d.on;
  }
  return out;
}
// Contrôle d'un réglage reçu : renvoie le réglage nettoyé ou lève { status: 400 }
const LIMITS = { pct: [5, 500], minHours: [0.5, 12], minutes: [5, 240], minW: [10, 5000] };
function checkSettings(body) {
  const out = { rules: {} };
  if (body.enabled !== undefined) out.enabled = body.enabled === true;
  for (const [k, r] of Object.entries(body.rules || {})) {
    if (!DEFAULTS.rules[k] || !r || typeof r !== 'object') { const e = new Error('Règle inconnue'); e.status = 400; throw e; }
    const o = {};
    if (r.on !== undefined) o.on = r.on === true;
    for (const f of Object.keys(LIMITS)) {
      if (r[f] === undefined || !(f in DEFAULTS.rules[k])) continue;
      const v = Number(r[f]);
      if (!Number.isFinite(v) || v < LIMITS[f][0] || v > LIMITS[f][1]) { const e = new Error(`Valeur hors limites pour « ${f} » (${LIMITS[f][0]} à ${LIMITS[f][1]})`); e.status = 400; throw e; }
      o[f] = v;
    }
    out.rules[k] = o;
  }
  return out;
}

// Jours fermés exploitables d'un équipement : { key, ts, avgW, onMin, wh } avec 80 % de tranches mesurées
function usable(days, id, bucketMin) {
  const need = (1440 / bucketMin) * COVERAGE, out = [];
  for (const k of Object.keys(days).sort()) {
    const r = days[k] && days[k][id];
    if (!r || r.n < need) continue;
    const [y, m, d] = k.split('-').map(Number);
    out.push({ key: k, ts: new Date(y, m - 1, d).getTime(), onMin: r.onMin, wh: r.wh, avgW: r.onMin >= 30 ? (r.wh * 60) / r.onMin : null });
  }
  return out;
}

// Règle « puissance » : puissance moyenne en marche supérieure de pct % à la médiane des jours de référence, 3 jours de suite
function rulePuissance(list, r, now) {
  const last = list.filter((x) => x.ts < dayStart(now)).slice(-r.days);
  if (last.length < r.days || last.some((x) => x.avgW == null)) return { state: 'ok' };
  if (last[last.length - 1].ts !== addDays(dayStart(now), -1)) return { state: 'ok' };            // les trois derniers jours doivent se suivre jusqu'à hier
  for (let i = 1; i < last.length; i++) if (last[i].ts !== addDays(last[i - 1].ts, 1)) return { state: 'ok' };
  const from = addDays(last[0].ts, -r.refDays);
  const ref = list.filter((x) => x.ts >= from && x.ts < last[0].ts && x.avgW != null).map((x) => x.avgW);
  if (ref.length < r.minRef) return { state: 'wait', text: `Pas assez de mesures : ${ref.length} jour${ref.length > 1 ? 's' : ''} de référence sur ${r.minRef} nécessaires.` };
  const base = median(ref), obs = last.reduce((a, x) => a + x.avgW, 0) / last.length, gap = (obs / base - 1) * 100;
  if (gap < r.pct || last.some((x) => x.avgW < base * (1 + r.pct / 100))) return { state: 'ok', ref: round(base), obs: round(obs) };
  const monthlyKwh = ((obs - base) * (last.reduce((a, x) => a + x.onMin, 0) / last.length / 60) * 30) / 1000;
  return { state: 'open', since: last[0].ts, observed: round(obs), reference: round(base), unit: 'W', gapPct: round(gap), days: last.map((x) => x.key), monthlyKwh,
    text: `Puissance moyenne en marche : ${nf(obs)} W sur les ${r.days} derniers jours, contre ${nf(base)} W habituellement (${nf(gap)} % de plus).` };
}

// Règle « duree » : minutes de marche d'hier supérieures de pct % et de minHours h à la médiane du même jour de la semaine
function ruleDuree(list, r, now) {
  const yesterday = addDays(dayStart(now), -1), y = list.find((x) => x.ts === yesterday);
  if (!y) return { state: 'ok' };
  const same = list.filter((x) => x.ts < yesterday && new Date(x.ts).getDay() === new Date(yesterday).getDay() && x.ts >= addDays(yesterday, -7 * 12)).map((x) => x.onMin);
  if (same.length < r.weeks) return { state: 'wait', text: `Pas assez de mesures : ${same.length} semaine${same.length > 1 ? 's' : ''} comparable${same.length > 1 ? 's' : ''} sur ${r.weeks} nécessaires.` };
  const base = median(same), extra = y.onMin - base;
  if (y.onMin < base * (1 + r.pct / 100) || extra < r.minHours * 60) return { state: 'ok', ref: round(base), obs: y.onMin };
  const avgW = y.avgW ?? 0;
  return { state: 'open', since: y.ts, observed: y.onMin, reference: round(base), unit: 'min', gapPct: base > 0 ? round((y.onMin / base - 1) * 100) : null, days: [y.key],
    monthlyKwh: (extra / 60) * avgW * 4.3 / 1000,
    text: `En marche ${hm(y.onMin)} le ${new Date(y.ts).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}, contre ${hm(base)} habituellement le même jour de la semaine.` };
}

// Plus petite puissance de chaque nuit terminée (hors horaires du site), au moins une heure mesurée : [[début de la nuit, { min, count }]]
function nightMins(windows, isOff, now, minSpan = 5 * 60000) {
  const nights = new Map();
  for (const w of windows) {
    if (w.span < minSpan || !isOff(w.ts + 300000)) continue;
    const t = new Date(w.ts), key = dayStart(t.getHours() >= 12 ? w.ts : addDays(w.ts, -1));
    const n = nights.get(key) || { min: Infinity, count: 0 };
    n.min = Math.min(n.min, w.avgW); n.count++; nights.set(key, n);
  }
  // nuit terminée à 6 h le lendemain
  return [...nights.entries()].filter(([k, n]) => n.count >= 6 && k + 30 * 3600000 <= now).sort((a, b) => a[0] - b[0]);
}

// Règle « fond » : plus petite puissance de nuit du compteur (hors horaires du site) supérieure de pct % et de minW W à la médiane des nuits de référence
function ruleFond(windows, r, now, isOff, minSpan = 5 * 60000) {
  const done = nightMins(windows, isOff, now, minSpan);
  const last = done.slice(-r.nights);
  if (last.length < r.nights) return { state: 'wait', text: `Pas assez de mesures de nuit : ${last.length} nuit${last.length > 1 ? 's' : ''} sur ${r.nights} nécessaires.` };
  const from = last[0][0] - r.refNights * DAY_MS, ref = done.filter(([k]) => k >= from && k < last[0][0]).map(([, n]) => n.min);
  if (ref.length < 5) return { state: 'wait', text: `Pas assez de mesures de nuit pour la référence : ${ref.length} nuit${ref.length > 1 ? 's' : ''} sur 5 nécessaires.` };
  const base = median(ref), obs = Math.min(...last.map(([, n]) => n.min)), gap = base > 0 ? (obs / base - 1) * 100 : null;
  if (obs < base * (1 + r.pct / 100) || obs - base < r.minW) return { state: 'ok', ref: round(base), obs: round(obs) };
  const hours = last.reduce((a, [, n]) => a + n.count, 0) / last.length / 6;
  return { state: 'open', since: last[0][0], observed: round(obs), reference: round(base), unit: 'W', gapPct: gap == null ? null : round(gap), days: last.map(([k]) => dayKey(k)),
    monthlyKwh: ((obs - base) * hours * 30) / 1000,
    text: `Plus petite puissance de nuit : ${nf(obs)} W sur les ${r.nights} dernières nuits, contre ${nf(base)} W habituellement. Un équipement non suivi est peut-être resté allumé.` };
}

// Règle « pic » : puissance maximale d'hier supérieure à tout ce qui a été vu les 30 jours d'avant (information)
function rulePic(windows, now, minSpan = 5 * 60000) {
  const yesterday = addDays(dayStart(now), -1), today = dayStart(now);
  let y = null; const before = [];
  for (const w of windows) {
    if (w.span < minSpan) continue;
    if (w.ts >= yesterday && w.ts < today) { if (!y || w.avgW > y.avgW) y = w; } else if (w.ts >= yesterday - 30 * DAY_MS && w.ts < yesterday) before.push(w.avgW);
  }
  if (!y) return { state: 'ok' };
  if (before.length < 6 * 24 * 7) return { state: 'wait', text: 'Pas assez de mesures : moins de 7 jours de compteur avant hier.' };
  const max = Math.max(...before);
  if (y.avgW <= max) return { state: 'ok' };
  return { state: 'open', since: yesterday, observed: round(y.avgW / 1000, 1), reference: round(max / 1000, 1), unit: 'kW', gapPct: round((y.avgW / max - 1) * 100), days: [dayKey(yesterday)], monthlyKwh: null,
    text: `Puissance maximale de ${nf(y.avgW / 1000, 1)} kW le ${new Date(y.ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${new Date(y.ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}, au-dessus du maximum des 30 jours précédents (${nf(max / 1000, 1)} kW).` };
}

class Anomalies {
  constructor({ config, file, devices, meters, economies, sites, isOffHours, bucketMin = 5, logEvent, notify, currency }) {
    Object.assign(this, { config, file, devices, meters, economies, sites, isOffHours, bucketMin, logEvent, notify });
    this.currency = currency || (() => 'FCFA');
    this.state = { items: [], lastRun: null, waits: {} };
    this.idle = new Map();         // équipement → début « allumé sans consommer » (mémoire seulement)
    this.load();
  }
  load() {
    try {
      const s = JSON.parse(depot.lire(this.file, 'utf8'));
      this.state = { items: Array.isArray(s.items) ? s.items : [], lastRun: s.lastRun || null, waits: s.waits || {} };
    } catch { /* premier démarrage */ }
  }
  persist() { try { depot.ecrire(this.file, JSON.stringify(this.state)); } catch { /* disque plein ou lecture seule */ } }
  start() { this.timer = setInterval(() => this.tick(), TICK_MS); this.timer.unref?.(); }
  settings() { return settings(this.config.anomalies); }
  setSettings(body, by) {
    const clean = checkSettings(body || {}), cur = this.config.anomalies || {};
    const next = { ...cur, ...(clean.enabled !== undefined ? { enabled: clean.enabled } : {}), rules: { ...(cur.rules || {}) } };
    for (const [k, r] of Object.entries(clean.rules)) next.rules[k] = { ...(next.rules[k] || {}), ...r };
    this.config.anomalies = next;
    this.logEvent('anomalies', 'settings', 'Réglages des anomalies de consommation modifiés', null, by);
    return this.settings();
  }
  siteOf(cfg) { return this.sites ? this.sites.of(cfg) : 'principal'; }
  price(site) { return this.sites ? this.sites.tariff(site) : null; }

  tick(now = Date.now()) {
    const s = this.settings();
    if (!s.enabled) return;
    this.watchIdle(now, s);
    const d = new Date(now), slot = `${dayKey(now)}`;
    if (d.getHours() >= RUN_HOUR && this.state.lastRun !== slot) this.run(now);
  }

  // « Allumé sans consommer » : suivi en direct, une anomalie après IDLE minutes
  watchIdle(now, s) {
    const r = s.rules.sansconso;
    for (const dev of this.devices().values()) {
      const id = dev.cfg.id, st = dev.status, thr = dev.cfg.onThresholdW ?? 3;
      const idle = r.on && !dev.cfg.guard /* suivi par sa protection, avec son propre délai */ && dev.online && st && st.relay && st.output === true && (st.apower || 0) < thr;
      if (!idle) {
        this.idle.delete(id);
        const open = this.find(`sansconso:${id}`, 'open');
        if (open && dev.online && st && (!st.output || (st.apower || 0) >= thr)) this.resolve(open, now);
        continue;
      }
      if (!this.idle.has(id)) { this.idle.set(id, now); continue; }
      const since = this.idle.get(id);
      if (now - since >= (r.minutes || 30) * 60000 && !this.find(`sansconso:${id}`, 'open') && !this.isIgnored(`sansconso:${id}`, now)) {
        this.open({ rule: 'sansconso', target: id, kind: 'device', name: dev.cfg.name, site: this.siteOf(dev.cfg), severity: 'warning', since,
          observed: round(st.apower || 0, 1), reference: thr, unit: 'W', gapPct: null, days: [], monthlyKwh: null,
          text: `Le relais est allumé depuis ${new Date(since).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} et la puissance mesurée est de ${nf(st.apower || 0, 1)} W, sous le seuil de marche de ${nf(thr)} W.` }, now);
      }
    }
  }

  // Calcul de la nuit : règles « puissance », « duree », « fond » et « pic »
  run(now = Date.now()) {
    const s = this.settings();
    this.state.waits = {};
    const days = this.economies?.state?.days || {};
    const seen = new Set();
    for (const dev of this.devices().values()) {
      const id = dev.cfg.id, site = this.siteOf(dev.cfg);
      const list = usable(days, id, this.bucketMin);
      for (const rule of ['puissance', 'duree']) {
        const key = `${rule}:${id}`, r = s.rules[rule];
        if (!r.on) continue;
        const res = rule === 'puissance' ? rulePuissance(list, r, now) : ruleDuree(list, r, now);
        this.apply(key, res, { rule, target: id, kind: 'device', name: dev.cfg.name, site, severity: 'warning' }, now, seen);
      }
    }
    for (const m of this.meters?.list() || []) {
      const live = this.meters.get(m.id), site = this.siteOf(m);
      const off = (ts) => this.isOffHours(ts, site);
      const from = now - 45 * DAY_MS;
      const wins = live.windows.filter((w) => w.ts >= from);
      if (s.rules.fond.on) this.apply(`fond:${m.id}`, ruleFond(wins, s.rules.fond, now, off), { rule: 'fond', target: m.id, kind: 'meter', name: m.name, site, severity: 'warning' }, now, seen);
      if (s.rules.pic.on) this.apply(`pic:${m.id}`, rulePic(wins, now), { rule: 'pic', target: m.id, kind: 'meter', name: m.name, site, severity: 'info', quiet: true }, now, seen);
    }
    // Une anomalie ouverte dont la règle ne la voit plus (résolue) ou dont la cible a disparu
    for (const it of this.state.items) {
      if (it.status !== 'open' || it.rule === 'sansconso') continue;
      const gone = it.kind === 'device' ? !this.devices().has(it.target) : !this.meters?.has(it.target);
      if (gone) this.resolve(it, now, 'équipement retiré');
    }
    this.state.lastRun = dayKey(now);
    this.prune(now);
    this.persist();
  }
  apply(key, res, base, now, seen) {
    seen.add(key);
    const open = this.find(key, 'open');
    if (res.state === 'wait') { this.state.waits[key] = { ...base, text: res.text }; return; }
    if (res.state === 'open') {
      if (open) { Object.assign(open, { observed: res.observed, reference: res.reference, gapPct: res.gapPct, days: res.days, monthlyKwh: res.monthlyKwh, text: res.text, updated: now }); return; }
      if (this.isIgnored(key, now)) return;
      this.open({ ...base, since: res.since, observed: res.observed, reference: res.reference, unit: res.unit, gapPct: res.gapPct, days: res.days, monthlyKwh: res.monthlyKwh, text: res.text }, now);
    } else if (open) this.resolve(open, now);
  }

  find(key, status) { return this.state.items.find((x) => x.key === key && (!status || x.status === status)); }
  isIgnored(key, now) { return this.state.items.some((x) => x.key === key && x.status === 'ignored' && (!x.ignoredUntil || x.ignoredUntil > now)); }
  open(a, now) {
    const key = `${a.rule}:${a.target}`;
    const price = this.price(a.site);
    const it = { id: `${key}@${now}`, key, status: 'open', openedAt: now, updated: now, notified: false, label: LABEL[a.rule],
      monthlyCost: a.monthlyKwh != null && price != null ? Math.round(a.monthlyKwh * price) : null, ...a };
    if (it.monthlyKwh != null) it.monthlyKwh = round(it.monthlyKwh, 1);
    this.state.items.push(it);
    this.logEvent(a.kind === 'device' ? a.target : 'anomalies', 'anomaly', `${a.name} : ${LABEL[a.rule].toLowerCase()}`, a.text);
    if (!a.quiet && this.settings().enabled) {
      this.notify({ title: `${LABEL[a.rule]} : ${a.name}`, text: `${a.text} À vérifier sur place. Détail dans l’espace client, Énergie → Anomalies.`, level: 'warning', module: 'energie', siteId: a.site });
      it.notified = true;
    }
    this.persist();
    return it;
  }
  resolve(it, now, why) {
    it.status = 'resolved'; it.resolvedAt = now; it.updated = now;
    this.logEvent(it.kind === 'device' ? it.target : 'anomalies', 'anomaly', `${it.name} : ${it.label.toLowerCase()} terminée`, why || 'les mesures sont revenues à la référence');
    this.persist();
  }
  ignore(id, { days = 30, reason = '' } = {}, by) {
    const it = this.state.items.find((x) => x.id === id);
    if (!it) { const e = new Error('Anomalie inconnue'); e.status = 404; throw e; }
    if (it.status === 'resolved') { const e = new Error('Cette anomalie est déjà terminée'); e.status = 409; throw e; }
    const d = Number(days);
    if (![0, 7, 30, 90].includes(d)) { const e = new Error('Durée non permise (7, 30, 90 jours ou définitif)'); e.status = 400; throw e; }
    it.status = 'ignored'; it.ignoredUntil = d ? Date.now() + d * DAY_MS : null; it.ignoreReason = String(reason || '').trim().slice(0, 200); it.ignoredBy = by || null; it.updated = Date.now();
    this.logEvent(it.kind === 'device' ? it.target : 'anomalies', 'settings', `${it.name} : anomalie ignorée (${d ? `${d} jours` : 'définitivement'})`, it.ignoreReason || null, by);
    this.persist();
    return this.view(it);
  }
  reopen(id, by) {
    const it = this.state.items.find((x) => x.id === id);
    if (!it) { const e = new Error('Anomalie inconnue'); e.status = 404; throw e; }
    if (it.status !== 'ignored') { const e = new Error("Cette anomalie n'est pas ignorée"); e.status = 409; throw e; }
    it.status = 'open'; it.ignoredUntil = null; it.updated = Date.now();
    this.logEvent(it.kind === 'device' ? it.target : 'anomalies', 'settings', `${it.name} : anomalie rouverte`, null, by);
    this.persist();
    return this.view(it);
  }
  prune(now) {
    const oldest = now - KEEP_DAYS * DAY_MS;
    this.state.items = this.state.items.filter((x) => (x.resolvedAt || x.openedAt) >= oldest).slice(-2000);
  }

  view(it) {
    const { key, notified, ignoredBy, ...rest } = it;
    return rest;
  }
  // Liste : ouvertes d'abord (la plus coûteuse en premier), puis ignorées, puis terminées ; filtre par site
  list({ site = null, status = null } = {}) {
    const rank = { open: 0, ignored: 1, resolved: 2 };
    const items = this.state.items.filter((x) => (site == null || x.site === site) && (!status || x.status === status)
      && !(x.status === 'ignored' && x.ignoredUntil && x.ignoredUntil <= Date.now()));
    items.sort((a, b) => rank[a.status] - rank[b.status] || (b.monthlyCost ?? -1) - (a.monthlyCost ?? -1) || b.openedAt - a.openedAt);
    return { items: items.map((x) => this.view(x)), waits: Object.values(this.state.waits).filter((w) => site == null || w.site === site),
      lastRun: this.state.lastRun, settings: this.settings(), currency: this.currency() };
  }
  // Points de la courbe d'une fiche : une valeur par jour (ou par nuit), la référence et les jours concernés par l'anomalie
  series(id, now = Date.now()) {
    const it = this.state.items.find((x) => x.id === id);
    if (!it) { const e = new Error('Anomalie inconnue'); e.status = 404; throw e; }
    const flagged = new Set(it.days || []);
    const out = { rule: it.rule, unit: it.unit || null, reference: it.reference ?? null, points: [] };
    const from = now - 35 * DAY_MS;
    if (it.kind === 'device' && (it.rule === 'puissance' || it.rule === 'duree')) {
      const list = usable(this.economies?.state?.days || {}, it.target, this.bucketMin).filter((x) => x.ts >= from);
      out.unit = it.rule === 'puissance' ? 'W' : 'h';
      out.points = list.map((x) => ({ ts: x.ts, v: it.rule === 'puissance' ? (x.avgW == null ? null : round(x.avgW)) : round(x.onMin / 60, 1), flagged: flagged.has(x.key) }));
      if (it.rule === 'duree' && out.reference != null) out.reference = round(out.reference / 60, 1);
    } else if (it.kind === 'meter' && this.meters?.has(it.target)) {
      const m = this.meters.get(it.target), wins = m.windows.filter((w) => w.ts >= from - DAY_MS);
      if (it.rule === 'fond') {
        const site = this.siteOf(m.cfg || m);
        out.unit = 'W';
        out.points = nightMins(wins, (ts) => this.isOffHours(ts, site), now).map(([k, n]) => ({ ts: k, v: round(n.min), flagged: flagged.has(dayKey(k)) }));
      } else if (it.rule === 'pic') {
        out.unit = 'kW';
        const by = new Map();
        for (const w of wins) { if (w.span < 5 * 60000) continue; const k = dayStart(w.ts); by.set(k, Math.max(by.get(k) || 0, w.avgW)); }
        out.points = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => ({ ts: k, v: round(v / 1000, 1), flagged: flagged.has(dayKey(k)) }));
      }
    }
    return out;
  }
  // Compteur pour la supervision (session) : anomalies ouvertes de niveau avertissement
  count(site = null) { return this.state.items.filter((x) => x.status === 'open' && x.severity === 'warning' && (site == null || x.site === site)).length; }
}

module.exports = { Anomalies, settings, checkSettings, usable, rulePuissance, ruleDuree, ruleFond, rulePic, median, DEFAULTS, LABEL };
