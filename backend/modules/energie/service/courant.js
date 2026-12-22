// Coupures de courant (délestages), sous- et surtensions, et redémarrage échelonné des climatiseurs au retour du courant.
//
// Coupure : un module privé de courant redémarre, et son compteur « uptime » repart de zéro. Heure de démarrage = relevé −
// uptime ; si elle est postérieure au dernier relevé d'avant, le module a été privé de courant (ou redémarré). Les modules
// redémarrés à moins de 3 min d'intervalle forment un même événement :
//   - tous ceux qui marchaient juste avant → coupure de courant ;
//   - plusieurs, mais pas tous → coupure partielle (une phase, un disjoncteur) ;
//   - un seul sur plusieurs → module redémarré.
// Début = dernier relevé avant la coupure (à un intervalle de relevé près) ; fin = démarrage du premier module revenu.
// Si la passerelle était arrêtée elle aussi, le début est inconnu et la durée est « au plus ».
// Tous les modules injoignables en même temps : coupure de courant ou panne du Wi-Fi ; on le sait à leur retour (uptime).
// Tension : 3 relevés de suite sous le seuil bas (ou au-dessus du seuil haut) ouvrent un épisode, 3 relevés revenus à la
// normale (3 V de marge) le ferment.
// Redémarrage échelonné : un équipement réglé pour (cfg.restartAfterCut) reste éteint au retour du courant (initial_state
// « off » dans le module) ; la passerelle rallume ceux qui marchaient avant la coupure, l'un après l'autre (3 min après le
// retour du courant, puis toutes les 30 s), pendant les horaires d'occupation seulement.
// Plusieurs sites sur la passerelle (lib/sites-locaux.js) : coupures, « tous injoignables » et tension se jugent site par site
// (une coupure à la maison n'est pas une coupure partielle de l'établissement) ; chaque événement porte son site.

const depot = require('../../../core/repository/stockage');
const fs = require('fs');

const DEFAULTS = { lowV: 207, highV: 253, restartDelaySec: 180, restartStepSec: 30 };
const GROUP_MS = 3 * 60000;      // démarrages de modules regroupés en un même événement
const QUIET_MS = 60000;          // attente sans nouveau démarrage avant de conclure
const ALIVE_MS = 24 * 3600000;   // module « en service » : vu dans les dernières 24 h
const NOTIFY_MIN_MS = 2 * 60000; // coupure ou panne du réseau signalée par message à partir de 2 min
const KEEP_DAYS = 400;
const N = 3, HYST = 3, TICK_MS = 5000;

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayTime = (ts, ref = Date.now()) => (new Date(ts).toDateString() === new Date(ref).toDateString() ? hhmm(ts)
  : `${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${hhmm(ts)}`);
const dur = (ms) => {
  const m = Math.round(ms / 60000);
  if (ms < 60000) return "moins d'une minute";
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`;
};
const nfv = (v) => Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 0 });
const KIND_LABEL = { cut: 'Coupure de courant', partial: 'Coupure partielle', reboot: 'Module redémarré', network: 'Panne du réseau',
  low: 'Sous-tension', high: 'Surtension' };
const RESULT_LABEL = { ok: 'rallumé', 'off-hours': 'laissé éteint (hors horaires)', 'already-on': 'déjà rallumé', offline: 'injoignable',
  error: 'échec', removed: 'retiré', planned: 'prévu', stale: 'laissé éteint (courant revenu un autre jour)' };
const httpError = (status, message) => Object.assign(new Error(message), { status });
const MAIN = 'principal';

// Cause probable quand tous les modules d'un site sont injoignables
const keyOf = (cfg) => (cfg.via ? `${cfg.via}|${cfg.host}` : cfg.host);
const darkWhy = (internet) => (internet ? "coupure de courant ou d'Internet sur le site" : 'coupure de courant ou panne du Wi-Fi');

class PowerMonitor {
  // devices() : Map de la passerelle ; isOffHours(ts, site) ; sites : LocalSites (facultatif) ; switchDevice(dev, on, label, origin) ;
  // notify({ title, text, level, module })
  constructor({ config, file, devices, hasRelay, isOffHours, sites = null, switchDevice, logEvent = () => {}, notify = () => 0, now = Date.now() }) {
    Object.assign(this, { config, file, devices, hasRelay, isOffHours, sites, switchDevice, logEvent, notify });
    this.state = { devices: {}, events: [], heartbeat: null };
    this.load();
    this.startedAt = now;
    this.prevHeartbeat = this.state.heartbeat;
    // Épisodes de tension restés ouverts à l'arrêt de la passerelle : fermés à son dernier signe de vie
    for (const e of this.state.events) if (e.open) { e.open = false; e.end = Math.max(e.start, this.prevHeartbeat || e.start); e.endKnown = false; }
    this.pending = []; this.lastPendingAt = 0;
    this.queue = []; this.lastDue = 0;
    this.volt = new Map();          // id → état de la tension du module
    this.openVolts = new Map();     // site → { low, high } : épisodes de tension en cours
    this.dark = new Map();          // site → { since, ids } : tous les modules du site injoignables
    this.darkEnded = new Map();     // site → fin d'un épisode « tous injoignables », jugé 2 min plus tard
    this.savedAt = 0;
  }
  limits() { return { ...DEFAULTS, ...(this.config.power || {}) }; }

  load() {
    try {
      const s = JSON.parse(depot.lire(this.file, 'utf8'));
      this.state = { devices: s.devices || {}, events: Array.isArray(s.events) ? s.events : [], heartbeat: s.heartbeat || null };
    } catch { /* premier démarrage */ }
  }
  persist(now = Date.now()) {
    this.savedAt = now;
    try {
      depot.ecrire(this.file, JSON.stringify(this.state));
    } catch { /* disque plein ou lecture seule */ }
  }
  start() {
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref?.();
  }
  name(id) { return this.devices().get(id)?.cfg.name || this.state.devices[id]?.name || id; }
  // Site d'un équipement (gardé dans l'état pour un équipement retiré) ; titre précédé du nom du site s'il y en a plusieurs
  siteOf(id) { return this.sites ? this.sites.of(this.devices().get(id)?.cfg || this.state.devices[id]) : MAIN; }
  siteIds() { return this.sites ? this.sites.list().map((x) => x.id) : [MAIN]; }
  siteName(site) { return this.sites ? this.sites.name(site) : ''; }
  tag(site, title) { return this.sites?.multi ? `${this.siteName(site)} · ${title}` : title; }
  ov(site) { let o = this.openVolts.get(site); if (!o) { o = { low: null, high: null }; this.openVolts.set(site, o); } return o; }
  of(e) { return e.site || MAIN; }
  // Module physique d'un équipement (un module à deux relais = deux équipements, une seule adresse)
  host(id) { const cfg = this.devices().get(id)?.cfg; return cfg ? keyOf(cfg) : this.state.devices[id]?.host || id; }

  // ---------- Relevés des modules ----------
  onSample(dev, s) {
    const id = dev.cfg.id;
    const st = this.state.devices[id] || (this.state.devices[id] = {});
    const bootAt = Number.isFinite(s.uptime) ? Math.round(s.ts - s.uptime * 1000) : null;
    if (bootAt && st.lastSeen && bootAt > st.lastSeen - 5000 && (!st.bootAt || bootAt > st.bootAt + 30000)) {
      this.pending.push({ deviceId: id, site: this.siteOf(id), lastSeen: st.lastSeen, bootAt, wasOn: st.wasOn === true, onNow: s.output === true });
      this.lastPendingAt = s.ts;
    }
    if (bootAt) st.bootAt = bootAt;
    st.lastSeen = s.ts;
    st.name = dev.cfg.name; st.host = keyOf(dev.cfg);
    if (dev.cfg.site) st.site = dev.cfg.site; else delete st.site;
    if (s.relay) st.wasOn = s.output === true;
    this.voltage(dev, s);
  }

  // ---------- Tension ----------
  voltage(dev, s) {
    const v = s.voltage;
    if (!Number.isFinite(v) || v < 50) return; // pas de mesure, ou relevé pris pendant la coupure
    const lim = this.limits(), id = dev.cfg.id;
    let vs = this.volt.get(id);
    if (!vs) { vs = { v, at: s.ts, freq: s.freq, low: null, high: null, n: { low: 0, high: 0 }, ok: { low: 0, high: 0 }, first: {}, okFirst: {} }; this.volt.set(id, vs); }
    vs.v = v; vs.at = s.ts; vs.freq = s.freq;
    for (const kind of ['low', 'high']) {
      const out = kind === 'low' ? v < lim.lowV : v > lim.highV;
      const back = kind === 'low' ? v >= lim.lowV + HYST : v <= lim.highV - HYST;
      if (!vs[kind]) {
        if (!out) { vs.n[kind] = 0; continue; }
        if (!vs.n[kind]) vs.first[kind] = s.ts;
        vs.n[kind] += 1;
        if (vs.n[kind] >= N) { vs[kind] = { since: vs.first[kind] }; this.openVoltage(kind, id, vs.first[kind], v); }
        continue;
      }
      this.extendVoltage(kind, v, this.siteOf(id));
      if (!back) { vs.ok[kind] = 0; continue; }
      if (!vs.ok[kind]) vs.okFirst[kind] = s.ts;
      vs.ok[kind] += 1;
      if (vs.ok[kind] >= N) this.endVoltage(kind, id, vs.okFirst[kind]);
    }
  }
  openVoltage(kind, id, since, v) {
    const site = this.siteOf(id), o = this.ov(site);
    let e = o[kind];
    if (!e) {
      e = { id: `${kind}-${since.toString(36)}${site === MAIN ? '' : `-${site}`}`, kind, site, start: since, end: null, open: true, devices: [], active: [],
        limit: kind === 'low' ? this.limits().lowV : this.limits().highV };
      if (kind === 'low') e.minV = v; else e.maxV = v;
      o[kind] = e;
      this.state.events.push(e);
    }
    if (!e.devices.includes(id)) e.devices.push(id);
    if (!e.active.includes(id)) e.active.push(id);
    this.extendVoltage(kind, v, site);
    this.persist();
  }
  extendVoltage(kind, v, site) {
    const e = this.ov(site)[kind]; if (!e) return;
    if (kind === 'low') e.minV = Math.min(e.minV ?? v, v); else e.maxV = Math.max(e.maxV ?? v, v);
  }
  endVoltage(kind, id, at) {
    const vs = this.volt.get(id);
    if (vs) { vs[kind] = null; vs.n[kind] = 0; vs.ok[kind] = 0; }
    // épisode du site où le module est compté (il a pu changer de site depuis)
    const [site, o] = [...this.openVolts].find(([, x]) => x[kind]?.active.includes(id)) || [];
    const e = o?.[kind]; if (!e) return;
    e.active = e.active.filter((x) => x !== id);
    e.end = Math.max(e.end || 0, at);
    if (e.active.length) return;
    e.open = false; delete e.active;
    o[kind] = null;
    const ext = kind === 'low' ? `${nfv(e.minV)} V au plus bas` : `${nfv(e.maxV)} V au plus haut`;
    this.logEvent('courant', 'power', this.tag(site, `${KIND_LABEL[kind]} : ${ext}`),
      `${hhmm(e.start)} → ${hhmm(e.end)} (${dur(e.end - e.start)}) · seuil ${nfv(e.limit)} V · ${e.devices.map((x) => this.name(x)).join(', ')}`);
    this.persist();
  }

  // ---------- Toutes les 5 s ----------
  tick(now = Date.now()) {
    this.state.heartbeat = now;
    // un module en sous-tension qui ne répond plus (coupure, module retiré) : épisode fermé à son dernier relevé
    for (const [id, vs] of this.volt) {
      const dev = this.devices().get(id);
      if (dev && dev.online !== false && now - vs.at < 120000) continue;
      for (const kind of ['low', 'high']) if (vs[kind]) this.endVoltage(kind, id, vs.at);
      if (!dev) this.volt.delete(id);
    }
    this.trackDark(now);
    if (this.pending.length && now - this.lastPendingAt >= QUIET_MS) this.group(now);
    this.closeNetwork(now);
    this.runQueue(now);
    if (now - (this.prunedAt || 0) > 3600000) { this.prunedAt = now; this.prune(now); }
    if (now - this.savedAt >= 30000) this.persist(now);
  }

  // Modules en service (vus dans les dernières 24 h) d'un site tous injoignables : coupure de courant ou panne du Wi-Fi
  trackDark(now) {
    const bySite = new Map();
    for (const d of this.devices().values()) {
      const st = this.state.devices[d.cfg.id];
      if (!st?.lastSeen || now - st.lastSeen >= ALIVE_MS) continue;
      const site = this.siteOf(d.cfg.id);
      if (!bySite.has(site)) bySite.set(site, []);
      bySite.get(site).push(d);
    }
    for (const site of new Set([...bySite.keys(), ...this.dark.keys()])) {
      const recent = bySite.get(site) || [];
      const allOff = new Set(recent.map((d) => keyOf(d.cfg))).size >= 2 && recent.every((d) => d.online === false);
      const dark = this.dark.get(site);
      // modules tous raccordés par Internet : la cause peut aussi être l'Internet du site (box)
      if (allOff && !dark) this.dark.set(site, { since: Math.max(...recent.map((d) => this.state.devices[d.cfg.id].lastSeen)), ids: recent.map((d) => d.cfg.id), internet: recent.every((d) => d.cfg.via || String(d.cfg.host).startsWith('lien:')) });
      else if (!allOff && dark) {
        // fin : premier module revu (relevé), pas le passage suivant de cette vérification
        const seen = recent.filter((d) => d.online !== false).map((d) => this.state.devices[d.cfg.id].lastSeen).filter((t) => t > dark.since);
        this.darkEnded.set(site, { ...dark, until: seen.length ? Math.min(...seen) : now }); this.dark.delete(site);
      }
    }
  }
  // Retour des modules sans redémarrage : panne du réseau (Wi-Fi), pas de coupure de courant
  closeNetwork(now) {
    for (const [site, d] of this.darkEnded) {
      if (now - d.until < QUIET_MS * 2 || this.pending.some((r) => r.site === site)) continue;
      this.darkEnded.delete(site);
      const cut = this.state.events.some((e) => this.of(e) === site && (e.kind === 'cut' || e.kind === 'reboot') && e.end >= d.since - 60000 && e.end <= d.until + GROUP_MS);
      if (cut || d.until - d.since < 60000) continue;
      const e = { id: `network-${d.since.toString(36)}${site === MAIN ? '' : `-${site}`}`, kind: 'network', site, start: d.since, end: d.until, devices: d.ids, total: d.ids.length };
      this.state.events.push(e);
      this.logEvent('courant', 'power', this.tag(site, `${KIND_LABEL.network} : modules injoignables pendant ${dur(e.end - e.start)}`),
        `${hhmm(e.start)} → ${hhmm(e.end)} · ${e.devices.length} modules · pas de coupure de courant (aucun n'a redémarré)`);
      if (e.end - e.start >= NOTIFY_MIN_MS) {
        this.notify({ level: 'warning', module: 'energie', siteId: site, title: this.tag(site, 'Modules de nouveau joignables'),
          text: `Panne du réseau de ${dur(e.end - e.start)} (${hhmm(e.start)} → ${hhmm(e.end)}) : les modules n'ont pas redémarré, ce n'était pas une coupure de courant.` });
      }
      this.persist();
    }
  }

  // ---------- Coupures : regroupement des modules redémarrés ----------
  group(now) {
    const all = this.pending.sort((a, b) => a.bootAt - b.bootAt);
    this.pending = [];
    for (const site of new Set(all.map((r) => r.site || MAIN))) {
      let cluster = [];
      for (const r of all.filter((x) => (x.site || MAIN) === site)) {
        if (cluster.length && r.bootAt - cluster[cluster.length - 1].bootAt > GROUP_MS) { this.record(cluster, now, site); cluster = []; }
        cluster.push(r);
      }
      if (cluster.length) this.record(cluster, now, site);
    }
  }
  record(cluster, now, site = MAIN) {
    const byId = new Map(cluster.map((r) => [r.deviceId, r]));
    const ids = [...byId.keys()];
    const start = Math.max(...cluster.map((r) => r.lastSeen)), end = Math.min(...cluster.map((r) => r.bootAt));
    // Modules du site en service juste avant : ceux de l'événement, et les autres vus depuis moins de 10 min avant la coupure
    const others = [...this.devices().keys()].filter((id) => this.siteOf(id) === site && (this.state.devices[id]?.lastSeen || 0) >= start - 10 * 60000);
    const total = new Set([...ids, ...others].map((id) => this.host(id))).size;
    const scopeOf = (list, tot) => { const n = new Set(list.map((id) => this.host(id))).size; return n >= tot ? 'site' : n >= 2 ? 'partial' : 'module'; };
    // Module revenu en retard (Wi-Fi, disjoncteur) : rattaché à l'événement déjà enregistré
    const prev = this.state.events.find((e) => this.of(e) === site && (e.kind === 'cut' || e.kind === 'reboot') && Math.abs(e.end - end) < GROUP_MS);
    if (prev) {
      for (const id of ids) if (!prev.devices.includes(id)) prev.devices.push(id);
      prev.total = Math.max(prev.total, total);
      prev.scope = scopeOf(prev.devices, prev.total);
      prev.kind = prev.scope === 'module' ? 'reboot' : 'cut';
      this.planRestarts(prev, cluster, now);
      this.persist();
      return;
    }
    const scope = scopeOf(ids, total);
    const nMod = new Set(ids.map((id) => this.host(id))).size;
    const e = { id: `cut-${end.toString(36)}${site === MAIN ? '' : `-${site}`}`, kind: scope === 'module' ? 'reboot' : 'cut', site, scope, start, end,
      startKnown: cluster.every((r) => r.lastSeen >= this.startedAt), devices: ids, total, restarts: [] };
    this.state.events.push(e);
    this.planRestarts(e, cluster, now);
    const span = e.startKnown ? `${hhmm(e.start)} → ${hhmm(e.end)}` : `passerelle arrêtée aussi : entre ${dayTime(e.start, now)} et ${hhmm(e.end)}`;
    const length = `${e.startKnown ? '' : 'au plus '}${dur(e.end - e.start)}`;
    const planned = e.restarts.filter((x) => x.result === 'planned');
    const restartTxt = planned.length ? `redémarrage échelonné de ${planned.length} équipement${planned.length > 1 ? 's' : ''} à partir de ${hhmm(planned[0].due)}` : '';
    if (e.kind === 'reboot') {
      this.logEvent(ids[0], 'power', `${this.name(ids[0])} : module redémarré`, [`privé de courant ou redémarré, ${span}`, restartTxt].filter(Boolean).join(' · '));
    } else {
      const who = scope === 'site' ? `${nMod > 1 ? `les ${nMod} modules` : 'le module'}` : `${nMod} modules sur ${total} : ${ids.map((x) => this.name(x)).join(', ')}`;
      this.logEvent('courant', 'power', this.tag(site, `${scope === 'site' ? KIND_LABEL.cut : KIND_LABEL.partial} : ${length}`), [span, who, restartTxt].filter(Boolean).join(' · '));
      if (e.end - e.start >= NOTIFY_MIN_MS || !e.startKnown) {
        this.notify({ level: 'warning', module: 'energie', siteId: site, title: this.tag(site, 'Courant rétabli'),
          text: [`${scope === 'site' ? 'Coupure de courant' : 'Coupure partielle'} de ${length} (${e.startKnown ? `${hhmm(e.start)} → ${hhmm(e.end)}` : `retour à ${hhmm(e.end)}, passerelle arrêtée aussi`}), ${who}.`,
            restartTxt && `${restartTxt[0].toUpperCase()}${restartTxt.slice(1)}.`].filter(Boolean).join('\n') });
      }
    }
    this.persist();
  }

  // ---------- Redémarrage échelonné ----------
  planRestarts(e, cluster, now) {
    const lim = this.limits();
    for (const r of cluster) {
      const dev = this.devices().get(r.deviceId);
      if (!dev?.cfg.restartAfterCut || !this.hasRelay(dev) || !r.wasOn) continue;
      if (e.restarts.some((x) => x.deviceId === r.deviceId)) continue;
      // courant revenu un autre jour (nuit, week-end, passerelle arrêtée longtemps) : personne n'attend ce climatiseur
      if (new Date(r.lastSeen).toDateString() !== new Date(r.bootAt).toDateString()) { e.restarts.push({ deviceId: r.deviceId, result: 'stale', at: now }); continue; }
      if (r.onNow) { e.restarts.push({ deviceId: r.deviceId, result: 'already-on', at: now, detail: "le module s'est rallumé seul : son réglage de démarrage a changé" }); continue; }
      const due = Math.max(r.bootAt + lim.restartDelaySec * 1000, now + 2000, this.lastDue + lim.restartStepSec * 1000);
      this.lastDue = due;
      e.restarts.push({ deviceId: r.deviceId, result: 'planned', due });
      this.queue.push({ deviceId: r.deviceId, eventId: e.id, due, firstDue: due, tries: 0 });
    }
  }
  runQueue(now) {
    for (const q of this.queue) if (q.due <= now && !q.busy) this.restartOne(q, now).catch(() => {});
  }
  async restartOne(q, now) {
    q.busy = true;
    const dev = this.devices().get(q.deviceId);
    const e = this.state.events.find((x) => x.id === q.eventId);
    const done = (result, detail = '') => {
      this.queue = this.queue.filter((x) => x !== q);
      const r = e?.restarts.find((x) => x.deviceId === q.deviceId);
      if (r) Object.assign(r, { result, at: now, ...(detail ? { detail } : {}) });
      this.persist();
    };
    if (!dev) return done('removed');
    if (!dev.online) {
      if (now - q.firstDue > 10 * 60000) return done('offline', 'module toujours injoignable 10 min après');
      q.due = now + 15000; q.busy = false; return;
    }
    if (dev.status?.output) return done('already-on');
    if (this.isOffHours(now, this.siteOf(dev.cfg.id))) {
      this.logEvent(dev.cfg.id, 'power', `${dev.cfg.name} laissé éteint après la coupure`, 'hors horaires d\'occupation : pas de redémarrage');
      return done('off-hours');
    }
    try {
      await this.switchDevice(dev, true, 'redémarrage échelonné après la coupure', 'restart');
      done('ok');
    } catch (err) {
      if (q.tries++ < 1) { q.due = now + 60000; q.busy = false; return; }
      this.logEvent(dev.cfg.id, 'error', `Redémarrage de ${dev.cfg.name} impossible`, err.message);
      done('error', err.message);
    }
  }

  // ---------- Alertes « À traiter » ----------
  // siteId : site de l'alerte (supervision filtrée par site) ; le titre porte son nom s'il y a plusieurs sites
  alerts(now = Date.now()) {
    const out = [];
    // quiet : pas de message « Rétabli » ; le message « Courant rétabli » ou « Panne du réseau » le remplace
    for (const [site, d] of this.dark) {
      out.push({ level: 'warning', deviceId: 'courant', siteId: site, title: this.tag(site, 'Tous les modules injoignables'), quiet: true, action: null,
        text: `Depuis ${hhmm(d.since)} : ${darkWhy(d.internet)}. La passerelle le dira au retour des modules.` });
    }
    const lim = this.limits();
    for (const [site, o] of this.openVolts) {
      for (const kind of ['low', 'high']) {
        const e = o[kind]; if (!e) continue;
        const now1 = e.active.map((id) => this.volt.get(id)?.v).filter(Number.isFinite);
        const cur = now1.length ? (kind === 'low' ? Math.min(...now1) : Math.max(...now1)) : null;
        out.push({ level: 'warning', deviceId: 'courant', siteId: site, title: this.tag(site, KIND_LABEL[kind]), action: null,
          text: `${cur != null ? `${nfv(cur)} V en ce moment` : 'Tension anormale'} (seuil ${nfv(kind === 'low' ? lim.lowV : lim.highV)} V) depuis ${hhmm(e.start)} sur ${e.active.map((x) => this.name(x)).join(', ')}.`
            + (kind === 'low' ? ' Les climatiseurs et les moteurs chauffent : mieux vaut les arrêter si elle dure.' : ' Risque pour les équipements électroniques : mieux vaut les débrancher si elle dure.') });
      }
    }
    return out;
  }
  darkIds(now = Date.now()) { this.trackDark(now); return new Set([...this.dark.values()].flatMap((d) => d.ids)); }

  // ---------- Vue (supervision et back-office) ----------
  eventView(e, now = Date.now()) {
    const end = e.end ?? now;
    return { id: e.id, site: this.of(e), siteName: this.siteName(this.of(e)), kind: e.kind === 'cut' && e.scope === 'partial' ? 'partial' : e.kind, label: KIND_LABEL[e.kind === 'cut' && e.scope === 'partial' ? 'partial' : e.kind],
      start: e.start, end: e.end ?? null, open: Boolean(e.open), startKnown: e.startKnown !== false, durationMs: end - e.start,
      devices: e.devices.map((id) => ({ id, name: this.name(id) })), total: e.total ?? null, minV: e.minV ?? null, maxV: e.maxV ?? null, limit: e.limit ?? null,
      restarts: (e.restarts || []).map((r) => ({ name: this.name(r.deviceId), result: r.result, label: RESULT_LABEL[r.result] || r.result, at: r.at || r.due || null })) };
  }
  // site : un site de la passerelle ; absent : tous
  stats(from, to, site = null) {
    const list = this.state.events.filter((e) => e.start < to && (e.end ?? Date.now()) >= from && e.start >= from && (site == null || this.of(e) === site));
    const cuts = list.filter((e) => e.kind === 'cut');
    const cutMs = cuts.reduce((a, e) => a + (e.end - e.start), 0);
    return { cuts: cuts.length, partial: cuts.filter((e) => e.scope === 'partial').length, cutMs, longestMs: cuts.length ? Math.max(...cuts.map((e) => e.end - e.start)) : 0,
      unknownStart: cuts.filter((e) => e.startKnown === false).length, low: list.filter((e) => e.kind === 'low').length, high: list.filter((e) => e.kind === 'high').length,
      reboots: list.filter((e) => e.kind === 'reboot').length, network: list.filter((e) => e.kind === 'network').length,
      restarts: cuts.reduce((a, e) => a + (e.restarts || []).filter((r) => r.result === 'ok').length, 0) };
  }
  // Bilan mensuel (lib/economies.js) : chiffres et événements du mois, noms d'équipements seulement
  report(from, to, site = null) { return { stats: this.stats(from, to, site), events: this.events(from, to, site).map((e) => this.eventView(e, Math.min(Date.now(), to))) }; }
  events(from, to = Infinity, site = null) { return this.state.events.filter((e) => e.start >= from && e.start < to && (site == null || this.of(e) === site)).sort((a, b) => a.start - b.start); }
  // site : vue d'un site ; absent : toute la passerelle
  publicView(now = Date.now(), site = null) {
    const mine = (id) => site == null || this.siteOf(id) === site;
    const devs = [...this.devices().values()].filter((d) => mine(d.cfg.id));
    const fresh = devs.filter((d) => d.online && this.volt.get(d.cfg.id) && now - this.volt.get(d.cfg.id).at < 60000);
    const vs = fresh.map((d) => this.volt.get(d.cfg.id).v), fs_ = fresh.map((d) => this.volt.get(d.cfg.id).freq).filter(Number.isFinite);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const d0 = new Date(now), monthFrom = new Date(d0.getFullYear(), d0.getMonth(), 1).getTime();
    const sites = site == null ? this.siteIds() : [site];
    const pick = (list) => list.filter(Boolean).sort((a, b) => a - b)[0] ?? null; // le plus ancien
    const darkSince = pick(sites.map((x) => this.dark.get(x)?.since)), lowSince = pick(sites.map((x) => this.openVolts.get(x)?.low?.start));
    const highSince = pick(sites.map((x) => this.openVolts.get(x)?.high?.start));
    const state = darkSince ? 'dark' : lowSince ? 'low' : highSince ? 'high' : 'normal';
    const since = darkSince || lowSince || highSince || null;
    const relays = devs.filter((d) => this.hasRelay(d));
    return {
      state, since, limits: this.limits(), darkWhy: darkSince ? darkWhy(sites.every((x) => !this.dark.get(x) || this.dark.get(x).internet)) : null,
      now: { voltage: vs.length ? Math.round(avg(vs) * 10) / 10 : null, min: vs.length ? Math.min(...vs) : null, max: vs.length ? Math.max(...vs) : null,
        freq: fs_.length ? Math.round(avg(fs_) * 100) / 100 : null, modules: vs.length },
      site, month: this.stats(monthFrom, now + 1, site),
      events: this.state.events.filter((e) => e.start >= now - 30 * 86400000 && (site == null || this.of(e) === site)).sort((a, b) => b.start - a.start).slice(0, 50).map((e) => this.eventView(e, now)),
      restart: {
        enabled: relays.filter((d) => d.cfg.restartAfterCut).map((d) => ({ id: d.cfg.id, name: d.cfg.name, type: d.cfg.type })),
        candidates: relays.filter((d) => !d.cfg.restartAfterCut && d.cfg.type === 'ac').map((d) => ({ id: d.cfg.id, name: d.cfg.name })),
        queue: this.queue.filter((q) => mine(q.deviceId)).map((q) => ({ name: this.name(q.deviceId), due: q.due }))
      },
    };
  }
  prune(now = Date.now()) {
    const min = now - KEEP_DAYS * 86400000;
    this.state.events = this.state.events.filter((e) => e.open || e.start >= min);
  }
}

module.exports = { PowerMonitor, DEFAULTS, KIND_LABEL, RESULT_LABEL, dur, httpError };
