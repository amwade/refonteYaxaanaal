'use strict';
// Rapports programmés : un rapport existant (bilan, compteur général, courant, contrôle d'accès) part seul, chaque semaine ou chaque mois,
// aux destinataires déjà créés dans « Envoi des alertes » (Telegram, e-mail). Une échéance part une seule fois, même en cas d'échec ;
// une échéance manquée de plus de 24 h (passerelle arrêtée) est abandonnée, jamais rattrapée en bloc. Ni nom de personne ni adresse IP.
const crypto = require('crypto');
const path = require('path');
const depot = require('../../../core/repository/stockage');

const HOUR = 3600000, DAY = 86400000, TICK_MS = 60000, CATCH_UP_MS = DAY, MAX = 20;
// Seul le contrôle d'accès sait couvrir 7 jours ; les trois autres rapports sont des rapports de mois
const KINDS = { bilan: { label: 'Bilan et économies', weekly: false, site: true }, compteur: { label: 'Compteur général', weekly: false, meter: true },
  courant: { label: 'Qualité du courant', weekly: false, site: true }, acces: { label: "Journal du contrôle d'accès", weekly: true } };
const DAYS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const int = (v, lo, hi, nom) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw bad(`${nom} : de ${lo} à ${hi}`); return n; };
const pad = (n) => String(n).padStart(2, '0');
const ymOf = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const prevMonth = (ts) => { const d = new Date(ts); return ymOf(new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime()); };

// Dernière échéance ≤ now (ms) d'un programme
function lastSlot(p, now) {
  const d = new Date(now);
  if (p.freq === 'monthly') {
    let s = new Date(d.getFullYear(), d.getMonth(), p.day, p.hour).getTime();
    if (s > now) s = new Date(d.getFullYear(), d.getMonth() - 1, p.day, p.hour).getTime();
    return s;
  }
  const back = (d.getDay() - p.weekday + 7) % 7;
  let s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, p.hour).getTime();
  if (s > now) s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back - 7, p.hour).getTime();
  return s;
}
function nextSlot(p, now) {
  const d = new Date(now);
  if (p.freq === 'monthly') {
    const s = new Date(d.getFullYear(), d.getMonth(), p.day, p.hour).getTime();
    return s > now ? s : new Date(d.getFullYear(), d.getMonth() + 1, p.day, p.hour).getTime();
  }
  const ahead = (p.weekday - d.getDay() + 7) % 7;
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() + ahead, p.hour).getTime();
  return s > now ? s : new Date(d.getFullYear(), d.getMonth(), d.getDate() + ahead + 7, p.hour).getTime();
}
// Période couverte, dite en clair : mois écoulé ou N derniers jours
function periodOf(p, now) { return p.kind === 'acces' ? { days: p.freq === 'weekly' ? 7 : 30 } : { ym: prevMonth(now) }; }

// Validation : `ctx.recipients(id)` dit si un destinataire existe, `ctx.site(id)` lève 400, `ctx.meter(id)` renvoie le compteur ou null
function checkProgram(b, ctx) {
  const kind = KINDS[b.kind];
  if (!kind) throw bad('Rapport inconnu');
  const freq = b.freq;
  if (freq !== 'weekly' && freq !== 'monthly') throw bad('Fréquence : chaque semaine ou chaque mois');
  if (freq === 'weekly' && !kind.weekly) throw bad('Ce rapport est un rapport de mois : choisissez « chaque mois »');
  const p = { kind: b.kind, freq, hour: int(b.hour, 0, 23, 'Heure') };
  if (freq === 'weekly') p.weekday = int(b.weekday, 0, 6, 'Jour de la semaine'); else p.day = int(b.day, 1, 28, 'Jour du mois');
  const formats = [...new Set(Array.isArray(b.formats) ? b.formats : [])].filter((f) => f === 'pdf' || f === 'xlsx');
  if (!formats.length) throw bad('Choisissez PDF, Excel ou les deux');
  p.formats = formats;
  if (kind.meter) {
    const m = ctx.meter(String(b.meterId || ''));
    if (!m) throw bad('Compteur inconnu');
    p.meterId = m.id;
  } else if (kind.site) { p.site = b.site ? String(b.site) : null; if (p.site) ctx.site(p.site); }
  const ids = [...new Set(Array.isArray(b.recipients) ? b.recipients.map(String) : [])];
  if (!ids.length) throw bad('Choisissez au moins un destinataire');
  if (ids.length > 30 || ids.some((i) => !ctx.recipient(i))) throw bad('Destinataire inconnu');
  p.recipients = ids;
  p.enabled = b.enabled !== false;
  return p;
}

class ScheduledReports {
  // build(p, now) → { title, place, files: [{ name, type, buffer }] } ; send(ids, siteId, msg) → { recipients, sent, failed, disabled }
  constructor({ file, build, send, ctx, logEvent, now = Date.now }) {
    Object.assign(this, { file, build, send, ctx, logEvent, now });
    this.programs = []; this.busy = false;
    try { const s = JSON.parse(depot.lire(file, 'utf8')); this.programs = Array.isArray(s.programs) ? s.programs : []; } catch { /* premier démarrage */ }
  }
  persist() { try { depot.ecrire(this.file, JSON.stringify({ programs: this.programs })); } catch { /* disque plein ou lecture seule */ } }
  start() { this.timer = setInterval(() => this.tick().catch(() => {}), TICK_MS); this.timer.unref?.(); }
  find(id) { const p = this.programs.find((x) => x.id === id); if (!p) { const e = new Error('Programme inconnu'); e.status = 404; throw e; } return p; }
  add(body, by = '') {
    if (this.programs.length >= MAX) throw bad(`${MAX} programmes au plus`);
    const now = this.now(), p = { id: crypto.randomBytes(6).toString('hex'), ...checkProgram(body || {}, this.ctx), createdAt: now, last: null };
    p.lastSlot = lastSlot(p, now); // pas de rattrapage d'une échéance passée avant la création
    this.programs.push(p); this.persist();
    this.logEvent('rapports', 'admin', `Rapport programmé ajouté : ${this.label(p)}`, '', by);
    return p;
  }
  update(id, body, by = '') {
    const p = this.find(id);
    if (Object.keys(body || {}).every((k) => k === 'enabled')) p.enabled = body.enabled !== false;
    else { Object.assign(p, checkProgram({ ...p, ...body }, this.ctx)); p.lastSlot = lastSlot(p, this.now()); }
    this.persist();
    this.logEvent('rapports', 'admin', `Rapport programmé modifié : ${this.label(p)}`, p.enabled ? '' : 'suspendu', by);
    return p;
  }
  remove(id, by = '') {
    const p = this.find(id);
    this.programs = this.programs.filter((x) => x !== p); this.persist();
    this.logEvent('rapports', 'admin', `Rapport programmé retiré : ${this.label(p)}`, '', by);
  }
  forgetMeter(meterId) { const n = this.programs.length; this.programs = this.programs.filter((p) => p.meterId !== meterId); if (n !== this.programs.length) this.persist(); }
  forgetRecipient(id) {
    let ch = false;
    for (const p of this.programs) if (p.recipients.includes(id)) { p.recipients = p.recipients.filter((x) => x !== id); ch = true; }
    if (ch) this.persist();
  }
  label(p) { return `${KINDS[p.kind].label}, ${p.freq === 'weekly' ? `chaque ${DAYS_FR[p.weekday]}` : `le ${p.day} de chaque mois`} à ${pad(p.hour)} h`; }
  view(now = this.now()) {
    return this.programs.map((p) => ({ ...p, label: this.label(p), next: p.enabled ? nextSlot(p, now) : null, period: p.kind === 'acces' ? `${periodOf(p, now).days} derniers jours` : 'mois écoulé' }));
  }
  async tick(now = this.now()) {
    if (this.busy) return;
    this.busy = true;
    try { for (const p of [...this.programs]) if (p.enabled) await this.runIfDue(p, now); }
    finally { this.busy = false; }
  }
  async runIfDue(p, now) {
    const slot = lastSlot(p, now);
    if (slot <= (p.lastSlot || 0)) return;
    p.lastSlot = slot; this.persist(); // une seule tentative par échéance
    if (now - slot > CATCH_UP_MS) return;
    await this.run(p, now, true);
  }
  // Envoi (à la demande ou à l'échéance) ; renvoie le résultat gardé dans `last`
  async run(p, now = this.now(), auto = false, by = '') {
    let last;
    try {
      const b = await this.build(p, now);
      if (!b.files.length) throw new Error('Aucun fichier produit');
      const [file, ...extra] = b.files;
      const text = [b.title, b.place, '', `Rapport programmé : ${this.label(p)}.`, 'Le détail est dans le fichier joint.'].join('\n');
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const html = [`<b>${esc(b.title)}</b>`, `<i>${esc(b.place)}</i>`, '', esc(`Rapport programmé : ${this.label(p)}.`), 'Le détail est dans le fichier joint.'].join('\n');
      const r = await this.send(p.recipients, b.siteId ?? null, { subject: `[Yaxaanaal] ${b.title} · ${b.place}`.slice(0, 200), text, html, file, extra });
      last = { at: now, auto, recipients: r.recipients, sent: r.sent, failed: r.failed, ok: !r.disabled && r.recipients > 0 && r.sent > 0, error: r.disabled ? "Envoi des alertes désactivé" : r.recipients === 0 ? 'Aucun destinataire joignable (suspendu ou limité à d\'autres sites)' : r.sent === 0 ? 'Aucun envoi réussi' : '' };
    } catch (e) { last = { at: now, auto, recipients: 0, sent: 0, failed: 0, ok: false, error: String(e.message || e).slice(0, 200) }; }
    p.last = last; this.persist();
    this.logEvent('rapports', 'admin', last.ok ? `Rapport programmé envoyé : ${this.label(p)}` : `Rapport programmé non envoyé : ${this.label(p)}`,
      last.ok ? `${last.sent} destinataire${last.sent > 1 ? 's' : ''}${last.failed ? `, ${last.failed} en échec` : ''}` : last.error, by);
    return last;
  }
  // Un programme dont le dernier envoi a échoué reste dans À traiter jusqu'au prochain envoi réussi
  alerts() {
    return this.programs.filter((p) => p.enabled && p.last && !p.last.ok).map((p) => ({ level: 'warning', deviceId: `rapports:${p.id}`, title: 'Rapport programmé non envoyé',
      text: `${this.label(p)} : ${p.last.error || 'échec'}. Vérifiez les destinataires dans Alertes → Destinataires.`, action: null }));
  }
}

exports.ScheduledReports = ScheduledReports; exports.checkProgram = checkProgram; exports.lastSlot = lastSlot; exports.nextSlot = nextSlot; exports.KINDS = KINDS; exports.prevMonth = prevMonth;

exports.demarrer = (app) => {
  const { monthLabel } = require('../../energie/service/economies');
  const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const siteName = (site) => app.siteIdentity(site || null).name || 'Site principal';
  app.scheduledReports = new ScheduledReports({
    file: path.join(app.DATA_DIR, 'rapports-programmes.json'), logEvent: app.logEvent,
    ctx: { recipient: (id) => app.notifier.cfg.recipients.some((r) => r.id === id), site: (id) => app.localSites.check(id), meter: (id) => app.meters.cfg(id) },
    send: (ids, siteId, msg) => app.notifier.sendScheduled(ids, siteId, msg),
    build: async (p, now) => {
      const files = [], ym = prevMonth(now);
      if (p.kind === 'bilan') {
        const m = app.economies.month(ym, now, p.site || null);
        for (const f of p.formats) files.push(f === 'pdf' ? { name: app.economies.pdfName(ym), type: 'application/pdf', buffer: app.economies.pdf(ym, now, m) }
          : { name: app.economies.fileName(ym), type: xlsx, buffer: app.economies.workbook(ym, now, m) });
        return { title: `Bilan énergie · ${m.label}`, place: app.economies.place(m), siteId: p.site || null, files };
      }
      if (p.kind === 'compteur') {
        const cfg = app.meters.cfg(p.meterId);
        if (!cfg) throw new Error('Compteur retiré');
        for (const f of p.formats) files.push(app.meterReportFile(p.meterId, ym, f, now));
        const site = app.localSites.of(cfg);
        return { title: `Compteur général · ${monthLabel(ym)}`, place: `${cfg.name} · ${siteName(site)}`, siteId: site, files };
      }
      if (p.kind === 'courant') {
        for (const f of p.formats) files.push(app.powerReportFile(ym, p.site || null, f, now));
        return { title: `Qualité du courant · ${monthLabel(ym)}`, place: siteName(p.site), siteId: p.site || null, files };
      }
      const days = periodOf(p, now).days;
      for (const f of p.formats) files.push({ name: `yaxaanaal-acces-${days}j-${new Date(now).toISOString().slice(0, 10)}.${f}`, type: f === 'pdf' ? 'application/pdf' : xlsx, buffer: app.accessReport(days, f, now).buffer });
      return { title: `Contrôle d'accès · ${days} derniers jours`, place: siteName(null), siteId: null, files };
    }
  });
  app.scheduledReports.start();
};
