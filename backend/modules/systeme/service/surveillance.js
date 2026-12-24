'use strict';
// Surveillance de la plateforme : espace disque, base de données, envoi des alertes, certificat HTTPS, vidéo, démarrages.
// Une mesure toutes les 15 s ; une anomalie n'ouvre une alerte qu'après sa durée de tolérance. Les alertes passent par
// `alerts()` (liste À traiter et messages) et ne portent ni adresse, ni nom de destinataire. La passerelle éteinte ne peut pas
// s'alerter elle-même : c'est la console centrale qui signale un site muet.
const fs = require('fs');
const depot = require('../../../core/repository/stockage');

const DAY = 86400000;
const TICK_MS = 15000;
const DB_GRACE_MS = 2 * 60000;      // écritures en attente depuis ce délai
const SEND_GRACE_MS = 10 * 60000;   // envoi des alertes en échec depuis ce délai
const VIDEO_GRACE_MS = 2 * 60000;   // vidéo arrêtée depuis ce délai
const CERT_WARN_DAYS = 14, CERT_CRIT_DAYS = 3;
const STARTS_MAX = 3, STARTS_WINDOW = DAY;
const PLANNED_MS = 5 * 60000;       // un démarrage dans ce délai après une relance demandée n'est pas compté
const DEFAULTS = { diskWarnPct: 15, diskCritPct: 5 };

function settings(cfg) { return { ...DEFAULTS, ...(cfg || {}) }; }
function checkSettings(body) {
  const cur = settings(body.__cur), out = {};
  for (const k of ['diskWarnPct', 'diskCritPct']) {
    if (body[k] === undefined) continue;
    const v = Number(body[k]);
    if (!Number.isFinite(v) || v < 1 || v > 50) { const e = new Error('Le seuil de disque se règle de 1 à 50 %'); e.status = 400; throw e; }
    out[k] = Math.round(v);
  }
  const next = { ...cur, ...out };
  if (next.diskCritPct >= next.diskWarnPct) { const e = new Error("Le seuil critique doit rester sous le seuil d'avertissement"); e.status = 400; throw e; }
  return out;
}

// Règles pures (essayées sans passerelle)
function diskLevel(freePct, s) { return freePct == null ? null : freePct < s.diskCritPct ? 'critical' : freePct < s.diskWarnPct ? 'warning' : null; }
function certLevel(days) { return days == null ? null : days < CERT_CRIT_DAYS ? 'critical' : days < CERT_WARN_DAYS ? 'warning' : null; }
function countStarts(starts, now) { return starts.filter((x) => !x.planned && now - x.ts < STARTS_WINDOW).length; }

class Surveillance {
  constructor({ config, file, dataDir, logEvent, save, probes = {}, now = Date.now }) {
    Object.assign(this, { config, file, dataDir, logEvent, save, probes, now });
    this.startedAt = now();
    this.state = { starts: [], planned: 0 };
    this.since = {};   // anomalie → début observé (mémoire seulement)
    this.opened = {};  // alerte → inscrite au journal
    this.load();
    const planned = this.now() - (this.state.planned || 0) < PLANNED_MS;
    this.state.starts = [...this.state.starts, { ts: this.startedAt, planned }].filter((x) => this.startedAt - x.ts < 30 * DAY).slice(-60);
    this.state.planned = 0;
    this.persist();
  }
  load() {
    try {
      const s = JSON.parse(depot.lire(this.file, 'utf8'));
      this.state = { starts: Array.isArray(s.starts) ? s.starts.filter((x) => Number.isFinite(x?.ts)) : [], planned: Number(s.planned) || 0 };
    } catch { /* premier démarrage */ }
  }
  persist() { try { depot.ecrire(this.file, JSON.stringify(this.state)); } catch { /* disque plein ou lecture seule */ } }
  start() { this.timer = setInterval(() => this.tick(), TICK_MS); this.timer.unref?.(); }
  planRestart() { this.state.planned = this.now(); this.persist(); }
  settings() { return settings(this.config.watch); }
  setSettings(body, by) {
    const clean = checkSettings({ ...(body || {}), __cur: this.config.watch });
    this.config.watch = { ...settings(this.config.watch), ...clean };
    this.save?.();
    this.logEvent('plateforme', 'settings', 'Seuils de surveillance de la plateforme modifiés', Object.entries(clean).map(([k, v]) => `${k} ${v} %`).join(', '), by);
    return this.settings();
  }

  // ---------- mesures ----------
  disk() {
    if (this.probes.disk) return this.probes.disk();
    try {
      const s = fs.statfsSync(this.dataDir);
      if (!s.blocks) return null;
      return { freePct: Math.round((s.bavail / s.blocks) * 1000) / 10, freeGb: Math.round((s.bavail * s.bsize) / 1e8) / 10, totalGb: Math.round((s.blocks * s.bsize) / 1e8) / 10 };
    } catch { return null; } // statfsSync absent (Node < 18.15) ou dossier illisible
  }
  base() { return this.probes.base ? this.probes.base() : depot.etat(); }
  cert() {
    if (this.probes.cert) return this.probes.cert();
    const app = this.probes.app;
    const s = app?.tls?.state;
    if (!s || !app.httpsReady?.()) return null;
    const validTo = Date.parse(s.x.validTo);
    return { mode: s.mode, validTo, days: Math.floor((validTo - this.now()) / DAY) };
  }
  video() { return this.probes.video ? this.probes.video() : null; }
  delivery() { return this.probes.delivery ? this.probes.delivery() : []; }

  // Début d'une anomalie observée (mémoire) : null quand elle a disparu
  track(key, on, now) {
    if (!on) { delete this.since[key]; return null; }
    return (this.since[key] ||= now);
  }
  tick() {
    const now = this.now();
    try { this.measure(now); } catch (e) { console.error(`Surveillance : ${e.message}`); }
  }
  measure(now = this.now()) {
    const b = this.base();
    this.track('base', Boolean(b?.enBase && b.enAttente > 0), now);
    const v = this.video();
    this.track('video', Boolean(v && v.expected && !v.running), now);
    for (const d of this.delivery()) this.track(`send:${d.channel}`, d.failing > 0, now);
    for (const ch of ['telegram', 'email']) if (!this.delivery().some((d) => d.channel === ch)) delete this.since[`send:${ch}`];
    this.journal(this.alerts(now));
  }
  journal(list) {
    const ids = new Set(list.map((a) => a.deviceId));
    for (const a of list) if (!this.opened[a.deviceId]) { this.opened[a.deviceId] = true; this.logEvent('plateforme', 'admin', a.title, a.text); }
    for (const id of Object.keys(this.opened)) if (!ids.has(id)) { delete this.opened[id]; this.logEvent('plateforme', 'admin', 'Surveillance de la plateforme : retour à la normale', id.replace('plateforme:', '')); }
  }

  // ---------- alertes ----------
  alerts(now = this.now()) {
    const out = [], s = this.settings();
    const d = this.disk(), dl = d && diskLevel(d.freePct, s);
    if (dl) out.push({ level: dl, deviceId: 'plateforme:disque', title: 'Espace disque de la passerelle presque plein', text: `${fr(d.freePct)} % libre (${fr(d.freeGb)} Go sur ${fr(d.totalGb)} Go). Sans place, les mesures, le journal et les sauvegardes ne s'écrivent plus.`, action: null });
    const b = this.base(), bs = this.since.base;
    if (b?.enBase && b.enAttente > 0 && bs && now - bs >= DB_GRACE_MS) {
      out.push({ level: 'critical', deviceId: 'plateforme:base', title: 'Base de données injoignable', text: `${b.enAttente} écriture${b.enAttente > 1 ? 's' : ''} en attente depuis ${mins(now - bs)} min. Elles sont perdues si la passerelle s'arrête avant le retour de la base.`, action: null });
    }
    for (const x of this.delivery()) {
      const st = this.since[`send:${x.channel}`];
      if (x.failing > 0 && st && now - st >= SEND_GRACE_MS) {
        out.push({ level: 'warning', deviceId: `plateforme:envoi-${x.channel}`, title: `Envoi des alertes en échec (${x.channel === 'telegram' ? 'Telegram' : 'e-mail'})`, text: `${x.failing} destinataire${x.failing > 1 ? 's' : ''} sans réception depuis ${mins(now - st)} min. Vérifiez le réglage dans Alertes → Destinataires.`, action: null });
      }
    }
    const c = this.cert(), cl = c && certLevel(c.days);
    if (cl) out.push({ level: cl, deviceId: 'plateforme:certificat', title: c.days < 0 ? 'Certificat HTTPS expiré' : 'Certificat HTTPS bientôt expiré', text: `${c.days < 0 ? 'Expiré' : `Expire dans ${c.days} jour${c.days > 1 ? 's' : ''}`}, le ${new Date(c.validTo).toLocaleDateString('fr-FR')}. ${c.mode === 'local' ? "Le renouvellement automatique n'a pas abouti : voir le journal." : 'Remplacez le certificat fourni.'}`, action: null });
    const v = this.video(), vs = this.since.video;
    if (v && v.expected && !v.running && vs && now - vs >= VIDEO_GRACE_MS) {
      out.push({ level: 'warning', deviceId: 'plateforme:video', title: 'Service vidéo arrêté', text: `${v.error || 'Le service vidéo ne répond pas'} (depuis ${mins(now - vs)} min). Les images fixes restent disponibles.`, action: null });
    }
    const n = countStarts(this.state.starts, now);
    if (n > STARTS_MAX) out.push({ level: 'warning', deviceId: 'plateforme:demarrages', title: 'Redémarrages répétés de la passerelle', text: `${n} démarrages en 24 h, hors relances demandées. Consultez le journal de la passerelle.`, action: null });
    return out;
  }

  // ---------- état pour la carte (administrateur) ----------
  view(now = this.now()) {
    const d = this.disk(), b = this.base(), c = this.cert(), v = this.video(), s = this.settings();
    return {
      startedAt: this.startedAt, uptimeMin: Math.floor((now - this.startedAt) / 60000),
      starts: { count24h: countStarts(this.state.starts, now), last: this.state.starts.slice(-5).map((x) => ({ ts: x.ts, planned: Boolean(x.planned) })) },
      disk: d ? { ...d, level: diskLevel(d.freePct, s) } : null,
      base: b?.enBase ? { pending: b.enAttente, level: b.enAttente > 0 && this.since.base && now - this.since.base >= DB_GRACE_MS ? 'critical' : null } : null,
      cert: c ? { ...c, level: certLevel(c.days) } : null,
      video: v?.expected ? { running: Boolean(v.running), error: v.running ? null : v.error || null } : null,
      delivery: this.delivery().map((x) => ({ channel: x.channel, recipients: x.total, failing: x.failing })),
      settings: s, alerts: this.alerts(now).length
    };
  }
}
const fr = (n) => Number(n).toLocaleString('fr-FR');
const mins = (ms) => Math.max(1, Math.round(ms / 60000));

exports.Surveillance = Surveillance;
exports.diskLevel = diskLevel; exports.certLevel = certLevel; exports.countStarts = countStarts; exports.checkSettings = checkSettings;
exports.DEFAULTS = DEFAULTS; exports.STARTS_MAX = STARTS_MAX;

exports.demarrer = (app) => {
  const path = require('path');
  app.surveillance = new Surveillance({
    config: app.config, file: path.join(app.DATA_DIR, 'surveillance.json'), dataDir: app.DATA_DIR, logEvent: app.logEvent, save: app.saveConfig,
    probes: {
      app,
      video: () => { const s = app.video?.status(); return s ? { expected: s.installed !== false && app.cameras.size > 0, running: s.running, error: s.error } : null; },
      delivery: () => {
        const by = {};
        for (const r of app.notifier?.publicView().recipients || []) {
          if (r.enabled === false) continue;
          const x = (by[r.channel] ||= { channel: r.channel, total: 0, failing: 0 });
          x.total += 1;
          if (r.lastError && (!r.lastOk || r.lastErrorAt > r.lastOk)) x.failing += 1;
        }
        return Object.values(by);
      }
    }
  });
  app.surveillance.start();
};
