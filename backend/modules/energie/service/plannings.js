// Plannings hebdomadaires des équipements (et arrêt quotidien autoOffAt, conservé comme filet de sécurité).
//
// cfg.planning = { mode: 'site', offAfter, on, onBefore }   suit le calendrier du site (lib/calendrier.js) : arrêt à la fin de
//                                                             chaque plage d'ouverture (+ offAfter min), allumage au début
//                                                             (− onBefore min) si « on » ; rien les jours fermés et fériés
//                + pauses (facultatif) : { pauses: semaine de plages d'arrêt propres à l'équipement, pausesOn } : en plus des horaires
//                du site, arrêt au début de chaque pause (si elle tombe pendant une ouverture), rallumage à sa fin (pausesOn) tant
//                que le site est encore ouvert ; une pause hors ouverture est sans effet
//              | { mode: 'custom', week, on, holidays }     plages propres à l'équipement (une plage peut passer minuit :
//                                                             éclairage extérieur 19:00 → 06:00) ; holidays 'closed' (rien
//                                                             les jours fériés) ou 'normal'
// Chaque action (allumer, éteindre) part une seule fois, à son heure. Passerelle arrêtée ou module injoignable à ce moment :
// rattrapage pendant 10 min pour un allumage, 60 min pour un arrêt (5 min pour l'arrêt quotidien, comme avant). Plusieurs
// actions en retard : seule la dernière compte. Équipement déjà dans l'état voulu : rien n'est envoyé. Échec : journal, pas
// de nouvel essai (jamais de boucle). Une commande à la main entre deux actions est respectée jusqu'à l'action suivante.

const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const { checkWeek, describeWeek, hm, dayStart, addDays, httpError } = require('./calendrier');

const TICK_MS = 30000;
const GRACE = { on: 10 * 60000, off: 60 * 60000, daily: 5 * 60000 };
const KEEP_MS = 3 * 86400000;
const at = (d0, min) => { const d = new Date(d0); d.setHours(0, min, 0, 0); return d.getTime(); };
const int = (v, min, max, msg) => { const n = Number(v ?? 0); if (!Number.isInteger(n) || n < min || n > max) throw httpError(400, msg); return n; };

function checkPlanning(p) {
  if (p === null || p === undefined || p === '') return null;
  if (typeof p !== 'object') throw httpError(400, 'Planning invalide');
  if (p.mode === 'site') {
    const out = { mode: 'site', offAfter: int(p.offAfter, 0, 120, "Délai d'arrêt après la fermeture : 0 à 120 min"), on: Boolean(p.on),
      onBefore: p.on ? int(p.onBefore, 0, 120, "Allumage avant l'ouverture : 0 à 120 min") : 0 };
    if (p.pauses) {
      out.pauses = checkWeek(p.pauses);
      if (!out.pauses.some((d) => d.length)) throw httpError(400, "Plages d'arrêt vides : ajoutez au moins une plage");
      out.pausesOn = Boolean(p.pausesOn);
    }
    return out;
  }
  if (p.mode === 'custom') {
    const week = checkWeek(p.week, { overnight: true });
    if (!week.some((d) => d.length)) throw httpError(400, 'Planning vide : ajoutez au moins une plage');
    return { mode: 'custom', week, on: Boolean(p.on), holidays: p.holidays === 'normal' ? 'normal' : 'closed' };
  }
  throw httpError(400, 'Planning : mode inconnu');
}
function describePlanning(p) {
  if (!p) return '';
  if (p.mode === 'site') {
    return ['Suit les horaires du site', p.pauses ? `arrêts propres : ${describeWeek(p.pauses)}${p.pausesOn ? ' (rallumé à la fin)' : ''}` : null, p.offAfter ? `arrêt ${p.offAfter} min après la fermeture` : 'arrêt à la fermeture',
      p.on ? (p.onBefore ? `allumage ${p.onBefore} min avant l'ouverture` : "allumage à l'ouverture") : null].filter(Boolean).join(' · ');
  }
  return [`Planning propre : ${describeWeek(p.week)}`, p.on ? 'allumage au début de chaque plage' : 'arrêt à la fin de chaque plage',
    p.holidays === 'normal' ? 'jours fériés compris' : 'rien les jours fériés'].join(' · ');
}

class PlanningEngine {
  // command(dev, on, label, origin) : commande du relais par la passerelle (pose pendingBy, relit le module)
  // calendarOf(cfg) : calendrier du site de l'équipement (lib/sites-locaux.js) ; sans lui, calendar pour tous
  constructor({ calendar, calendarOf = null, devices, hasRelay, command, logEvent = () => {}, file }) {
    Object.assign(this, { calendar, calendarOf, devices, hasRelay, command, logEvent, file });
    this.done = new Map(); // clé d'action → heure prévue
    this.busy = new Set();
    try { const s = JSON.parse(depot.lire(file, 'utf8')); for (const [k, v] of Object.entries(s.done || {})) this.done.set(k, v); } catch { /* premier démarrage */ }
  }
  start(delayMs = 15000) {
    // premier passage après les premiers relevés (état des modules connu)
    this.first = setTimeout(() => { this.tick().catch(() => {}); this.timer = setInterval(() => this.tick().catch(() => {}), TICK_MS); this.timer.unref?.(); }, delayMs);
    this.first.unref?.();
  }
  persist() {
    try { depot.ecrire(this.file, JSON.stringify({ done: Object.fromEntries(this.done) })); } catch { /* disque */ }
  }

  cal(cfg) { return this.calendarOf ? this.calendarOf(cfg) : this.calendar; }
  // Actions d'une journée (minuit local d0) pour un équipement
  dayActions(cfg, d0) {
    const out = [], p = cfg.planning;
    if (p?.mode === 'site') {
      const ranges = this.cal(cfg).day(d0).ranges.map(([s, e]) => [hm(s), hm(e)]);
      // plages rapprochées (pause plus courte que les délais) : une seule plage, pas d'arrêt suivi d'un allumage
      const merged = [];
      for (const r of ranges) {
        const last = merged[merged.length - 1];
        if (last && r[0] - last[1] <= p.offAfter + (p.on ? p.onBefore : 0)) last[1] = r[1]; else merged.push([...r]);
      }
      for (const [ps, pe, reprise] of this.pauseSpans(cfg, d0, merged)) {
        out.push({ ts: at(d0, ps), on: false, label: `planning : pause à ${hhmmMin(ps)}` });
        if (p.pausesOn && reprise) out.push({ ts: at(d0, pe), on: true, label: `planning : fin de pause à ${hhmmMin(pe)}` });
      }
      for (const [s, e] of merged) {
        if (p.on) out.push({ ts: at(d0, s - p.onBefore), on: true, label: `planning : ouverture à ${hhmmMin(s)}${p.onBefore ? ` (${p.onBefore} min avant)` : ''}` });
        out.push({ ts: at(d0, e + p.offAfter), on: false, label: `planning : fermeture à ${hhmmMin(e)}${p.offAfter ? ` (+ ${p.offAfter} min)` : ''}` });
      }
    } else if (p?.mode === 'custom') {
      const day = this.cal(cfg).day(d0);
      const ranges = p.holidays !== 'normal' && day.holiday ? [] : p.week[new Date(d0).getDay()] || [];
      for (const [s, e] of ranges) {
        const sm = hm(s), em = hm(e) <= sm ? hm(e) + 1440 : hm(e);
        if (p.on) out.push({ ts: at(d0, sm), on: true, label: `planning : début de plage à ${s}` });
        out.push({ ts: at(d0, em), on: false, label: `planning : fin de plage à ${e === '24:00' ? '00:00' : e}` });
      }
    }
    if (cfg.autoOffAt) out.push({ ts: at(d0, hm(cfg.autoOffAt)), on: false, daily: true, label: `arrêt programmé à ${cfg.autoOffAt}` });
    return out;
  }
  // Pauses propres d'un jour, seulement celles qui commencent pendant une ouverture du site ; la fin est ramenée à la
  // fermeture (le rallumage n'a lieu que si le site est encore ouvert)
  pauseSpans(cfg, d0, merged = null) {
    const p = cfg.planning; if (p?.mode !== 'site' || !p.pauses) return [];
    if (!merged) {
      merged = [];
      for (const [a, b] of this.cal(cfg).day(d0).ranges.map(([x, y]) => [hm(x), hm(y)])) {
        const last = merged[merged.length - 1];
        if (last && a - last[1] <= p.offAfter + (p.on ? p.onBefore : 0)) last[1] = b; else merged.push([a, b]);
      }
    }
    const out = [];
    for (const [a, b] of p.pauses[new Date(d0).getDay()] || []) {
      const s = hm(a), e = hm(b), r = merged.find(([rs, re]) => s > rs && s < re);
      if (r && e > s) out.push([s, Math.min(e, r[1]), e < r[1]]);
    }
    return out;
  }
  // Vrai si ts tombe dans une pause propre de l'équipement (alertes « en marche hors horaires »)
  inPause(cfg, ts) {
    if (cfg.planning?.mode !== 'site' || !cfg.planning.pauses) return false;
    const d0 = dayStart(ts);
    return this.pauseSpans(cfg, d0).some(([s, e]) => ts >= at(d0, s) && ts < at(d0, e));
  }
  actions(cfg, from, to) {
    const out = [];
    for (let d0 = addDays(dayStart(from), -1); d0 <= to; d0 = addDays(d0, 1)) out.push(...this.dayActions(cfg, d0));
    // Équipement protégé : ses allumages restent, aucun arrêt (ni ici, ni copié dans le module)
    return out.filter((a) => a.ts >= from && a.ts <= to && (a.on || !cfg.guard)).sort((a, b) => a.ts - b.ts);
  }
  key(cfg, a) { return `${cfg.id}|${a.ts}|${a.on ? 1 : 0}`; }
  // Équipement à horaires propres (éclairage extérieur 19:00 → 06:00) : vrai si ts tombe dans une de ses plages (plage de nuit
  // de la veille comprise), faux sinon ; null pour un équipement sans horaires propres (il suit le calendrier du site).
  // Sert aux alertes « en marche hors horaires » et aux scénarios : un éclairage de nuit allumé la nuit n'est pas un oubli.
  ownHours(cfg, ts) {
    const p = cfg.planning; if (p?.mode !== 'custom') return null;
    const d0 = dayStart(ts);
    for (const day of [addDays(d0, -1), d0]) {
      const ranges = p.holidays !== 'normal' && this.cal(cfg).day(day).holiday ? [] : p.week[new Date(day).getDay()] || [];
      for (const [s, e] of ranges) {
        const a = at(day, hm(s)), b = at(day, hm(e) <= hm(s) ? hm(e) + 1440 : hm(e));
        if (ts >= a && ts < b) return true;
      }
    }
    return false;
  }
  grace(a) { return a.daily ? GRACE.daily : a.on ? GRACE.on : GRACE.off; }
  // Prochaines actions (fiche de l'équipement, aperçu dans le back-office)
  next(cfg, now = Date.now(), n = 1, days = 8) { return this.actions(cfg, now + 1, addDays(now, days)).slice(0, n); }

  // Planning tout juste enregistré : les actions déjà passées ne sont pas rattrapées (une lampe rallumée à 18:50 ne s'éteint pas
  // parce qu'on vient d'enregistrer « arrêt à 18:30 ») ; l'arrêt quotidien garde sa règle
  skipPast(cfg, now = Date.now()) {
    for (const a of this.actions(cfg, now - GRACE.off, now)) if (!a.daily) this.done.set(this.key(cfg, a), a.ts);
    this.persist();
  }
  async tick(now = Date.now()) {
    let changed = false;
    for (const [k, ts] of this.done) if (now - ts > KEEP_MS) { this.done.delete(k); changed = true; }
    const jobs = [];
    for (const dev of this.devices().values()) {
      const cfg = dev.cfg;
      if (!(cfg.planning || cfg.autoOffAt) || !this.hasRelay(dev) || this.busy.has(cfg.id)) continue;
      const due = this.actions(cfg, now - GRACE.off, now).filter((a) => now - a.ts <= this.grace(a) && !this.done.has(this.key(cfg, a)));
      if (!due.length) continue;
      const last = due[due.length - 1];
      for (const a of due.slice(0, -1)) { this.done.set(this.key(cfg, a), a.ts); changed = true; } // dépassées par la suivante
      if (!dev.online) continue; // nouvel essai au prochain passage, dans le délai de rattrapage
      if ((dev.status?.output === true) === last.on) { this.done.set(this.key(cfg, last), last.ts); changed = true; continue; }
      jobs.push(this.run(dev, last));
    }
    await Promise.all(jobs);
    if (changed || jobs.length) this.persist();
  }
  async run(dev, a) {
    const cfg = dev.cfg;
    this.busy.add(cfg.id);
    this.done.set(this.key(cfg, a), a.ts); // une seule fois, même en cas d'échec
    try {
      await this.command(dev, a.on, a.label, a.on ? 'planning' : 'auto-off');
      this.logEvent(cfg.id, a.on ? 'auto-on' : 'auto-off', `${cfg.name} ${a.on ? 'allumé' : 'éteint'} automatiquement`, a.label);
    } catch (e) {
      this.logEvent(cfg.id, 'error', `${a.on ? 'Allumage' : 'Arrêt'} programmé de ${cfg.name} impossible`, e.message);
    } finally { this.busy.delete(cfg.id); }
  }
}
const hhmmMin = (m) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;

module.exports = { PlanningEngine, checkPlanning, describePlanning, GRACE };
