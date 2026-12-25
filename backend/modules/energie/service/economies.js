// Économies réalisées par les coupures de la plateforme, et bilan mensuel de l'énergie.
//
// Coupure comptée : un relais passe de « en marche » à « éteint » sur ordre de la plateforme :
//   - un scénario, un planning, l'arrêt quotidien programmé ou une minuterie posée depuis la plateforme : à toute heure ;
//   - une commande à distance (back-office, supervision avec session) : seulement hors horaires d'occupation.
// Jamais l'interrupteur mural, l'application du fabricant ni une programmation faite dans le module.
//
// Énergie évitée (estimation prudente) = puissance mesurée avant la coupure × temps passé éteint HORS HORAIRES, jusqu'au
// premier de ces moments : rallumage, reprise des horaires d'occupation, 12 h après la coupure. Pendant un trou dans les
// mesures (module injoignable, passerelle arrêtée), rien n'est compté. L'économie est rattachée au jour de la coupure.
//
// Les tranches de mesure ne sont gardées que 30 jours : chaque jour écoulé est résumé (énergie, hors horaires, temps de
// marche par équipement) dans data/economies.json, avec le registre des coupures, pour le bilan du mois et la comparaison
// avec le mois précédent (400 jours gardés).
//
// Plusieurs sites sur la passerelle (lib/sites-locaux.js) : chaque équipement est compté avec les horaires et le tarif du kWh
// de son site (site actuel, ou celui gardé dans meta pour un équipement retiré). Un jour déjà résumé garde les horaires
// d'alors. Le bilan donne l'ensemble, puis une partie par site.

const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const { buildWorkbook } = require('../../../core/xlsx');
const rapport = require('./rapport-bilan');

const ORIGIN_LABEL = { scenario: 'Scénarios', 'auto-off': 'Arrêt programmé (planning, arrêt quotidien)', timer: 'Minuterie', remote: 'Coupure à distance hors horaires' };
const END_LABEL = { on: 'rallumé', hours: 'reprise des horaires', cap: '12 h après la coupure', removed: 'équipement retiré' };
const CAP_MS = 12 * 3600000;
const WINDOW_MS = 30 * 60000;   // puissance de référence : moyenne des 30 dernières minutes
const MAX_STEP_MS = 120000;     // écart plus grand entre deux relevés = trou dans les mesures : rien n'est compté
const TICK_MS = 15000;
const KEEP_DAYS = 400;
const DAY_MS = 86400000;
const REPORT_HOUR = 8;          // envoi automatique le 1er du mois à 8 h, pour le mois écoulé

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const monthKey = (ts) => dayKey(ts).slice(0, 7);
const dayStart = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const nextDay = (ts) => { const d = new Date(ts); d.setDate(d.getDate() + 1); return d.getTime(); };
const monthRange = (ym) => { const [y, m] = ym.split('-').map(Number); return { from: new Date(y, m - 1, 1).getTime(), to: new Date(y, m, 1).getTime() }; };
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); return monthKey(new Date(y, m - 1 + n, 1).getTime()); };
const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); };
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const nf = (x, d = 1) => Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const kwh = (wh) => `${nf(wh / 1000, 1)} kWh`;
const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const signed = (p) => (p > 0 ? `+${p} %` : p < 0 ? `−${-p} %` : '0 %');
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g;
const noIp = (s) => String(s || '').replace(IP, '').replace(/\s{2,}/g, ' ').trim();
const httpError = (status, message) => Object.assign(new Error(message), { status });
const MAIN = 'principal';
const sumCost = (vals) => (vals.some((v) => v == null) ? null : vals.reduce((a, v) => a + v, 0)); // montant inconnu sur un site : inconnu

const durMs = (ms) => { const m = Math.round(ms / 60000); return ms < 60000 ? "moins d'une minute" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

// Ligne « objectif » du bilan envoyé
const objectiveLine = (o, complete) => (o.wh > o.targetWh
  ? `Objectif du mois : ${kwh(o.targetWh)}, dépassé de ${kwh(o.wh - o.targetWh)} (${o.pct} %)`
  : `Objectif du mois : ${kwh(o.targetWh)}, ${complete ? 'tenu' : 'consommation'} à ${o.pct} %`);

class Economies {
  // devices() : Map de la passerelle (cfg, online, lastSeen, status) ; store : MeasurementStore ; isOffHours(ts, site) ;
  // sites : LocalSites (sites de cette passerelle, facultatif) ; sendReport(msg) → { recipients, sent, failed } ;
  // reportRecipients() → nombre de destinataires du bilan ; powerReport(from, to, site) → bilan du courant ;
  // meterReport(from, to) → bilan des compteurs généraux (puissance souscrite, heures de pointe)
  constructor({ config, file, store, devices, isOffHours, sites = null, bucketMin = 5, retentionDays = 30, typeLabels = {}, logEvent = () => {},
    sendReport = null, reportRecipients = () => 0, siteName = () => '', powerReport = () => null, sitesReport = () => null, meterReport = () => [], identity = null }) {
    Object.assign(this, { config, file, store, devices, isOffHours, sites, bucketMin, retentionDays, typeLabels, logEvent, sendReport, reportRecipients, siteName, powerReport, sitesReport, meterReport, identity });
    this.bucketMs = bucketMin * 60000;
    this.state = { v: 1, cuts: [], days: {}, meta: {}, report: {}, targets: {} };
    this.objectives = new Map(); // site → progression du mois face à l'objectif
    this.dirtyAt = 0;
    this.load();
  }

  load() {
    try {
      const s = JSON.parse(depot.lire(this.file, 'utf8'));
      this.state = { v: 1, cuts: Array.isArray(s.cuts) ? s.cuts : [], days: s.days || {}, meta: s.meta || {}, report: s.report || {}, targets: s.targets || {} };
    } catch { /* premier démarrage */ }
  }
  persist() {
    this.dirtyAt = 0;
    try {
      depot.ecrire(this.file, JSON.stringify(this.state));
    } catch { /* disque plein ou lecture seule */ }
  }
  start() {
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  // ---------- Sites ----------
  siteIds() { return this.sites ? this.sites.list().map((x) => x.id) : [MAIN]; }
  // Site d'un équipement : le sien s'il est encore là, sinon celui gardé au moment où il a été vu pour la dernière fois
  siteOf(id) {
    if (!this.sites) return MAIN;
    const dev = this.devices().get(id);
    return this.sites.of(dev ? dev.cfg : this.state.meta[id]);
  }
  siteLabel(site) { return this.sites ? this.sites.name(site) : this.siteName() || 'Site principal'; }
  tariff(site = MAIN) { return this.sites ? this.sites.tariff(site) : this.config.tariffPerKwh ?? null; }
  offAt(ts, id) { return this.isOffHours(ts, this.siteOf(id)); }

  // ---------- Coupures ----------
  threshold(dev) { return dev.cfg.onThresholdW ?? 3; }
  remember(dev) {
    const { id, name, type, room, building, site } = dev.cfg;
    this.state.meta[id] = { name, type: type || 'other', room: room || '', ...(building ? { building } : {}), ...(site ? { site } : {}) };
  }
  // Puissance de référence : tranches terminées des 30 dernières minutes, à partir de la première où l'équipement marchait
  // (un climatiseur dont le compresseur s'arrête par moments est ainsi compté à sa vraie moyenne) ; sinon dernier relevé.
  refPower(dev, prev, ts) {
    const thr = this.threshold(dev);
    const rows = this.store.history(dev.cfg.id, ts - WINDOW_MS).filter((b) => !b.partial);
    const first = rows.findIndex((b) => (b.avgPower || 0) >= thr);
    const vals = first < 0 ? [] : rows.slice(first).map((b) => b.avgPower || 0);
    const p = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : prev?.apower || 0;
    return p >= thr ? round(p, 1) : 0;
  }
  open(id) { return this.state.cuts.find((c) => c.open && c.deviceId === id); }

  // Relais passé à « éteint ». origin : scenario | auto-off | timer | remote | null (autre source, non comptée)
  onCut(dev, { origin, label = '', prev = null, ts = Date.now() }) {
    const already = this.open(dev.cfg.id);
    if (already) this.close(already, 'on', ts); // rallumage manqué entre deux relevés
    if (!ORIGIN_LABEL[origin] || !dev.cfg || dev.cfg.meterOnly) return null;
    if (origin === 'remote' && !this.offAt(ts, dev.cfg.id)) return null; // commande pendant les horaires : choix de l'occupant, pas une économie
    const powerW = this.refPower(dev, prev, ts);
    if (!powerW) return null; // il ne consommait pas (veille) : rien à économiser
    this.remember(dev);
    const cut = { id: `${ts.toString(36)}-${dev.cfg.id}`, deviceId: dev.cfg.id, origin, label: noIp(label).slice(0, 80), ts, powerW,
      lastTs: ts, offMs: 0, savedWh: 0, open: true };
    this.state.cuts.push(cut);
    this.persist();
    return cut;
  }
  // Relais passé à « en marche »
  onOn(dev, ts = Date.now()) {
    const c = this.open(dev.cfg.id);
    if (!c) return;
    this.step(c, ts, dev, false);
    if (c.open) this.close(c, 'on', ts);
  }
  close(c, reason, ts) {
    c.open = false;
    c.end = reason;
    c.endTs = Math.min(ts, c.ts + CAP_MS);
    c.savedWh = round(c.savedWh, 2);
    delete c.lastTs;
    this.persist();
  }
  // Compte le temps éteint hors horaires entre le dernier relevé et « until »
  step(c, until, dev, check = true) {
    const capEnd = c.ts + CAP_MS;
    const to = Math.min(until, capEnd), from = c.lastTs;
    if (to > from) {
      const fresh = dev && dev.online && dev.lastSeen && until - dev.lastSeen < MAX_STEP_MS;
      if (to - from <= MAX_STEP_MS && fresh && dev.status?.output === false) {
        if (this.offAt((from + to) / 2, c.deviceId)) {
          c.offMs += to - from;
          c.savedWh += (c.powerW * (to - from)) / 3600000;
          c.counted = true;
        } else if (c.counted && check) { c.lastTs = to; return this.close(c, 'hours', from); }
      }
      c.lastTs = to;
    }
    if (!check) return;
    if (until >= capEnd) return this.close(c, 'cap', capEnd);
    if (!dev) return this.close(c, 'removed', until);
    if (dev.online && dev.status?.output === true) return this.close(c, 'on', until);
  }

  tick(now = Date.now()) {
    const devs = this.devices();
    for (const c of this.state.cuts.filter((x) => x.open)) this.step(c, now, devs.get(c.deviceId));
    for (const dev of devs.values()) {
      const m = this.state.meta[dev.cfg.id];
      if (!m || ['name', 'room', 'building', 'site'].some((k) => (m[k] || '') !== (dev.cfg[k] || ''))) this.remember(dev);
    }
    this.closeDays(now);
    this.updateObjectives(now);
    if (this.state.cuts.some((x) => x.open)) this.dirtyAt ||= now;
    if (this.dirtyAt && now - this.dirtyAt >= 60000) this.persist();
    this.autoReport(now).catch(() => {});
  }

  // ---------- Objectif de consommation du mois ----------
  target(site = MAIN) { return (this.sites ? this.sites.objective(site) : this.config.objectiveKwh) || null; }
  // Consommation du mois face à l'objectif. Rythme de fin de mois : moyenne des journées complètes mesurées (5 au moins),
  // jamais moins que ce qui est déjà consommé aujourd'hui
  progress(now = Date.now(), site = MAIN) {
    const target = this.target(site);
    if (!target) return null;
    const keep = this.siteIds().length > 1 ? (id) => this.siteOf(id) === site : () => true;
    const ym = monthKey(now), c = this.collect(ym, now, keep), today = dayStart(now);
    const sum = (d) => Object.values(d.rec).reduce((a, r) => a + r.wh, 0);
    const full = c.days.filter((d) => d.ts < today && Object.keys(d.rec).length);
    let projectedWh = null;
    if (full.length >= 5) {
      const past = c.days.filter((d) => d.ts < today).reduce((a, d) => a + sum(d), 0);
      const avg = full.reduce((a, d) => a + sum(d), 0) / full.length;
      const after = Math.round((c.to - c.from) / DAY_MS) - c.days.length; // jours après aujourd'hui
      projectedWh = round(past + Math.max(avg, c.totals.wh - past) + avg * after, 1);
    }
    const targetWh = target * 1000;
    return { month: ym, targetWh, wh: round(c.totals.wh, 1), pct: Math.floor((c.totals.wh * 100) / targetWh), projectedWh, measuredDays: full.length };
  }
  // Calculée à chaque passage ; l'objectif en vigueur est gardé par mois, pour les bilans des mois passés
  updateObjectives(now = Date.now()) {
    const ym = monthKey(now);
    let changed = false;
    this.objectives.clear();
    for (const site of this.siteIds()) {
      const p = this.progress(now, site), kept = this.state.targets[ym]?.[site] ?? null;
      if (p) this.objectives.set(site, p);
      const target = p ? p.targetWh / 1000 : null;
      if (kept === target) continue;
      const month = (this.state.targets[ym] ||= {});
      if (target) month[site] = target; else delete month[site];
      changed = true;
    }
    if (changed) this.persist();
  }
  // Objectif d'un mois : celui gardé ce mois-là, sinon (mois en cours) celui réglé
  monthObjective(ym, site, wh, now) {
    const target = this.state.targets[ym]?.[site] ?? (ym === monthKey(now) ? this.target(site) : null);
    return target ? { targetWh: target * 1000, wh: round(wh, 1), pct: Math.floor((wh * 100) / (target * 1000)) } : null;
  }
  // Une alerte à 80 %, puis une au dépassement ; le mois est dans le titre pour repartir le mois suivant
  objectiveAlerts(now = Date.now()) {
    const month = new Date(now).toLocaleDateString('fr-FR', { month: 'long' });
    const of = /^[ao]/.test(month) ? `d'${month}` : `de ${month}`;
    const out = [];
    for (const [site, p] of this.objectives) {
      const over = p.wh > p.targetWh;
      if (p.month !== monthKey(now) || (!over && p.wh < p.targetWh * 0.8)) continue;
      out.push({ level: 'warning', deviceId: `objectif:${site}`, siteId: site, title: over ? `Objectif ${of} dépassé` : `Objectif ${of} : 80 % atteint`,
        text: `${kwh(p.wh)} consommés sur un objectif de ${kwh(p.targetWh)} (${p.pct} %).${p.projectedWh && !over ? ` Au rythme actuel : environ ${kwh(p.projectedWh)} en fin de mois.` : ''}`,
        quiet: true, action: null });
    }
    return out;
  }

  // ---------- Résumés journaliers ----------
  dayFromStore(id, from, to) {
    const dev = this.devices().get(id);
    const thr = dev ? this.threshold(dev) : 3, site = this.siteOf(id);
    let wh = 0, offWh = 0, onMin = 0, n = 0;
    for (const b of this.store.history(id, from)) {
      if (b.ts >= to) break;
      const e = b.energyWh || 0;
      wh += e; n += 1;
      if (this.isOffHours(b.ts + this.bucketMs / 2, site)) offWh += e;
      if ((b.avgPower || 0) >= thr) onMin += b.partial ? Math.min(this.bucketMin, Math.max(0, (Date.now() - b.ts) / 60000)) : this.bucketMin;
    }
    return n ? { wh: round(wh, 1), offWh: round(offWh, 1), onMin: Math.round(onMin), n } : null;
  }
  dayLive(from, to, keep = () => true) {
    const out = {};
    for (const id of this.devices().keys()) { if (!keep(id)) continue; const r = this.dayFromStore(id, from, to); if (r) out[id] = r; }
    return out;
  }
  // Résume chaque jour écoulé encore couvert par les mesures (5 min après minuit, pour la dernière tranche de la veille)
  closeDays(now = Date.now()) {
    const today = dayStart(now);
    if (now - today < 5 * 60000) return;
    let changed = false;
    for (let d = dayStart(now - this.retentionDays * DAY_MS); d < today; d = nextDay(d)) {
      const k = dayKey(d);
      if (this.state.days[k]) continue;
      this.state.days[k] = this.dayLive(d, nextDay(d));
      changed = true;
    }
    if (!changed) return;
    const oldest = dayKey(now - KEEP_DAYS * DAY_MS);
    for (const k of Object.keys(this.state.days)) if (k < oldest) delete this.state.days[k];
    this.state.cuts = this.state.cuts.filter((c) => c.open || dayKey(c.ts) >= oldest);
    this.persist();
  }

  // ---------- Historique par jour ou par mois (supervision) ----------
  // Mêmes totaux et même règle « hors horaires » que le bilan du mois. Énergie donnée par équipement, pour que l'écran
  // puisse suivre le bâtiment et la pièce choisis. cmp : journées complètes de la période (sans aujourd'hui) face aux mêmes
  // durées juste avant ; ok seulement si l'équipement a 80 % de ses tranches des deux côtés. Pas de comparaison sur 12 mois.
  // Énergie des équipements suivis sur [from, to[ (journées entières) : null sans 80 % de jours enregistrés
  trackedKwh(from, to, site = null, now = Date.now()) {
    const ids = this.siteIds(), keep = site != null && ids.length > 1 ? (id) => this.siteOf(id) === site : () => true, today = dayStart(now);
    let wh = 0, days = 0, withData = 0;
    for (let d = dayStart(from); d < to; d = nextDay(d)) {
      days += 1;
      const all = this.state.days[dayKey(d)] || (d >= today ? this.dayLive(d, Math.min(nextDay(d), now), keep) : null);
      const rows = all ? Object.entries(all).filter(([id]) => keep(id)) : [];
      if (!rows.length) continue;
      withData += 1;
      for (const [, r] of rows) wh += r.wh;
    }
    return days && withData / days >= 0.8 ? round(wh / 1000, 1) : null;
  }
  history(period, now = Date.now(), site = null) {
    if (period === '1d') return this.historyDay(now, site);
    const shift = (ts, n) => { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); };
    const today = dayStart(now), ids = this.siteIds();
    const keep = site != null && ids.length > 1 ? (id) => this.siteOf(id) === site : () => true;
    const t = new Date(today);
    const from = period === '12m' ? new Date(t.getFullYear(), t.getMonth() - 11, 1).getTime()
      : period === 'month' ? new Date(t.getFullYear(), t.getMonth(), 1).getTime() : shift(today, period === '7d' ? -6 : -29);
    // mois en cours : face aux mêmes jours du mois précédent ; au-delà de la fin d'un mois plus court, rien n'est comparé
    const month = period === 'month';
    const prevLength = new Date(t.getFullYear(), t.getMonth(), 0).getDate();
    const recorded = (d) => {
      const k = dayKey(d);
      const all = d >= today || !this.state.days[k] ? this.dayLive(d, Math.min(nextDay(d), now), keep) : this.state.days[k];
      return Object.entries(all).filter(([id]) => keep(id));
    };
    const buckets = new Map(), seen = new Set();
    const cur = new Map(); // id → { wh, n } sur les journées complètes de la période
    const add = (map, id, r) => { const x = map.get(id) || { wh: 0, n: 0 }; x.wh += r.wh; x.n += r.n || 0; map.set(id, x); };
    let days = 0;
    for (let d = from; d <= today; d = nextDay(d)) {
      const key = period === '12m' ? monthKey(d) : dayKey(d);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { key, ts: d, d: {} }));
      for (const [id, r] of recorded(d)) {
        seen.add(id);
        const x = (b.d[id] ||= [0, 0]);
        x[0] = round(x[0] + r.wh, 1); x[1] = round(x[1] + r.offWh, 1);
        if (d < today && (!month || days < prevLength)) add(cur, id, r);
      }
      if (d < today) days += 1;
    }
    const prev = new Map(), previous = []; // previous : les jours d'avant, dans le même ordre que les barres (courbe du cumul)
    const compared = month ? Math.min(days, prevLength) : days;
    const start = month ? new Date(t.getFullYear(), t.getMonth() - 1, 1).getTime() : shift(from, -days);
    if (period !== '12m') for (let d = start; d < (month ? shift(start, compared) : from); d = nextDay(d)) {
      const day = {};
      for (const [id, r] of recorded(d)) { seen.add(id); add(prev, id, r); day[id] = round(r.wh, 1); }
      previous.push(day);
    }
    const full = compared * (86400000 / this.bucketMs) * 0.8;
    const list = [...seen].map((id) => {
      const dev = this.devices().get(id), m = dev ? dev.cfg : this.state.meta[id] || {};
      const c = cur.get(id), p = prev.get(id), s = this.siteOf(id);
      return { id, name: m.name || id, type: m.type || 'other', building: m.building || '', room: m.room || '', removed: !dev, site: s, tariff: this.tariff(s),
        cmp: period === '12m' ? null : { wh: round(c?.wh || 0, 1), prevWh: round(p?.wh || 0, 1), ok: (c?.n || 0) >= full && (p?.n || 0) >= full } };
    });
    const firstDay = Object.keys(this.state.days).filter((k) => Object.keys(this.state.days[k]).some(keep)).sort()[0];
    const one = site ?? (ids.length === 1 ? ids[0] : null); // plusieurs sites sans choix : pas d'objectif d'ensemble
    const objective = month && one ? this.progress(now, one) : null;
    return { period, objective, currency: this.config.currency || 'FCFA', since: firstDay || dayKey(now), days: compared, devices: list, buckets: [...buckets.values()], previous };
  }

  // Aujourd'hui heure par heure (période « 1 jour ») : une barre par heure commencée, énergie par équipement comme les autres périodes.
  // La puissance moyenne d'une heure en kW est le nombre de kWh de cette heure. Face à hier jusqu'à la même heure : `previous` donne
  // les heures d'hier ; cmp n'est « ok » que si l'équipement a 80 % de ses tranches des deux côtés.
  historyDay(now = Date.now(), site = null) {
    const HOUR = 3600000, ids = this.siteIds();
    const keep = site != null && ids.length > 1 ? (id) => this.siteOf(id) === site : () => true;
    const today = dayStart(now), d = new Date(today); d.setDate(d.getDate() - 1);
    const yday = d.getTime(), elapsed = now - today, hours = Math.floor(elapsed / HOUR) + 1;
    const buckets = [], previous = [], seen = new Set(), cur = new Map(), prev = new Map();
    const add = (map, id, r) => { const x = map.get(id) || { wh: 0, n: 0 }; x.wh += r.wh; x.n += r.n || 0; map.set(id, x); };
    for (let h = 0; h < hours; h++) {
      const a = today + h * HOUR, b = { key: String(h).padStart(2, '0'), ts: a, d: {} }, y = {};
      for (const id of this.devices().keys()) {
        if (!keep(id)) continue;
        const r = this.dayFromStore(id, a, a + HOUR);
        if (r) { seen.add(id); b.d[id] = [round(r.wh, 1), round(r.offWh, 1)]; add(cur, id, r); }
        const q = this.dayFromStore(id, yday + h * HOUR, Math.min(yday + (h + 1) * HOUR, yday + elapsed));
        if (q) { seen.add(id); y[id] = round(q.wh, 1); add(prev, id, q); }
      }
      buckets.push(b); previous.push(y);
    }
    const full = (elapsed / this.bucketMs) * 0.8;
    const list = [...seen].map((id) => {
      const dev = this.devices().get(id), m = dev ? dev.cfg : this.state.meta[id] || {};
      const c = cur.get(id), p = prev.get(id), s = this.siteOf(id);
      return { id, name: m.name || id, type: m.type || 'other', building: m.building || '', room: m.room || '', removed: !dev, site: s, tariff: this.tariff(s),
        cmp: { wh: round(c?.wh || 0, 1), prevWh: round(p?.wh || 0, 1), ok: (c?.n || 0) >= full && (p?.n || 0) >= full } };
    });
    const firstDay = Object.keys(this.state.days).filter((k) => Object.keys(this.state.days[k]).some(keep)).sort()[0];
    return { period: '1d', objective: null, currency: this.config.currency || 'FCFA', since: firstDay || dayKey(now), days: 1, devices: list, buckets, previous };
  }

  // ---------- Bilan d'un mois ----------
  months(now = Date.now()) {
    const keys = [...Object.entries(this.state.days).filter(([, r]) => Object.keys(r).length).map(([k]) => k), ...this.state.cuts.map((c) => dayKey(c.ts))]
      .map((k) => k.slice(0, 7));
    let ym = keys.length ? keys.sort()[0] : monthKey(now);
    const out = [], cur = monthKey(now);
    while (ym <= cur && out.length < 24) { out.push({ month: ym, label: monthLabel(ym) }); ym = shiftMonth(ym, 1); }
    return out.reverse();
  }
  // Données brutes d'un mois : jours (énergie, hors horaires), coupures ; keep(id) : équipements retenus (un site)
  collect(ym, now = Date.now(), keep = () => true) {
    const { from, to } = monthRange(ym);
    const today = dayStart(now);
    const days = [];
    for (let d = from; d < to && d <= now; d = nextDay(d)) {
      const k = dayKey(d);
      const all = d >= today || !this.state.days[k] ? this.dayLive(d, Math.min(nextDay(d), now), keep) : this.state.days[k];
      const rec = Object.fromEntries(Object.entries(all).filter(([id]) => keep(id)));
      days.push({ key: k, ts: d, rec });
    }
    const cuts = this.state.cuts.filter((c) => c.ts >= from && c.ts < to && keep(c.deviceId));
    const t = { wh: 0, offWh: 0, savedWh: 0, cuts: cuts.length };
    for (const { rec } of days) for (const r of Object.values(rec)) { t.wh += r.wh; t.offWh += r.offWh; }
    for (const c of cuts) t.savedWh += c.savedWh;
    return { from, to, days, cuts, totals: t, measuredDays: days.filter((d) => Object.keys(d.rec).length).length };
  }
  cost(wh, site = MAIN) { const t = this.tariff(site); return t ? Math.round((wh / 1000) * t) : null; }
  check(ym, now = Date.now()) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(ym || ''))) throw httpError(400, 'Mois invalide (AAAA-MM)');
    if (ym > monthKey(now)) throw httpError(400, "Ce mois n'a pas encore commencé");
    return ym;
  }
  name(id) {
    const dev = this.devices().get(id);
    const m = dev ? dev.cfg : this.state.meta[id] || {};
    const site = this.siteOf(id);
    return { name: m.name || id, type: m.type || 'other', room: m.room || '', removed: !dev, site, siteName: this.siteLabel(site) };
  }

  // site : un site de la passerelle ; absent avec plusieurs sites : l'ensemble (combine), parties par site dans `sites`
  month(ym, now = Date.now(), site = null) {
    this.check(ym, now);
    const ids = this.siteIds();
    if (site == null && ids.length > 1) return this.combine(ym, now, ids.map((x) => this.month(ym, now, x)));
    const one = site ?? ids[0], keep = ids.length > 1 ? (id) => this.siteOf(id) === one : () => true;
    const cost = (wh) => this.cost(wh, one);
    const cur = this.collect(ym, now, keep);
    const prevYm = shiftMonth(ym, -1);
    const prev = this.collect(prevYm, now, keep);
    const t = cur.totals;
    const per = new Map();
    const row = (id) => {
      if (!per.has(id)) per.set(id, { id, ...this.name(id), wh: 0, offWh: 0, onMin: 0, savedWh: 0, cuts: 0 });
      return per.get(id);
    };
    for (const { rec } of cur.days) for (const [id, r] of Object.entries(rec)) { const x = row(id); x.wh += r.wh; x.offWh += r.offWh; x.onMin += r.onMin; }
    for (const c of cur.cuts) { const x = row(c.deviceId); x.savedWh += c.savedWh; x.cuts += 1; }
    const byOrigin = Object.keys(ORIGIN_LABEL).map((o) => {
      const list = cur.cuts.filter((c) => c.origin === o);
      const wh = list.reduce((a, c) => a + c.savedWh, 0);
      return { origin: o, label: ORIGIN_LABEL[o], cuts: list.length, savedWh: round(wh, 1), savedCost: cost(wh) };
    }).filter((o) => o.cuts);
    const savedByDay = new Map();
    for (const c of cur.cuts) savedByDay.set(dayKey(c.ts), (savedByDay.get(dayKey(c.ts)) || 0) + c.savedWh);
    const elapsed = cur.days.length, total = Math.round((cur.to - cur.from) / DAY_MS);
    const prevHas = prev.measuredDays > 0 || prev.cuts.length > 0;
    return {
      month: ym, label: monthLabel(ym), from: cur.from, to: cur.to, complete: now >= cur.to, elapsedDays: elapsed, totalDays: total,
      objective: this.monthObjective(ym, one, t.wh, now),
      site: one, siteName: this.siteLabel(one), measuredDays: cur.measuredDays, tariff: this.tariff(one), currency: this.config.currency || 'FCFA',
      totals: { wh: round(t.wh, 1), offWh: round(t.offWh, 1), savedWh: round(t.savedWh, 1), cuts: t.cuts,
        openCuts: cur.cuts.filter((c) => c.open).length, cost: cost(t.wh), offCost: cost(t.offWh), savedCost: cost(t.savedWh) },
      previous: prevHas ? { month: prevYm, label: monthLabel(prevYm), measuredDays: prev.measuredDays, wh: round(prev.totals.wh, 1),
        offWh: round(prev.totals.offWh, 1), savedWh: round(prev.totals.savedWh, 1), savedCost: cost(prev.totals.savedWh),
        cost: cost(prev.totals.wh), offCost: cost(prev.totals.offWh),
        whPct: pct(t.wh, prev.totals.wh), offPct: pct(t.offWh, prev.totals.offWh), savedPct: pct(t.savedWh, prev.totals.savedWh) } : null,
      byOrigin,
      devices: [...per.values()].map((x) => ({ ...x, typeLabel: this.typeLabels[x.type] || this.typeLabels.other || '', wh: round(x.wh, 1),
        offWh: round(x.offWh, 1), savedWh: round(x.savedWh, 1), cost: cost(x.wh), offCost: cost(x.offWh), savedCost: cost(x.savedWh) }))
        .sort((a, b) => b.savedWh - a.savedWh || b.offWh - a.offWh || b.wh - a.wh),
      days: cur.days.map(({ key, ts, rec }) => {
        const v = Object.values(rec);
        const wh = v.reduce((a, r) => a + r.wh, 0), offWh = v.reduce((a, r) => a + r.offWh, 0), saved = savedByDay.get(key) || 0;
        return { date: key, ts, measured: v.length > 0, wh: round(wh, 1), offWh: round(offWh, 1), savedWh: round(saved, 1), savedCost: cost(saved) };
      }),
      cuts: cur.cuts.slice().sort((a, b) => b.ts - a.ts).map((c) => ({ id: c.id, ts: c.ts, deviceId: c.deviceId, ...this.name(c.deviceId),
        origin: c.origin, originLabel: ORIGIN_LABEL[c.origin], label: c.label, powerW: c.powerW, offMin: Math.round(c.offMs / 60000),
        savedWh: round(c.savedWh, 2), savedCost: cost(c.savedWh), open: Boolean(c.open), end: c.end || null,
        endLabel: c.open ? 'en cours' : END_LABEL[c.end] || '', endTs: c.endTs || null }))
    };
  }

  // Ensemble des sites : sommes ; un montant n'est donné que si chaque site en a un (tarif renseigné partout)
  combine(ym, now, parts) {
    const f = parts[0], T = parts.map((p) => p.totals);
    const sum = (arr, k) => round(arr.reduce((a, x) => a + (x[k] || 0), 0), 1);
    const totals = { wh: sum(T, 'wh'), offWh: sum(T, 'offWh'), savedWh: sum(T, 'savedWh'), cuts: sum(T, 'cuts'), openCuts: sum(T, 'openCuts'),
      cost: sumCost(T.map((t) => t.cost)), offCost: sumCost(T.map((t) => t.offCost)), savedCost: sumCost(T.map((t) => t.savedCost)) };
    const P = parts.map((p) => p.previous).filter(Boolean), pv = P[0];
    const previous = pv ? { month: pv.month, label: pv.label, measuredDays: Math.max(...P.map((p) => p.measuredDays)), wh: sum(P, 'wh'), offWh: sum(P, 'offWh'),
      savedWh: sum(P, 'savedWh'), savedCost: sumCost(P.map((p) => p.savedCost)), cost: sumCost(P.map((p) => p.cost)), offCost: sumCost(P.map((p) => p.offCost)) } : null;
    if (previous) Object.assign(previous, { whPct: pct(totals.wh, previous.wh), offPct: pct(totals.offWh, previous.offWh), savedPct: pct(totals.savedWh, previous.savedWh) });
    const byOrigin = Object.keys(ORIGIN_LABEL).map((o) => {
      const l = parts.map((p) => p.byOrigin.find((x) => x.origin === o)).filter(Boolean);
      return { origin: o, label: ORIGIN_LABEL[o], cuts: l.reduce((a, x) => a + x.cuts, 0), savedWh: sum(l, 'savedWh'), savedCost: sumCost(l.map((x) => x.savedCost)) };
    }).filter((o) => o.cuts);
    const days = f.days.map((d, i) => {
      const l = parts.map((p) => p.days[i]);
      return { date: d.date, ts: d.ts, measured: l.some((x) => x.measured), wh: sum(l, 'wh'), offWh: sum(l, 'offWh'), savedWh: sum(l, 'savedWh'),
        savedCost: sumCost(l.map((x) => x.savedCost)) };
    });
    const tariffs = [...new Set(parts.map((p) => p.tariff))];
    const m = {
      month: ym, label: f.label, from: f.from, to: f.to, complete: f.complete, elapsedDays: f.elapsedDays, totalDays: f.totalDays,
      site: null, siteName: null, measuredDays: days.filter((d) => d.measured).length, tariff: tariffs.length === 1 ? tariffs[0] : null, currency: f.currency,
      totals, previous, byOrigin,
      devices: parts.flatMap((p) => p.devices).sort((a, b) => b.savedWh - a.savedWh || b.offWh - a.offWh || b.wh - a.wh),
      days, cuts: parts.flatMap((p) => p.cuts).sort((a, b) => b.ts - a.ts),
      sites: parts.map((p) => ({ id: p.site, name: p.siteName, tariff: p.tariff, objective: p.objective, measuredDays: p.measuredDays, totals: p.totals, previous: p.previous }))
    };
    Object.defineProperty(m, 'parts', { value: parts }); // bilan complet de chaque site (classeur), pas renvoyé par l'API
    return m;
  }

  // Tuile de la supervision : chiffres seuls, sans nom ; site absent avec plusieurs sites : l'ensemble
  summary(now = Date.now(), site = null) {
    const ym = monthKey(now);
    const { from, to } = monthRange(ym);
    const ids = this.siteIds(), list = site != null ? [site] : ids;
    const rows = list.map((one) => {
      const keep = ids.length > 1 ? (id) => this.siteOf(id) === one : () => true;
      const cuts = this.state.cuts.filter((c) => c.ts >= from && c.ts < to && keep(c.deviceId));
      const wh = cuts.reduce((a, c) => a + c.savedWh, 0);
      const off = this.collect(ym, now, keep).totals.offWh; // même chiffre que le bilan du mois (horaires du site)
      return { wh, savedCost: this.cost(wh, one), cuts: cuts.length, open: cuts.filter((c) => c.open).length, off, offCost: this.cost(off, one), tariff: this.tariff(one) };
    });
    const tariffs = [...new Set(rows.map((r) => r.tariff))];
    return { month: ym, label: monthLabel(ym), site: site ?? null, savedWh: round(rows.reduce((a, r) => a + r.wh, 0), 1), savedCost: sumCost(rows.map((r) => r.savedCost)),
      cuts: rows.reduce((a, r) => a + r.cuts, 0), offWh: round(rows.reduce((a, r) => a + r.off, 0), 1), offCost: sumCost(rows.map((r) => r.offCost)),
      openCuts: rows.reduce((a, r) => a + r.open, 0), tariff: tariffs.length === 1 ? tariffs[0] : null, currency: this.config.currency || 'FCFA' };
  }

  // Console centrale : une ligne par site (chiffres envoyés par chaque site pour ce mois), cette passerelle d'abord
  sitesRows(ym, m, pw) {
    const rows = this.sitesReport(ym);
    if (!rows?.length) return null;
    const t = m.totals, site = this.siteName() || 'Site principal';
    const list = [{ name: site, here: true, month: { wh: t.wh, offWh: t.offWh, savedWh: t.savedWh, savedCost: t.savedCost, cuts: t.cuts, currency: m.currency,
      complete: m.complete, measuredDays: m.measuredDays, elapsedDays: m.elapsedDays, totalDays: m.totalDays, power: pw ? { cuts: pw.stats.cuts, cutMs: pw.stats.cutMs } : null } },
    ...rows.map((r) => ({ name: r.name, month: r.month, lastSeen: r.lastSeen }))];
    const cur = m.currency, got = list.filter((r) => r.month);
    const sum = (k) => got.reduce((a, r) => a + (r.month[k] || 0), 0);
    const costs = got.filter((r) => r.month.currency === cur && r.month.savedCost != null);
    return { list, cur, total: { sites: list.length, reported: got.length, wh: sum('wh'), offWh: sum('offWh'), savedWh: sum('savedWh'), cuts: sum('cuts'),
      savedCost: costs.length ? costs.reduce((a, r) => a + r.month.savedCost, 0) : null, costPartial: costs.length < got.length,
      powerCuts: got.reduce((a, r) => a + (r.month.power?.cuts || 0), 0), powerMs: got.reduce((a, r) => a + (r.month.power?.cutMs || 0), 0) } };
  }

  // ---------- Bilan envoyé (texte, classeur) ----------
  // Lieu du bilan : le site, ou les sites de la passerelle
  place(m) { return m.sites ? m.sites.map((x) => x.name).join(', ') : m.siteName || this.siteName() || 'Site principal'; }
  // Sites sans tarif du kWh (montants indisponibles)
  noTariff(m) { return m.sites ? m.sites.filter((x) => !x.tariff).map((x) => x.name) : m.tariff ? [] : [this.place(m)]; }
  reportMessage(ym, now = Date.now()) {
    const m = this.month(ym, now);
    const t = m.totals, site = this.place(m), cur = m.currency;
    const amount = (wh, cost) => (cost != null ? `${nf(cost, 0)} ${cur} (${kwh(wh)})` : kwh(wh));
    const title = `Bilan énergie · ${m.label}`;
    const lines = [];
    lines.push(t.cuts ? `Économisé grâce aux coupures de la plateforme : ${amount(t.savedWh, t.savedCost)}, ${t.cuts} coupure${t.cuts > 1 ? 's' : ''}`
      : 'Aucune coupure comptée ce mois-ci (scénarios, arrêt programmé, minuterie, coupure à distance hors horaires).');
    lines.push(`Consommation du mois : ${amount(t.wh, t.cost)}`);
    if (m.objective) lines.push(objectiveLine(m.objective, m.complete));
    if (t.wh > 0) lines.push(`Hors horaires d'occupation : ${amount(t.offWh, t.offCost)}, ${nf((t.offWh / t.wh) * 100, 1)} % de la consommation`);
    if (m.previous) {
      const p = m.previous, parts = [];
      if (p.whPct != null) parts.push(`consommation ${signed(p.whPct)}`);
      if (p.offPct != null) parts.push(`hors horaires ${signed(p.offPct)}`);
      if (p.savedPct != null) parts.push(`économies ${signed(p.savedPct)}`);
      if (parts.length) lines.push(`Par rapport à ${p.label} : ${parts.join(', ')}`);
    }
    const sections = [];
    // Plusieurs sites : une partie par site (chacun avec ses horaires et son tarif)
    for (const x of m.sites || []) {
      const st = x.totals, l = [];
      l.push(st.cuts ? `Économisé : ${amount(st.savedWh, st.savedCost)}, ${st.cuts} coupure${st.cuts > 1 ? 's' : ''}` : 'Aucune coupure comptée');
      l.push(`Consommation : ${amount(st.wh, st.cost)}${st.wh > 0 ? `, dont ${nf((st.offWh / st.wh) * 100, 1)} % hors horaires (${kwh(st.offWh)})` : ''}`);
      if (x.objective) l.push(objectiveLine(x.objective, m.complete));
      if (x.previous?.whPct != null) l.push(`Par rapport à ${x.previous.label} : consommation ${signed(x.previous.whPct)}`);
      if (!x.measuredDays) l.push('Aucune mesure ce mois-ci');
      sections.push([noIp(x.name), l]);
    }
    if (m.byOrigin.length) sections.push(['Économies par règle', m.byOrigin.map((o) => `${o.label} : ${amount(o.savedWh, o.savedCost)}, ${o.cuts} coupure${o.cuts > 1 ? 's' : ''}`)]);
    const top = m.devices.filter((d) => d.offWh >= 100).sort((a, b) => b.offWh - a.offWh).slice(0, 5);
    const who = (d) => (m.sites ? `${noIp(d.siteName)} · ${noIp(d.name)}` : noIp(d.name));
    if (top.length) sections.push(['À cibler : consommation hors horaires', top.map((d) => `${who(d)} : ${amount(d.offWh, d.offCost)}`)]);
    // Courant électrique (lib/courant.js) : coupures, tensions anormales, climatiseurs rallumés
    const pw = this.powerReport(m.from, m.to);
    if (pw) {
      const s = pw.stats, l = [];
      l.push(s.cuts ? `Coupures de courant : ${s.cuts}${s.partial ? ` (dont ${s.partial} partielle${s.partial > 1 ? 's' : ''})` : ''}, ${s.unknownStart ? 'au plus ' : ''}${durMs(s.cutMs)} au total, la plus longue ${durMs(s.longestMs)}` : 'Aucune coupure de courant repérée');
      if (s.low || s.high) l.push(`Tension anormale : ${[s.low && `${s.low} sous-tension${s.low > 1 ? 's' : ''}`, s.high && `${s.high} surtension${s.high > 1 ? 's' : ''}`].filter(Boolean).join(', ')}`);
      if (s.restarts) l.push(`Équipements rallumés un par un au retour du courant : ${s.restarts}`);
      sections.push(['Courant électrique', l]);
    }
    for (const r of this.meterReport(m.from, m.to)) {
      const c = r.contract, l = [];
      const part = (kwhValue, cost) => `${nf(kwhValue, 0)} kWh${cost != null ? ` (${nf(cost, 0)} ${r.currency})` : ''}`;
      l.push(`Heures de pointe (${c.peakStart} à ${c.peakEnd}) : ${part(r.peakKwh, r.peakCost)}`);
      l.push(`Hors pointe : ${part(r.offKwh, r.offCost)}`);
      if (r.cost != null) l.push(`Montant estimé : ${nf(r.cost, 0)} ${r.currency}${r.fixedCost != null ? `, dont prime fixe ${nf(r.fixedCost, 0)} ${r.currency}` : ', hors prime fixe'}`);
      if (r.maxKw != null) l.push(`Puissance maximale (moyenne sur 10 min) : ${nf(r.maxKw, 1)} kW le ${new Date(r.maxTs).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}${c.subscribedKw ? ` pour ${nf(c.subscribedKw, 1)} kW souscrits` : ''}`);
      if (r.exceed != null) l.push(r.exceed ? `Dépassements de la puissance souscrite : ${r.exceed} tranche${r.exceed > 1 ? 's' : ''} de 10 min` : 'Aucun dépassement de la puissance souscrite');
      l.push(`Mesures sur ${r.coverage} % de la période. Estimation : le compteur Senelec fait foi.`);
      sections.push([r.site ? `${noIp(r.site)} · ${noIp(r.name)}` : noIp(r.name), l]);
    }
    const all = this.sitesRows(ym, m, pw);
    if (all) {
      const money = (mo) => (mo.savedCost != null ? `${nf(mo.savedCost, 0)} ${mo.currency} (${kwh(mo.savedWh || 0)})` : kwh(mo.savedWh || 0));
      const T = all.total;
      sections.unshift([`Tous les sites (${T.sites})`, [
        `Ensemble : économisé ${T.savedCost != null ? `${nf(T.savedCost, 0)} ${all.cur}${T.costPartial ? ' au moins' : ''} (${kwh(T.savedWh)})` : kwh(T.savedWh)}, consommation ${kwh(T.wh)}${T.reported < T.sites ? `, ${T.sites - T.reported} site${T.sites - T.reported > 1 ? 's' : ''} sans chiffres` : ''}`,
        ...all.list.map((r) => (r.month ? `${noIp(r.name)}${r.here ? ' (cette passerelle)' : ''} : économisé ${money(r.month)}, consommation ${kwh(r.month.wh || 0)}${r.month.complete ? '' : ' (mois incomplet)'}`
          : `${noIp(r.name)} : aucun chiffre reçu pour ce mois`))]]);
    }
    const notes = [`Mesures : ${m.measuredDays} jour${m.measuredDays > 1 ? 's' : ''} sur ${m.complete ? m.totalDays : m.elapsedDays}${m.complete ? '' : ' (mois en cours)'}.`];
    const nt = this.noTariff(m);
    if (nt.length) notes.push(m.sites ? `Tarif du kWh non renseigné pour ${nt.map(noIp).join(', ')} : montants de l'ensemble indisponibles.` : 'Tarif du kWh non renseigné dans l’espace client : montants indisponibles.');
    notes.push('Estimation prudente : puissance mesurée avant chaque coupure × temps passé éteint hors horaires, jusqu\'au rallumage, à la reprise des horaires et 12 h au plus.');
    notes.push('Détail par équipement, par jour et par coupure dans le classeur joint.');
    const text = [title, site, '', ...lines, ...sections.flatMap(([h, l]) => ['', h, ...l.map((x) => `- ${x}`)]), '', ...notes].join('\n');
    const html = [`<b>${escHtml(title)}</b>`, `<i>${escHtml(site)}</i>`, '', ...lines.map(escHtml),
      ...sections.flatMap(([h, l]) => ['', `<b>${escHtml(h)}</b>`, ...l.map((x) => `• ${escHtml(x)}`)]), '', `<i>${escHtml(notes.join(' '))}</i>`].join('\n');
    return { month: m, subject: `[Yaxaanaal] ${title} · ${site}`.slice(0, 200), text, html: html.length > 4000 ? `${html.slice(0, 3990)}…` : html,
      file: { name: this.fileName(ym), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: this.workbook(ym, now, m, pw) },
      extra: this.safePdf(ym, now, m, pw) };
  }
  fileName(ym) { return `yaxaanaal-bilan-energie-${ym}.xlsx`; }
  // Le PDF ne doit jamais empêcher l'envoi du classeur : en cas d'erreur, il est omis et l'erreur est écrite au journal
  safePdf(ym, now, m, pw) {
    try { return [{ name: this.pdfName(ym), type: 'application/pdf', buffer: this.pdf(ym, now, m, pw) }]; }
    catch (e) { this.logEvent('economies', 'error', 'Rapport PDF non joint au bilan', e.message); return []; }
  }
  pdfName(ym) { return `yaxaanaal-bilan-energie-${ym}.pdf`; }

  // Jours du mois précédent (énergie par jour), pour la courbe cumulée et la comparaison à jours égaux
  prevDays(ym, now, site) {
    const ids = this.siteIds(), one = site ?? (ids.length > 1 ? null : ids[0]);
    const keep = one && ids.length > 1 ? (id) => this.siteOf(id) === one : () => true;
    return this.collect(shiftMonth(ym, -1), now, keep).days.map(({ ts, rec }) => {
      const v = Object.values(rec);
      return { ts, measured: v.length > 0, wh: v.reduce((a, r) => a + r.wh, 0) };
    });
  }
  // En-tête commun des rapports : nom, adresse, téléphone, logo, repères du site (site null : ensemble des sites)
  siteInfo(site) { return this.identity ? this.identity(site) : { name: this.siteName() || 'Site principal', clientId: '', address: '', phone: '', logo: null, hours: '', plan: '', price: '', counts: {} }; }
  pdf(ym, now = Date.now(), m = this.month(ym, now), pw = this.powerReport(m.from, m.to)) {
    const site = m.sites ? null : m.site;
    return rapport.buildPdf({ m, site: this.siteInfo(site), pw, meters: this.meterReport(m.from, m.to), prevDays: this.prevDays(ym, now, site), now });
  }

  workbook(ym, now = Date.now(), m = this.month(ym, now), pw = this.powerReport(m.from, m.to)) {
    const siteId = m.sites ? null : m.site, prevDays = this.prevDays(ym, now, siteId);
    const cumA = rapport.cumul(m.days), cumB = rapport.cumul(prevDays), hasPrev = cumB.some((v) => v != null);
    const t = m.totals, cur = m.currency, site = this.place(m), multi = Boolean(m.sites);
    const k = (wh) => (wh == null ? null : round(wh / 1000, 3));
    const tariffText = (x) => (x.tariff ? `tarif ${nf(x.tariff, 2)} ${cur}/kWh` : 'tarif du kWh non renseigné');
    const sub = [site, multi ? m.sites.map((x) => `${x.name} : ${tariffText(x)}`).join(', ') : tariffText(m),
      `mesures : ${m.measuredDays} jour(s) sur ${m.complete ? m.totalDays : m.elapsedDays}${m.complete ? '' : ' (mois en cours)'}`,
      `produit le ${new Date(now).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`].join(' · ');
    // Indicateurs d'un bilan (ensemble ou site)
    const indicators = (b) => {
      const bt = b.totals, p = b.previous;
      return [
        ['Économisé grâce aux coupures de la plateforme', k(bt.savedWh), bt.savedCost, `${bt.cuts} coupure(s)${bt.openCuts ? `, dont ${bt.openCuts} en cours` : ''}`],
        ...b.byOrigin.map((o) => [`   dont ${o.label.toLowerCase()}`, k(o.savedWh), o.savedCost, `${o.cuts} coupure(s)`]),
        ['Consommation du mois', k(bt.wh), bt.cost, ''],
        ...(b.objective ? [['Objectif du mois', k(b.objective.targetWh), null, `consommation à ${b.objective.pct} % de l'objectif`]] : []),
        ["   dont hors horaires d'occupation", k(bt.offWh), bt.offCost, bt.wh > 0 ? `${nf((bt.offWh / bt.wh) * 100, 1)} % de la consommation` : ''],
        ...(p ? [
          [`Mois précédent (${p.label}) : consommation`, k(p.wh), p.cost, p.whPct != null ? `évolution ${signed(p.whPct)}` : ''],
          [`Mois précédent (${p.label}) : hors horaires`, k(p.offWh), p.offCost, p.offPct != null ? `évolution ${signed(p.offPct)}` : ''],
          [`Mois précédent (${p.label}) : économisé`, k(p.savedWh), p.savedCost, p.savedPct != null ? `évolution ${signed(p.savedPct)}` : '']
        ] : [])
      ];
    };
    const bilan = indicators(m);
    if (multi) {
      bilan.push(['', null, null, ''], ...m.sites.map((x) => [`${noIp(x.name)} : consommation`, k(x.totals.wh), x.totals.cost,
        `économisé ${nf(x.totals.savedWh / 1000, 3)} kWh${x.totals.savedCost != null ? ` (${nf(x.totals.savedCost, 0)} ${cur})` : ''} · ${tariffText(x)}`]));
    }
    const indicatorCols = [{ header: 'Indicateur', width: 52 }, { header: 'Énergie (kWh)', type: 'n3', width: 16 }, { header: `Montant (${cur})`, type: 'money', width: 16 },
      { header: 'Remarque', width: 40 }];
    const siteSheets = multi ? m.parts.map((x) => ({ name: x.siteName, title: `${x.siteName} · ${m.label}`,
      subtitle: [x.siteName, tariffText(x), `mesures : ${x.measuredDays} jour(s) sur ${x.complete ? x.totalDays : x.elapsedDays}${x.complete ? '' : ' (mois en cours)'}`].join(' · '),
      columns: indicatorCols, rows: indicators(x) })) : [];
    const siteCol = multi ? [{ header: 'Site', width: 18 }] : [];
    const siteCell = (d) => (multi ? [noIp(d.siteName)] : []);
    const typeLabel = (d) => d.typeLabel || '';
    const all = this.sitesRows(ym, m, pw);
    const siteRow = (r) => {
      const mo = r.month;
      if (!mo) return [noIp(r.name), null, null, null, null, '', null, null, null, null, `aucun chiffre reçu pour ce mois${r.lastSeen ? ` (dernier contact le ${new Date(r.lastSeen).toLocaleDateString('fr-FR')})` : ''}`];
      return [noIp(r.name) + (r.here ? ' (cette passerelle)' : ''), k(mo.wh), k(mo.offWh), k(mo.savedWh), mo.savedCost, mo.currency, mo.cuts, mo.power?.cuts ?? null,
        mo.power ? round(mo.power.cutMs / 3600000, 1) : null, mo.measuredDays, mo.complete ? '' : 'mois incomplet'];
    };
    const meters = this.meterReport(m.from, m.to);
    const sheets = [
      { name: 'Bilan', title: `Bilan énergie · ${m.label}${multi ? ' · ensemble des sites' : ''}`, subtitle: sub, columns: indicatorCols, rows: bilan },
      ...siteSheets,
      ...(meters.length ? [{ name: 'Compteur général', title: `Compteur général · ${m.label}`, subtitle: `${sub} · puissance en moyenne sur 10 min · estimation, le compteur Senelec fait foi`,
        columns: [{ header: 'Compteur', width: 30 }, { header: 'Pointe (kWh)', type: 'n3', width: 15 }, { header: 'Hors pointe (kWh)', type: 'n3', width: 18 },
          { header: 'Pointe (montant)', type: 'money', width: 17 }, { header: 'Hors pointe (montant)', type: 'money', width: 21 }, { header: 'Prime fixe', type: 'money', width: 13 },
          { header: 'Montant estimé', type: 'money', width: 16 }, { header: 'Puissance max (kW)', type: 'n1', width: 19 }, { header: 'Date du maximum', type: 'date', width: 17 },
          { header: 'Puissance souscrite (kW)', type: 'n1', width: 23 }, { header: 'Dépassements', type: 'int', width: 14 }, { header: 'Mesures (%)', type: 'int', width: 13 }],
        rows: meters.map((r) => [noIp(r.site ? `${r.site} · ${r.name}` : r.name), r.peakKwh, r.offKwh, r.peakCost, r.offCost, r.fixedCost, r.cost, r.maxKw, r.maxTs,
          r.contract.subscribedKw, r.exceed, r.coverage]) }] : []),
      ...(all ? [{ name: 'Sites', title: `Tous les sites · ${m.label}`, subtitle: `${all.total.sites} sites · chiffres envoyés par chaque passerelle · produit le ${new Date(now).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`,
        columns: [{ header: 'Site', width: 34 }, { header: 'Consommation (kWh)', type: 'n3', width: 19 }, { header: 'Hors horaires (kWh)', type: 'n3', width: 19 },
          { header: 'Économisé (kWh)', type: 'n3', width: 16 }, { header: 'Économisé (montant)', type: 'money', width: 19 }, { header: 'Monnaie', width: 10 },
          { header: 'Coupures comptées', type: 'int', width: 18 }, { header: 'Coupures de courant', type: 'int', width: 19 }, { header: 'Durée des coupures (h)', type: 'n1', width: 21 },
          { header: 'Jours mesurés', type: 'int', width: 14 }, { header: 'Remarque', width: 40 }],
        rows: [...all.list.map(siteRow), ['Ensemble', k(all.total.wh), k(all.total.offWh), k(all.total.savedWh), all.total.savedCost, all.cur, all.total.cuts, all.total.powerCuts,
          round(all.total.powerMs / 3600000, 1), null, [all.total.costPartial && `montant : sites en ${all.cur} seulement`, all.total.reported < all.total.sites && `${all.total.sites - all.total.reported} site(s) sans chiffres`].filter(Boolean).join(' · ')]] }] : []),
      { name: 'Équipements', title: `Par équipement · ${m.label}`, subtitle: sub,
        columns: [...siteCol, { header: 'Équipement', width: 30 }, { header: 'Type', width: 14 }, { header: 'Pièce', width: 18 },
          { header: 'Consommation (kWh)', type: 'n3', width: 19 }, { header: `Coût (${cur})`, type: 'money', width: 13 },
          { header: 'Hors horaires (kWh)', type: 'n3', width: 19 }, { header: `Hors horaires (${cur})`, type: 'money', width: 19 },
          { header: 'Temps de marche (h)', type: 'n1', width: 19 }, { header: 'Économisé (kWh)', type: 'n3', width: 16 },
          { header: `Économisé (${cur})`, type: 'money', width: 16 }, { header: 'Coupures comptées', type: 'int', width: 18 }, { header: 'Remarque', width: 18 }],
        rows: m.devices.map((d) => [...siteCell(d), noIp(d.name), typeLabel(d), d.room, k(d.wh), d.cost, k(d.offWh), d.offCost, round(d.onMin / 60, 1), k(d.savedWh), d.savedCost, d.cuts,
          d.removed ? 'retiré depuis' : '']) },
      { name: 'Par jour', title: `Par jour · ${m.label}`, subtitle: sub,
        columns: [{ header: 'Jour', type: 'day', width: 13 }, { header: 'Consommation (kWh)', type: 'n3', width: 19 }, { header: 'Hors horaires (kWh)', type: 'n3', width: 19 },
          { header: 'Économisé (kWh)', type: 'n3', width: 16 }, { header: `Économisé (${cur})`, type: 'money', width: 16 }, { header: 'Mesures', width: 14 },
          { header: 'Cumul du mois (kWh)', type: 'n3', width: 19 }, ...(hasPrev ? [{ header: 'Cumul du mois précédent (kWh)', type: 'n3', width: 28 }] : [])],
        rows: m.days.map((d, i) => [d.ts, d.measured ? k(d.wh) : null, d.measured ? k(d.offWh) : null, k(d.savedWh), d.savedCost,
          d.measured ? (d.ts >= dayStart(now) ? 'jour en cours' : '') : 'aucune mesure', cumA[i], ...(hasPrev ? [cumB[i] ?? null] : [])]) },
      { name: 'Coupures', title: `Coupures comptées · ${m.label}`, subtitle: sub,
        columns: [{ header: 'Coupure', type: 'date', width: 17 }, ...siteCol, { header: 'Équipement', width: 30 }, { header: 'Origine', width: 30 }, { header: 'Détail', width: 30 },
          { header: 'Puissance avant (W)', type: 'n1', width: 19 }, { header: 'Éteint hors horaires (min)', type: 'int', width: 24 },
          { header: 'Économisé (kWh)', type: 'n3', width: 16 }, { header: `Économisé (${cur})`, type: 'money', width: 16 },
          { header: 'Fin du comptage', type: 'date', width: 17 }, { header: 'Raison', width: 22 }],
        rows: m.cuts.slice().reverse().map((c) => [c.ts, ...siteCell(c), noIp(c.name), c.originLabel, c.label, c.powerW, c.offMin, k(c.savedWh), c.savedCost,
          c.endTs, c.endLabel]) },
      ...(pw ? [{ name: 'Courant', title: `Courant électrique · ${m.label}`, subtitle: `${sub} · coupures repérées au redémarrage des modules`,
        columns: [{ header: 'Début', type: 'date', width: 17 }, { header: 'Fin', type: 'date', width: 17 }, { header: 'Durée (min)', type: 'n1', width: 12 },
          ...siteCol, { header: 'Événement', width: 22 }, { header: 'Équipements', width: 40 }, { header: 'Détail', width: 60 }],
        rows: pw.events.map((e) => [e.start, e.end, round(e.durationMs / 60000, 1), ...(multi ? [noIp(e.siteName || '')] : []), e.label, e.devices.map((d) => noIp(d.name)).join(', '),
          [!e.startKnown && 'passerelle arrêtée aussi : début inconnu, durée au plus',
            e.kind === 'low' && `${nf(e.minV, 0)} V au plus bas (seuil ${nf(e.limit, 0)} V)`, e.kind === 'high' && `${nf(e.maxV, 0)} V au plus haut (seuil ${nf(e.limit, 0)} V)`,
            e.kind === 'network' && 'modules injoignables sans redémarrage : pas une coupure de courant',
            ...e.restarts.map((r) => `${noIp(r.name)} ${r.label}`)].filter(Boolean).join(' · ')]) }] : []),
      { name: 'Méthode', title: 'Méthode de calcul', subtitle: sub, columns: [{ header: 'Règle', width: 130 }], rows: [
        ["Une coupure est comptée quand la plateforme éteint un équipement : scénario, planning de la semaine, arrêt quotidien programmé ou minuterie (à toute heure), ou commande à distance faite hors horaires d'occupation."],
        ["L'interrupteur mural, l'application du fabricant et les programmations faites dans le module ne sont jamais comptés."],
        ["Puissance de référence : moyenne mesurée sur les 30 minutes qui précèdent la coupure, à partir du moment où l'équipement était en marche (dernier relevé à défaut). En dessous du seuil de marche, rien n'est compté."],
        ["Énergie évitée = puissance de référence × temps passé éteint hors horaires d'occupation, jusqu'au premier de ces moments : rallumage, reprise des horaires, 12 h après la coupure."],
        ["Quand le module ne répond plus ou que la passerelle est arrêtée, ce temps n'est pas compté. L'économie est rattachée au jour de la coupure."],
        [multi ? "Hors horaires : en dehors des jours et heures d'occupation du site de chaque équipement, réglés dans l’espace client (Domotique → Horaires et plannings)."
          : "Hors horaires : en dehors des jours et heures d'occupation réglés dans l’espace client (Domotique → Horaires et plannings)."],
        [multi ? `Montants : énergie × tarif du kWh du site de chaque équipement (${m.sites.map((x) => `${x.name} : ${x.tariff ? `${nf(x.tariff, 2)} ${cur}/kWh` : 'non renseigné'}`).join(', ')}), arrondis au ${cur} près ; ensemble donné seulement si chaque site a un tarif.`
          : m.tariff ? `Montants : énergie × tarif du kWh réglé dans l’espace client (${nf(m.tariff, 2)} ${cur}/kWh), arrondis au ${cur} près.` : 'Montants : tarif du kWh non renseigné dans l’espace client.'],
        ...(this.sites ? this.siteIds().filter((id) => (!m.site || id === m.site) && this.sites.tariffInfo(id)).map((id) =>
          [`Prix du kWh de ${this.siteLabel(id)} d'après l'abonnement Senelec : ${this.sites.tariffInfo(id).text}. Un prix moyen est appliqué à toute l'énergie, sans détail heure par heure.`]) : []),
        ['Consommation : compteur de chaque module, relevé toutes les 10 s et regroupé par tranches de 5 min ; un jour sans aucune mesure est marqué « aucune mesure ».']
      ] }
    ];
    const nameCol = siteCol.length;
    const cover = rapport.coverSheet({ m, site: this.siteInfo(siteId), pw, meters, prevDays, now, daySheet: { name: 'Par jour', cols: { cum: 6, prevCum: hasPrev ? 7 : null } },
      deviceSheet: 'Équipements', deviceNameCol: nameCol, deviceCols: { wh: nameCol + 3, off: nameCol + 5 } });
    return buildWorkbook([cover, ...sheets]);
  }

  // ---------- Envoi du bilan ----------
  reportStatus(now = Date.now()) {
    return { recipients: this.reportRecipients(), last: this.state.report.last || null, lastAuto: this.state.report.lastAuto || null,
      next: this.nextAuto(now) };
  }
  nextAuto(now = Date.now()) {
    const d = new Date(now);
    const thisMonth = new Date(d.getFullYear(), d.getMonth(), 1, REPORT_HOUR).getTime();
    const due = shiftMonth(monthKey(now), -1);
    return now < thisMonth || this.state.report.lastAuto !== due ? Math.max(thisMonth, now) : new Date(d.getFullYear(), d.getMonth() + 1, 1, REPORT_HOUR).getTime();
  }
  async send(ym, { auto = false, by = '' } = {}) {
    if (!this.sendReport) throw httpError(503, 'Envoi indisponible');
    if (!auto && !this.reportRecipients()) throw httpError(400, "Aucun destinataire ne reçoit le bilan : cochez « Bilan mensuel » sur un destinataire dans Alertes → Destinataires");
    const msg = this.reportMessage(ym);
    const r = await this.sendReport(msg);
    const last = { month: ym, at: Date.now(), auto, recipients: r.recipients, sent: r.sent, failed: r.failed, disabled: Boolean(r.disabled) };
    this.state.report.last = last;
    this.persist();
    const what = `${monthLabel(ym)} · ${r.sent} destinataire${r.sent > 1 ? 's' : ''}${r.failed ? `, ${r.failed} en échec` : ''}`;
    if (r.disabled) this.logEvent('economies', 'admin', 'Bilan mensuel non envoyé', `${monthLabel(ym)} · envoi des alertes désactivé`, by);
    else if (r.recipients) this.logEvent('economies', 'admin', auto ? 'Bilan mensuel envoyé' : 'Bilan mensuel envoyé à la demande', what, by);
    return last;
  }
  // Le 1er du mois à 8 h (ou au premier démarrage qui suit) : bilan du mois écoulé, une seule fois
  async autoReport(now = Date.now()) {
    const d = new Date(now);
    if (now < new Date(d.getFullYear(), d.getMonth(), 1, REPORT_HOUR).getTime() || this.sending) return;
    const due = shiftMonth(monthKey(now), -1);
    if (this.state.report.lastAuto === due) return;
    this.state.report.lastAuto = due; // une seule tentative par mois, même en cas d'échec (nouvel essai propre à chaque destinataire)
    this.persist();
    const c = this.collect(due, now);
    if (!this.reportRecipients() || (!c.measuredDays && !c.cuts.length && !this.sitesReport(due)?.some((r) => r.month))) return;
    this.sending = true;
    try { await this.send(due, { auto: true }); }
    catch (e) { this.logEvent('economies', 'admin', 'Bilan mensuel non envoyé', `${monthLabel(due)} · ${e.message}`); }
    finally { this.sending = false; }
  }
}

module.exports = { Economies, ORIGIN_LABEL, END_LABEL, monthKey, monthLabel, dayKey };
