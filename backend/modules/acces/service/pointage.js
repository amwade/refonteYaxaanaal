// Pointage : arrivée = premier passage autorisé du jour, départ = dernier. Horaires du service de la personne, sinon ceux du
// site ; jours fériés du site. Les premiers et derniers passages sont gardés 400 jours (le journal détaillé, lui, l'est moins).
//
// data/acces/pointage.json = { days: { 'AAAA-MM-JJ': { matricule: { in, out, t } } }, fixes: { 'date|matricule': correction } }
// config.attendance = { tolerance: minutes, services: [{ name, week: 7 listes de plages }] }
'use strict';
const path = require('path');
const depot = require('../../../core/repository/stockage');
const { buildWorkbook } = require('../../../core/xlsx');

const KEEP_DAYS = 400;
const REASONS = { conge: 'Congé', mission: 'Mission', maladie: 'Maladie', permission: 'Permission', oubli: 'Oubli de pointage', autre: 'Autre' };
const STATES = { present: 'Présent', late: 'En retard', absent: 'Absent', excused: 'Absence justifiée', expected: 'Attendu',
  extra: 'Hors jour de travail', rest: 'Repos' };
const httpError = (status, message) => Object.assign(new Error(message), { status });
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const minOf = (ts) => new Date(ts).getHours() * 60 + new Date(ts).getMinutes();
const toMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const toHm = (m) => (m === null ? '' : `${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const same = (a, b) => String(a || '').trim().toLocaleLowerCase('fr') === String(b || '').trim().toLocaleLowerCase('fr');

class Attendance {
  // calendar(siteId) : calendrier du site ; siteOf(terminalId) : site d'un terminal ; users() : fiches de la base
  constructor({ config, save, dataDir, calendar, siteOf, users, checkWeek }) {
    Object.assign(this, { config, save, calendar, siteOf, users, checkWeek });
    this.file = path.join(dataDir, 'acces', 'pointage.json');
    try { this.data = JSON.parse(depot.lire(this.file, 'utf8')); } catch { this.data = {}; }
    this.data.days = this.data.days || {};
    this.data.fixes = this.data.fixes || {};
    this.timer = null;
  }

  settings() {
    const c = this.config.attendance || {};
    return { tolerance: c.tolerance ?? 10, services: c.services || [] };
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    const limit = dayKey(Date.now() - KEEP_DAYS * 86400000);
    for (const d of Object.keys(this.data.days)) if (d < limit) delete this.data.days[d];
    for (const k of Object.keys(this.data.fixes)) if (k.slice(0, 10) < limit) delete this.data.fixes[k];
    try { depot.ecrire(this.file, JSON.stringify(this.data), { mode: 0o600 }); } catch { /* disque plein : réécrit au prochain passage */ }
  }
  later() { if (!this.timer) { this.timer = setTimeout(() => this.flush(), 2000); this.timer.unref?.(); } }

  // Passage d'une personne connue, accepté par le terminal
  record(e) {
    if (e.kind !== 'access' || e.granted !== true || !e.userId) return;
    const day = (this.data.days[dayKey(e.ts)] ||= {});
    const r = day[e.userId];
    if (!r) day[e.userId] = { in: e.ts, out: e.ts, t: e.terminal };
    else if (e.ts < r.in) { r.in = e.ts; r.t = e.terminal; }
    else if (e.ts > r.out) r.out = e.ts;
    else return;
    this.later();
  }
  forget(userId) {
    for (const day of Object.values(this.data.days)) delete day[userId];
    for (const k of Object.keys(this.data.fixes)) if (k.endsWith(`|${userId}`)) delete this.data.fixes[k];
    this.later();
  }

  // Ligne d'une personne pour un jour ; null si elle n'est pas concernée
  line(u, date, now) {
    const rec = this.data.days[date]?.[u.id], fix = this.data.fixes[`${date}|${u.id}`], today = dayKey(now);
    const known = rec || fix;
    if (!known) {
      if (u.status !== 'active' || date < dayKey(u.createdAt || 0)) return null;
      if ((u.validFrom && date < u.validFrom) || (u.validTo && date > u.validTo)) return null;
    }
    const day = this.calendar(rec ? this.siteOf(rec.t) : undefined).day(date);
    const own = this.settings().services.find((s) => same(s.name, u.department));
    const ranges = day.holiday ? [] : own ? own.week[day.weekday] : day.ranges;
    const start = ranges.length ? toMin(ranges[0][0]) : null, end = ranges.length ? toMin(ranges[ranges.length - 1][1]) : null;
    const tol = this.settings().tolerance, past = date < today;
    const arrival = fix?.arrival ? toMin(fix.arrival) : rec ? minOf(rec.in) : null;
    let departure = fix?.departure ? toMin(fix.departure) : rec && rec.out - rec.in >= 60000 ? minOf(rec.out) : null;
    // Tant que la journée n'est pas finie, le dernier passage n'est pas un départ (retour de pause)
    if (!fix?.departure && date === today && (end === null || minOf(now) < end - tol)) departure = null;
    let state, late = 0, early = 0;
    if (arrival === null) {
      if (fix?.reason && fix.reason !== 'oubli') state = 'excused';
      else if (start === null) state = 'rest';
      else if (date > today || (date === today && minOf(now) <= start + tol)) state = 'expected';
      else state = 'absent';
    } else if (start === null) state = 'extra';
    else {
      if (arrival > start + tol) late = arrival - start;
      state = late ? 'late' : 'present';
      if (departure !== null && departure < end - tol) early = end - departure;
    }
    return { id: u.id, name: u.name, department: u.department || '', date, state, stateLabel: STATES[state],
      arrival: toHm(arrival), departure: toHm(departure), minutes: arrival !== null && departure !== null ? Math.max(0, departure - arrival) : 0,
      late, early, missingOut: arrival !== null && departure === null && past && start !== null,
      expected: start === null ? '' : `${ranges[0][0]}–${ranges[ranges.length - 1][1]}`, workDay: start !== null,
      reason: fix?.reason || '', reasonLabel: REASONS[fix?.reason] || '', note: fix?.note || '', corrected: Boolean(fix) };
  }

  day(date, now = Date.now()) {
    if (!DATE.test(date)) throw httpError(400, 'Date invalide');
    const rows = this.users().map((u) => this.line(u, date, now)).filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const count = (f) => rows.filter(f).length;
    return { date, holiday: this.calendar(undefined).day(date).holiday?.name || '', rows,
      totals: { present: count((r) => r.state === 'present' || r.state === 'late' || r.state === 'extra'), late: count((r) => r.late > 0),
        absent: count((r) => r.state === 'absent'), excused: count((r) => r.state === 'excused'), expected: count((r) => r.state === 'expected') } };
  }

  // Chiffres du jour sans aucun nom (supervision sans session) : la même règle que `day()`, sans les lignes
  today(now = Date.now()) {
    const d = this.day(dayKey(now), now);
    return { date: d.date, holiday: d.holiday, totals: d.totals };
  }

  // Mois « AAAA-MM » jusqu'à aujourd'hui : un total par personne et le détail des jours
  month(ym, now = Date.now()) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw httpError(400, 'Mois invalide');
    const [y, m] = ym.split('-').map(Number), today = dayKey(now), dates = [];
    for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) { const k = `${ym}-${pad(d)}`; if (k <= today) dates.push(k); }
    const people = [], detail = [];
    for (const u of this.users()) {
      const lines = dates.map((d) => this.line(u, d, now)).filter(Boolean);
      if (!lines.length) continue;
      const sum = (f) => lines.reduce((n, r) => n + f(r), 0);
      people.push({ id: u.id, name: u.name, department: u.department || '',
        workDays: sum((r) => Number(r.workDay && r.state !== 'expected')), present: sum((r) => Number(r.arrival !== '')),
        absent: sum((r) => Number(r.state === 'absent')), excused: sum((r) => Number(r.state === 'excused')),
        late: sum((r) => Number(r.late > 0)), lateMinutes: sum((r) => r.late), early: sum((r) => Number(r.early > 0)),
        missingOut: sum((r) => Number(r.missingOut)), minutes: sum((r) => r.minutes) });
      detail.push(...lines.filter((r) => r.state !== 'rest' && r.state !== 'expected'));
    }
    people.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    detail.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'fr'));
    return { month: ym, people, detail };
  }

  // Correction : heures oubliées ou absence justifiée ; tout vide = correction retirée
  fix(u, b, by, now = Date.now()) {
    const date = String(b.date || '');
    if (!DATE.test(date) || date > dayKey(now)) throw httpError(400, "Date invalide : aujourd'hui ou un jour passé");
    const arrival = String(b.arrival || ''), departure = String(b.departure || ''), reason = String(b.reason || '');
    for (const t of [arrival, departure]) if (t && !HM.test(t)) throw httpError(400, 'Heure invalide (HH:MM)');
    if (reason && !REASONS[reason]) throw httpError(400, 'Motif inconnu');
    const key = `${date}|${u.id}`;
    if (!arrival && !departure && !reason) delete this.data.fixes[key];
    else {
      if (!reason) throw httpError(400, 'Choisissez un motif');
      const rec = this.data.days[date]?.[u.id];
      const a = arrival ? toMin(arrival) : rec ? minOf(rec.in) : null;
      if (departure && (a === null || toMin(departure) < a)) throw httpError(400, "Le départ doit suivre une heure d'arrivée");
      this.data.fixes[key] = { arrival, departure, reason, note: String(b.note || '').trim().slice(0, 120), by, at: now };
    }
    this.flush();
    return this.line(u, date, now);
  }

  setSettings(b) {
    const cur = this.settings();
    const next = { tolerance: cur.tolerance, services: cur.services };
    if (b.tolerance !== undefined) {
      const t = Number(b.tolerance);
      if (!Number.isInteger(t) || t < 0 || t > 120) throw httpError(400, 'Tolérance : de 0 à 120 minutes');
      next.tolerance = t;
    }
    if (b.service !== undefined) {
      const name = String(b.service).trim().slice(0, 60);
      if (!name) throw httpError(400, 'Service requis');
      next.services = cur.services.filter((s) => !same(s.name, name));
      if (b.week) next.services.push({ name, week: this.checkWeek(b.week) });
      next.services.sort((a, c) => a.name.localeCompare(c.name, 'fr'));
    }
    this.config.attendance = next;
    this.save();
    return this.settings();
  }

  workbook(ym, now = Date.now()) {
    const { people, detail } = this.month(ym, now);
    const label = new Date(`${ym}-01T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    const hours = (m) => Math.round(m / 6) / 10;
    return buildWorkbook([
      { name: 'Récapitulatif', title: 'Yaxaanaal · pointage', subtitle: `${label} · tolérance de retard ${this.settings().tolerance} min`,
        columns: [{ header: 'Matricule', width: 11 }, { header: 'Nom', width: 26 }, { header: 'Service', width: 18 }, { header: 'Jours de travail', type: 'int', width: 15 },
          { header: 'Jours présents', type: 'int', width: 14 }, { header: 'Absences', type: 'int', width: 10 }, { header: 'Justifiées', type: 'int', width: 10 },
          { header: 'Retards', type: 'int', width: 9 }, { header: 'Retard (min)', type: 'int', width: 13 }, { header: 'Départs anticipés', type: 'int', width: 17 },
          { header: 'Départs non pointés', type: 'int', width: 18 }, { header: 'Heures', type: 'n1', width: 9 }],
        rows: people.map((p) => [p.id, p.name, p.department, p.workDays, p.present, p.absent, p.excused, p.late, p.lateMinutes, p.early, p.missingOut, hours(p.minutes)]) },
      { name: 'Détail', columns: [{ header: 'Date', type: 'day', width: 12 }, { header: 'Matricule', width: 11 }, { header: 'Nom', width: 26 }, { header: 'Service', width: 18 },
        { header: 'Horaire prévu', width: 14 }, { header: 'Arrivée', width: 9 }, { header: 'Départ', width: 9 }, { header: 'Heures', type: 'n1', width: 9 },
        { header: 'État', width: 20 }, { header: 'Retard (min)', type: 'int', width: 13 }, { header: 'Motif', width: 18 }, { header: 'Note', width: 30 }],
        rows: detail.map((r) => [new Date(`${r.date}T12:00:00`).getTime(), r.id, r.name, r.department, r.expected, r.arrival, r.departure, hours(r.minutes),
          r.stateLabel, r.late, r.reasonLabel, r.note]) }
    ]);
  }
}

module.exports = { Attendance, REASONS };
