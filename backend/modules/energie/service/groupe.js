'use strict';
// Groupe électrogène : la passerelle lit l'état d'une entrée d'un module (contact de l'inverseur réseau/groupe) et n'envoie
// jamais aucune commande. Marche = entrée dans l'état voulu pendant 10 s de suite ; un module injoignable ne décide jamais
// (état inconnu, rien n'est compté). Journal des marches (400 jours), heures cumulées, rappel d'entretien par heures de marche,
// niveau de carburant ESTIMÉ d'après les heures de marche (jamais une mesure). La coupure du réseau n'est pas mesurée : elle est
// déduite des redémarrages de modules vus par le suivi du courant (`power`), sinon « non déterminée ».
const depot = require('../../../core/repository/stockage');

const HOUR = 3600000, DAY = 86400000;
const TICK_MS = 5000;
const STABLE_MS = 10000;        // l'entrée doit garder son état ce temps avant qu'il compte
const LOST_MS = 10 * 60000;     // état inconnu depuis ce délai : la marche est close à la dernière lecture connue
const FRESH_MS = 60000;         // lecture du module plus ancienne : inconnue
const CUT_WINDOW_MS = 10 * 60000;
const KEEP_RUNS = 500, KEEP_MS = 400 * DAY;
const MAINT_WARN_H = 20;

const DEFAULTS = { enabled: false, deviceId: null, inputId: 0, closedIsRunning: true, siteId: null, offGridMin: 30,
  service: { everyH: null, initialH: 0, doneAtH: 0, doneAt: null },
  fuel: { tankL: null, lph: null, levelL: null, levelAt: null, warnH: null } };

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
function settings(c) {
  return { ...DEFAULTS, ...(c || {}), service: { ...DEFAULTS.service, ...(c?.service || {}) }, fuel: { ...DEFAULTS.fuel, ...(c?.fuel || {}) } };
}
// Réglages reçus (champs à plat) → morceaux à fusionner ; `known(id)` dit si l'équipement existe, `site(id)` valide le site
function checkSettings(b, { known = () => true, site = (x) => x } = {}) {
  const out = { service: {}, fuel: {} };
  if (b.enabled !== undefined) out.enabled = b.enabled === true;
  if (b.deviceId !== undefined) { if (b.deviceId !== null && !known(String(b.deviceId))) throw bad('Équipement inconnu'); out.deviceId = b.deviceId === null ? null : String(b.deviceId); }
  if (b.inputId !== undefined) { const n = Number(b.inputId); if (!Number.isInteger(n) || n < 0 || n > 7) throw bad("Le numéro d'entrée va de 0 à 7"); out.inputId = n; }
  if (b.closedIsRunning !== undefined) out.closedIsRunning = b.closedIsRunning === true;
  if (b.siteId !== undefined) out.siteId = b.siteId ? site(String(b.siteId)) : null;
  if (b.offGridMin !== undefined) { const n = Number(b.offGridMin); if (!Number.isFinite(n) || n < 5 || n > 720) throw bad('Le délai sans coupure du réseau va de 5 à 720 minutes'); out.offGridMin = Math.round(n); }
  const rng = (v, lo, hi, nom) => { const n = num(v); if (n === null) return null; if (!Number.isFinite(n) || n < lo || n > hi) throw bad(`${nom} : de ${lo} à ${hi}`); return Math.round(n * 100) / 100; };
  if (b.everyH !== undefined) out.service.everyH = rng(b.everyH, 10, 5000, "Intervalle d'entretien (heures)");
  if (b.initialH !== undefined) out.service.initialH = rng(b.initialH, 0, 1000000, 'Heures déjà faites') ?? 0;
  if (b.tankL !== undefined) out.fuel.tankL = rng(b.tankL, 1, 100000, 'Capacité du réservoir (litres)');
  if (b.lph !== undefined) out.fuel.lph = rng(b.lph, 0.1, 1000, 'Consommation (litres par heure)');
  if (b.warnH !== undefined) out.fuel.warnH = rng(b.warnH, 0.5, 1000, "Seuil d'alerte (heures de marche)");
  return out;
}

class Generator {
  constructor({ config, file, devices, sites, power, logEvent = () => {}, notify = () => 0, save = () => {}, now = Date.now }) {
    Object.assign(this, { config, file, devices, sites, power, logEvent, notify, save, now });
    this.state = { runs: [], open: null, runMs: 0, lastKnown: null };
    this.cand = null;      // { value, since } : dernière lecture et son début
    this.cur = undefined;  // dernière valeur confirmée (true | false | null)
    this.persistedAt = 0;
    this.load();
  }
  load() {
    try {
      const s = JSON.parse(depot.lire(this.file, 'utf8'));
      this.state = { runs: Array.isArray(s.runs) ? s.runs : [], open: s.open || null, runMs: Number(s.runMs) || 0, lastKnown: s.lastKnown || null };
    } catch { /* premier démarrage */ }
  }
  persist() { try { depot.ecrire(this.file, JSON.stringify(this.state)); this.persistedAt = this.now(); } catch { /* disque plein ou lecture seule */ } }
  start() { this.timer = setInterval(() => this.tick(), TICK_MS); this.timer.unref?.(); }
  settings() { return settings(this.config.generator); }
  siteId() { return this.settings().siteId || this.sites.of(this.devices().get(this.settings().deviceId)?.cfg || {}); }

  setSettings(body, by) {
    const clean = checkSettings(body || {}, { known: (id) => this.devices().has(id), site: (x) => this.sites.check(x) });
    const cur = settings(this.config.generator);
    const next = { ...cur, ...Object.fromEntries(Object.entries(clean).filter(([k]) => k !== 'service' && k !== 'fuel')), service: { ...cur.service, ...clean.service }, fuel: { ...cur.fuel, ...clean.fuel } };
    if (next.fuel.levelL != null && next.fuel.tankL != null && next.fuel.levelL > next.fuel.tankL) throw bad('Le niveau saisi dépasse la capacité du réservoir');
    if (next.enabled && !next.deviceId) throw bad("Choisissez d'abord le module qui reçoit le contact");
    this.config.generator = next;
    this.save();
    this.logEvent('groupe', 'groupe', 'Réglages du groupe électrogène modifiés', null, by);
    return this.settings();
  }
  serviced(by) {
    const now = this.now(), c = this.config.generator = settings(this.config.generator);
    c.service.doneAtH = Math.round(this.totalMs(now) / HOUR * 100) / 100; c.service.doneAt = now;
    this.save();
    this.logEvent('groupe', 'groupe', `Entretien du groupe électrogène noté à ${this.fr(c.service.doneAtH)} h de marche`, null, by);
    return this.view(true, now);
  }
  refill(levelL, by) {
    const c = this.config.generator = settings(this.config.generator), n = Number(levelL);
    if (c.fuel.tankL == null || c.fuel.lph == null) throw bad("Renseignez d'abord la capacité du réservoir et la consommation");
    if (!Number.isFinite(n) || n < 0 || n > c.fuel.tankL) throw bad(`Le niveau va de 0 à ${c.fuel.tankL} litres`);
    c.fuel.levelL = Math.round(n * 10) / 10; c.fuel.levelAt = this.now();
    this.save();
    this.logEvent('groupe', 'groupe', `Niveau de carburant saisi : ${this.fr(c.fuel.levelL)} L`, null, by);
    return this.view(true, this.now());
  }

  // ---------- lecture ----------
  // true = en marche, false = à l'arrêt, null = inconnu (module injoignable, lecture ancienne ou entrée absente)
  reading(now = this.now()) {
    const c = this.settings();
    if (!c.enabled || !c.deviceId) return null;
    const dev = this.devices().get(c.deviceId);
    if (!dev || dev.online === false || !dev.inputs || typeof dev.inputs[c.inputId] !== 'boolean' || !dev.lastSeen || now - dev.lastSeen > FRESH_MS) return null;
    return dev.inputs[c.inputId] === c.closedIsRunning;
  }
  // Une coupure du réseau vue par le suivi du courant autour de la marche : true, false, ou null (suivi absent)
  cutAround(start, end, now = this.now()) {
    const events = this.power()?.state?.events;
    if (!events) return null;
    const site = this.siteId(), to = end ?? now;
    return events.some((e) => (e.kind === 'cut' || e.kind === 'partial') && (e.site || 'principal') === site && (e.end ?? now) >= start - CUT_WINDOW_MS && e.start <= to + CUT_WINDOW_MS);
  }
  tick(now = this.now()) {
    const c = this.settings();
    if (!c.enabled || !c.deviceId) { this.cand = null; this.cur = undefined; return; }
    const r = this.reading(now);
    if (!this.cand || this.cand.value !== r) this.cand = { value: r, since: now };
    if (r !== null) this.state.lastKnown = now;
    const stable = now - this.cand.since >= STABLE_MS;
    if (stable && this.cand.value !== this.cur) this.confirm(this.cand.value, this.cand.since, now);
    const o = this.state.open;
    if (o && this.cur === null && this.cand.value === null && now - this.cand.since >= LOST_MS) this.close(Math.max(o.start, this.state.lastKnown || o.start), now, true);
    if (now - this.persistedAt > 30000) this.persist();
  }
  confirm(value, since, now) {
    const was = this.cur;
    this.cur = value;
    const o = this.state.open;
    if (value === true && !o) {
      this.state.open = { start: since };
      this.logEvent('groupe', 'groupe', 'Groupe électrogène en marche', `depuis ${this.hm(since)}`);
      this.notify({ title: 'Groupe électrogène en marche', text: `Démarré à ${this.hm(since)}.`, level: 'warning', module: 'energie', siteId: this.siteId() });
      this.persist();
    } else if (value === false && o) this.close(since, now, false);
    else if (value === false && was === undefined) this.persist();
  }
  close(end, now, lost) {
    const o = this.state.open;
    if (!o) return;
    const dur = Math.max(0, end - o.start), cut = this.cutAround(o.start, end, now);
    this.state.runs.push({ start: o.start, end, cut, ...(lost ? { lost: true } : {}) });
    this.state.runMs += dur;
    this.state.open = null;
    this.state.runs = this.state.runs.filter((x) => end - x.end < KEEP_MS).slice(-KEEP_RUNS);
    const txt = `${this.hm(o.start)} → ${this.hm(end)}, ${this.mn(dur)}${cut === true ? ', coupure du réseau détectée' : cut === false ? ', aucune coupure du réseau détectée' : ''}${lost ? ' (fin estimée : module injoignable)' : ''}`;
    this.logEvent('groupe', 'groupe', 'Groupe électrogène arrêté', txt);
    if (!lost) this.notify({ title: 'Groupe électrogène arrêté', text: `Marche de ${this.mn(dur)} (${this.hm(o.start)} à ${this.hm(end)}).`, level: 'info', module: 'energie', siteId: this.siteId() });
    this.persist();
  }

  // ---------- calculs ----------
  totalMs(now = this.now()) { return this.settings().service.initialH * HOUR + this.state.runMs + (this.state.open ? now - this.state.open.start : 0); }
  runMsSince(from, now = this.now()) {
    let t = 0;
    for (const r of this.state.runs) t += Math.max(0, Math.min(r.end, now) - Math.max(r.start, from));
    if (this.state.open) t += Math.max(0, now - Math.max(this.state.open.start, from));
    return t;
  }
  monthMs(now = this.now()) { const d = new Date(now); return this.runMsSince(new Date(d.getFullYear(), d.getMonth(), 1).getTime(), now); }
  fuelEstimate(now = this.now()) {
    const f = this.settings().fuel;
    if (f.tankL == null || f.lph == null || f.levelL == null || !f.levelAt) return null;
    const usedL = f.lph * this.runMsSince(f.levelAt, now) / HOUR, left = Math.max(0, f.levelL - usedL);
    return { leftL: Math.round(left * 10) / 10, leftH: Math.round(left / f.lph * 10) / 10, usedL: Math.round(usedL * 10) / 10, levelL: f.levelL, levelAt: f.levelAt, tankL: f.tankL, lph: f.lph, warnH: f.warnH };
  }
  maintenance(now = this.now()) {
    const s = this.settings().service;
    if (s.everyH == null) return null;
    const totalH = this.totalMs(now) / HOUR, sinceH = totalH - s.doneAtH, remaining = Math.round((s.everyH - sinceH) * 10) / 10;
    return { everyH: s.everyH, doneAtH: s.doneAtH, doneAt: s.doneAt, remainingH: remaining };
  }

  // ---------- alertes (À traiter et messages) ----------
  alerts(now = this.now()) {
    const c = this.settings(), out = [], site = this.siteId(), pre = (t) => (this.sites.multi ? `${this.sites.name(site)} · ${t}` : t);
    if (!c.enabled || !c.deviceId) return out;
    const push = (a) => out.push({ ...a, title: pre(a.title), siteId: site, action: null });
    const o = this.state.open;
    if (o && now - o.start >= c.offGridMin * 60000 && this.cutAround(o.start, null, now) === false) {
      push({ level: 'warning', deviceId: 'groupe:essai', title: 'Groupe électrogène en marche sans coupure du réseau', text: `En marche depuis ${this.mn(now - o.start)} (${this.hm(o.start)}) et aucune coupure du réseau détectée. Essai ou oubli d'arrêt ? La détection se fonde sur le redémarrage des modules.` });
    }
    const m = this.maintenance(now);
    if (m && m.remainingH <= MAINT_WARN_H) {
      push({ level: 'warning', deviceId: 'groupe:entretien', title: m.remainingH <= 0 ? 'Entretien du groupe électrogène à faire' : 'Entretien du groupe électrogène bientôt dû', text: m.remainingH <= 0 ? `Intervalle de ${this.fr(m.everyH)} h dépassé de ${this.fr(-m.remainingH)} h de marche.` : `Il reste ${this.fr(m.remainingH)} h de marche avant l'entretien (intervalle de ${this.fr(m.everyH)} h).` });
    }
    const f = this.fuelEstimate(now);
    if (f && f.warnH != null && f.leftH < f.warnH) {
      push({ level: f.leftL <= 0 ? 'critical' : 'warning', deviceId: 'groupe:carburant', title: 'Carburant du groupe électrogène bas (estimation)', text: `Environ ${this.fr(f.leftL)} L restants, soit ${this.fr(f.leftH)} h de marche. Estimation d'après les heures de marche depuis le dernier niveau saisi, pas une mesure.` });
    }
    return out;
  }

  // ---------- vues ----------
  // Vue réduite (supervision, sans session) : état seulement. Vue complète : réglages, heures, entretien, carburant, marches.
  view(full, now = this.now()) {
    const c = this.settings(), o = this.state.open;
    const state = !c.enabled || !c.deviceId ? 'off' : this.cur === undefined ? 'unknown' : this.cur === null ? 'unknown' : this.cur ? 'run' : 'stop';
    const base = { configured: Boolean(c.enabled && c.deviceId), state, since: state === 'run' && o ? o.start : null };
    if (!full) return base;
    const dev = this.devices().get(c.deviceId);
    return { ...base, settings: { enabled: c.enabled, deviceId: c.deviceId, deviceName: dev?.cfg.name || null, inputId: c.inputId, closedIsRunning: c.closedIsRunning, siteId: this.siteId(), offGridMin: c.offGridMin,
      everyH: c.service.everyH, initialH: c.service.initialH, tankL: c.fuel.tankL, lph: c.fuel.lph, warnH: c.fuel.warnH },
      hours: { month: Math.round(this.monthMs(now) / HOUR * 10) / 10, total: Math.round(this.totalMs(now) / HOUR * 10) / 10 },
      maintenance: this.maintenance(now), fuel: this.fuelEstimate(now),
      runs: [...(o ? [{ start: o.start, end: null, cut: this.cutAround(o.start, null, now), open: true }] : []), ...[...this.state.runs].reverse().slice(0, 30)] };
  }
  hm(ts) { return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  fr(n) { return Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 1 }); }
  mn(ms) { const m = Math.max(1, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; }
}

exports.Generator = Generator; exports.checkSettings = checkSettings; exports.settings = settings; exports.DEFAULTS = DEFAULTS;
