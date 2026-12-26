'use strict';
// Délestage : quand la puissance appelée d'un compteur général approche la puissance souscrite, la passerelle coupe
// des équipements désignés, un à la fois, par priorité, puis les rallume quand la puissance redescend.
// Trois modes par compteur : désactivé, simulation (décisions notées, aucune commande), actif.
// Règles fixes : une mesure absente ou ancienne ne décide jamais, 3 coupures par heure au plus, 60 min au plus par équipement,
// un rallumage fait à la main est respecté 30 min. Les coupures ne sont pas comptées dans les économies (origine « shed »).
const depot = require('../../../core/repository/stockage');

const TICK_MS = 15000;
const MODES = ['off', 'sim', 'on'];
const DEFAULTS = { mode: 'sim', startPct: 95, backPct: 80, holdMin: 2, pauseSec: 60 };
const MAX_CUTS_PER_HOUR = 3;
const MAX_SHED_MS = 60 * 60000;
const MANUAL_MS = 30 * 60000;
const COOLDOWN_MS = 30 * 60000;   // après un rallumage forcé au bout de 60 min
const KEEP = 30;                  // décisions gardées par compteur
const DEFAULT_ON_W = 3;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const nf = (x, d = 1) => Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d });
const noIp = (s) => String(s || '').replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, '');

function settings(raw) { return { ...DEFAULTS, ...(raw || {}) }; }
// Compteur lu par le service en ligne de son fabricant : ses mesures arrivent 5 à 40 min après coup, elles ne peuvent décider d'une coupure
const DELAYED = 'Ce compteur est lu par Internet, avec 5 à 40 minutes de retard : le délestage demande un compteur interrogé en direct';

// Réglages reçus : seuls les champs connus, dans leurs bornes
function checkSettings(body, current = DEFAULTS) {
  const out = { ...DEFAULTS, ...current };
  const num = (k, min, max, msg) => {
    if (!(k in body)) return;
    const v = Number(String(body[k]).replace(',', '.'));
    if (!Number.isFinite(v) || v < min || v > max) throw httpError(400, msg);
    out[k] = v;
  };
  if ('mode' in body) {
    if (!MODES.includes(body.mode)) throw httpError(400, 'Mode de délestage inconnu (off, sim ou on)');
    out.mode = body.mode;
  }
  num('startPct', 60, 100, 'Seuil de coupure invalide (60 à 100 %)');
  num('backPct', 30, 99, 'Seuil de retour invalide (30 à 99 %)');
  num('holdMin', 1, 30, 'Maintien invalide (1 à 30 min)');
  num('pauseSec', 15, 600, 'Pause invalide (15 à 600 s)');
  if (out.backPct >= out.startPct) throw httpError(400, 'Le seuil de retour doit rester sous le seuil de coupure');
  return out;
}

// Priorité d'un équipement délestable : 1 (coupé d'abord) à 3 ; null s'il n'est pas délestable
function priorityOf(cfg) {
  const p = cfg?.shed?.priority;
  return Number.isInteger(p) && p >= 1 && p <= 3 ? p : null;
}
function checkShed(value) {
  if (value === null || value === false) return null;
  const p = Number(value?.priority);
  if (!Number.isInteger(p) || p < 1 || p > 3) throw httpError(400, 'Priorité de délestage invalide (1 à 3)');
  return { priority: p };
}

class Shedder {
  // devices() : Map de la passerelle ; meters : Meters ; sites : LocalSites ; switchDevice(dev, on, label, origin) ;
  // notify(message) : message groupé aux destinataires ; hasRelay(dev)
  constructor({ file, devices, meters, sites, hasRelay, switchDevice, logEvent = () => {}, notify = () => 0, save = () => {} }) {
    Object.assign(this, { file, devices, meters, sites, hasRelay, switchDevice, logEvent, notify, save });
    this.state = { shed: {}, manual: {}, decisions: {} };   // shed : équipement → { meter, at, priority, powerW, cut (heure de la coupure) }
    this.run = new Map();                                    // compteur → { aboveSince, belowSince, lastAction, cuts: [heures], sim: { équipement → { at, priority, powerW } } }
    this.busy = false;
    this.load();
  }
  load() {
    try {
      const s = JSON.parse(depot.lire(this.file, 'utf8'));
      this.state = { shed: s.shed || {}, manual: s.manual || {}, decisions: s.decisions || {} };
    } catch { /* premier démarrage */ }
  }
  persist() { try { depot.ecrire(this.file, JSON.stringify(this.state)); } catch { /* disque plein ou lecture seule */ } }
  start() { this.timer = setInterval(() => this.tick().catch((e) => console.error(`Délestage : ${e.message}`)), TICK_MS); this.timer.unref?.(); }

  rt(id) {
    if (!this.run.has(id)) this.run.set(id, { aboveSince: null, belowSince: null, lastAction: 0, cuts: [], sim: {}, reliefs: {} });
    return this.run.get(id);
  }
  delayed(meterId) { return Boolean(this.meters.get(meterId).client?.delayed); }
  settings(meterId) { return { ...settings(this.meters.cfg(meterId).shed), ...(this.delayed(meterId) ? { mode: 'off' } : {}) }; }

  // Réglage d'un compteur (gestionnaire). Quitter le mode actif rallume ce que le délestage a coupé.
  async setSettings(meterId, body, by) {
    const cfg = this.meters.cfg(meterId), cur = settings(cfg.shed);
    const next = checkSettings(body || {}, cur);
    if (this.delayed(meterId)) throw httpError(409, DELAYED);
    cfg.shed = next;
    this.rt(meterId).sim = {};
    this.save();
    if (next.mode !== cur.mode) this.logEvent(meterId, 'settings', `${cfg.name} : délestage en mode ${LABEL_MODE[next.mode]}`, '', by);
    else this.logEvent(meterId, 'settings', `${cfg.name} : réglages du délestage modifiés`, '', by);
    if (cur.mode === 'on' && next.mode !== 'on') await this.releaseAll(meterId, 'mode changé');
    return next;
  }

  // Équipements du site du compteur désignés délestables
  candidates(m) {
    const site = this.sites.of(m.cfg), out = [];
    for (const dev of this.devices().values()) {
      const p = priorityOf(dev.cfg);
      if (p == null || dev.cfg.guard || !this.hasRelay(dev) || this.sites.of(dev.cfg) !== site) continue;
      out.push({ dev, priority: p });
    }
    return out;
  }
  powerOf(dev) { return Number(dev.status?.apower) || 0; }
  running(dev) { return Boolean(dev.online && dev.status?.output && this.powerOf(dev) >= (dev.cfg.onThresholdW ?? DEFAULT_ON_W)); }

  async tick(now = Date.now()) {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const cfg of this.meters.list()) {
        const m = this.meters.get(cfg.id);
        try { await this.step(m, now); } catch (e) { this.logEvent(cfg.id, 'error', `${cfg.name} : délestage interrompu`, noIp(e.message)); }
      }
      this.prune(now);
    } finally { this.busy = false; }
  }

  prune(now) {
    let dirty = false;
    for (const [k, until] of Object.entries(this.state.manual)) if (until <= now) { delete this.state.manual[k]; dirty = true; }
    if (dirty) this.persist();
  }

  // Une décision au plus par compteur et par passage
  async step(m, now) {
    const id = m.cfg.id, set = this.settings(id), c = this.meters.contract(m), r = this.rt(id);
    r.cuts = r.cuts.filter((t) => now - t < 3600000);
    const mine = Object.entries(this.state.shed).filter(([, s]) => s.meter === id);
    if (set.mode === 'off') { if (mine.length) await this.releaseAll(id, 'délestage désactivé'); r.aboveSince = r.belowSince = null; return; }
    const real = set.mode === 'on';
    if (real) this.noteManual(id, now);
    const kwRaw = this.meters.recentKw(m, now);
    // Une mesure absente ou ancienne ne décide jamais : les compteurs de durée repartent de zéro
    if (!c.subscribedKw || kwRaw == null) { r.aboveSince = r.belowSince = null; return; }
    const virtual = real ? 0 : Object.values(r.sim).reduce((a, s) => a + s.powerW, 0) / 1000;
    const kw = Math.max(0, kwRaw - virtual), pct = (kw / c.subscribedKw) * 100;
    if (pct >= set.startPct) { r.aboveSince = r.aboveSince ?? now; r.belowSince = null; }
    else if (pct <= set.backPct) { r.belowSince = r.belowSince ?? now; r.aboveSince = null; }
    else { r.aboveSince = r.belowSince = null; }
    const held = (t) => t != null && now - t >= set.holdMin * 60000, waited = now - r.lastAction >= set.pauseSec * 1000;
    const list = real ? mine.map(([devId, s]) => ({ devId, ...s })) : Object.entries(r.sim).map(([devId, s]) => ({ devId, ...s }));
    // 60 min au plus coupé : rallumage forcé, quel que soit le niveau
    for (const s of list) if (now - s.at >= MAX_SHED_MS) { await this.relight(m, s, kw, pct, real, now, 'durée maximale de 60 min'); return; }
    if (held(r.aboveSince) && waited) {
      if (r.cuts.length >= MAX_CUTS_PER_HOUR) return;
      const done = new Set(list.map((s) => s.devId));
      const pick = this.candidates(m)
        .filter(({ dev, priority }) => !done.has(dev.cfg.id) && this.running(dev) && !(this.state.manual[dev.cfg.id] > now) && !(r.reliefs[dev.cfg.id] > now) && priority)
        .sort((a, b) => a.priority - b.priority || this.powerOf(b.dev) - this.powerOf(a.dev))[0];
      if (pick) await this.cut(m, pick, kw, pct, real, now, c.subscribedKw);
      return;
    }
    if (held(r.belowSince) && waited && list.length) {
      // le dernier coupé revient d'abord, sauf si son retour ramènerait au-dessus du seuil de coupure
      const last = list.sort((a, b) => b.at - a.at)[0];
      if (((kw + last.powerW / 1000) / c.subscribedKw) * 100 < set.startPct) await this.relight(m, last, kw, pct, real, now, 'puissance redescendue');
    }
  }

  decide(meterId, entry) {
    const list = this.state.decisions[meterId] = [...(this.state.decisions[meterId] || []), entry].slice(-KEEP);
    this.persist();
    return list;
  }

  async cut(m, { dev, priority }, kw, pct, real, now, subscribedKw) {
    const id = m.cfg.id, r = this.rt(id), powerW = Math.round(this.powerOf(dev));
    const why = `${nf(kw)} kW appelés pour ${nf(subscribedKw)} kW souscrits (${Math.round(pct)} %)`;
    if (real) {
      try { await this.switchDevice(dev, false, `délestage : ${nf(kw)} kW appelés`, 'shed'); } catch (e) {
        r.lastAction = now;   // pas de nouvel essai avant la pause
        this.logEvent(dev.cfg.id, 'error', `${dev.cfg.name} : délestage impossible`, noIp(e.message));
        return;
      }
      this.state.shed[dev.cfg.id] = { meter: id, at: now, priority, powerW };
    } else r.sim[dev.cfg.id] = { at: now, priority, powerW };
    r.lastAction = now; r.cuts.push(now); r.aboveSince = null;
    this.decide(id, { ts: now, kind: 'cut', sim: !real, deviceId: dev.cfg.id, name: dev.cfg.name, kw: Math.round(kw * 10) / 10, pct: Math.round(pct), powerW });
    this.logEvent(dev.cfg.id, 'shed', real ? `${dev.cfg.name} coupé par le délestage` : `Simulation : le délestage aurait coupé ${dev.cfg.name}`, why);
    if (real) this.notify({ title: `Délestage : ${dev.cfg.name} coupé`, text: `${why}. L'équipement est rallumé quand la puissance redescend, au plus tard dans 60 min.`, level: 'warning', module: 'energie', siteId: this.sites.of(m.cfg) });
  }

  async relight(m, s, kw, pct, real, now, reason) {
    const id = m.cfg.id, r = this.rt(id), dev = this.devices().get(s.devId);
    if (real) {
      if (!dev) { delete this.state.shed[s.devId]; this.persist(); return; }
      if (!dev.online) return;   // rallumé dès qu'il redevient joignable
      try { if (!dev.status?.output) await this.switchDevice(dev, true, `délestage terminé : ${reason}`, 'shed'); } catch (e) {
        r.lastAction = now;
        this.logEvent(dev.cfg.id, 'error', `${dev.cfg.name} : rallumage après délestage impossible`, noIp(e.message));
        return;
      }
      delete this.state.shed[s.devId];
    } else delete r.sim[s.devId];
    r.lastAction = now; r.belowSince = null;
    const name = dev?.cfg.name || s.devId;
    if (reason.startsWith('durée')) r.reliefs[s.devId] = now + COOLDOWN_MS;
    this.decide(id, { ts: now, kind: 'on', sim: !real, deviceId: s.devId, name, kw: Math.round(kw * 10) / 10, pct: Math.round(pct), reason });
    this.logEvent(s.devId, 'shed', real ? `${name} rallumé après le délestage` : `Simulation : le délestage aurait rallumé ${name}`, reason);
    if (real) this.notify({ title: `Délestage terminé : ${name} rallumé`, text: `Motif : ${reason}.`, level: 'info', module: 'energie', siteId: this.sites.of(m.cfg) });
  }

  // Un équipement coupé par le délestage qui est de nouveau allumé : quelqu'un l'a rallumé, on respecte ce choix 30 min
  noteManual(meterId, now) {
    for (const [devId, s] of Object.entries(this.state.shed)) {
      if (s.meter !== meterId) continue;
      const dev = this.devices().get(devId);
      if (!dev) { delete this.state.shed[devId]; this.persist(); continue; }
      if (dev.online && dev.status?.output && now - s.at > 20000) {
        delete this.state.shed[devId];
        this.state.manual[devId] = now + MANUAL_MS;
        this.persist();
        this.logEvent(devId, 'shed', `${dev.cfg.name} rallumé à la main pendant le délestage`, 'Le délestage ne le recoupe pas avant 30 min');
      }
    }
  }

  // Rallume tout ce que le délestage a coupé (mode quitté, compteur retiré)
  async releaseAll(meterId, reason) {
    const out = [];
    for (const [devId, s] of Object.entries(this.state.shed)) {
      if (s.meter !== meterId) continue;
      const dev = this.devices().get(devId);
      try { if (dev && dev.online && !dev.status?.output) await this.switchDevice(dev, true, `délestage terminé : ${reason}`, 'shed'); } catch (e) { this.logEvent(devId, 'error', `${dev?.cfg.name || devId} : rallumage après délestage impossible`, noIp(e.message)); continue; }
      delete this.state.shed[devId]; out.push(dev?.cfg.name || devId);
    }
    this.persist();
    if (out.length) this.logEvent(meterId, 'shed', `Délestage terminé : ${out.length} équipement${out.length > 1 ? 's' : ''} rallumé${out.length > 1 ? 's' : ''}`, reason);
    return out;
  }

  forgetMeter(meterId) {
    for (const [k, s] of Object.entries(this.state.shed)) if (s.meter === meterId) delete this.state.shed[k];
    delete this.state.decisions[meterId];
    this.run.delete(meterId);
    this.persist();
  }

  // Vue d'un compteur pour le back-office
  view(meterId, now = Date.now()) {
    const m = this.meters.get(meterId), set = this.settings(meterId), c = this.meters.contract(m), r = this.rt(meterId);
    const shedNow = set.mode === 'on' ? this.state.shed : Object.fromEntries(Object.entries(r.sim).map(([k, s]) => [k, { ...s, meter: meterId }]));
    const items = this.candidates(m).map(({ dev, priority }) => {
      const last = [...(this.state.decisions[meterId] || [])].reverse().find((d) => d.deviceId === dev.cfg.id && d.kind === 'cut');
      const s = shedNow[dev.cfg.id];
      return { id: dev.cfg.id, name: dev.cfg.name, building: dev.cfg.building || '', room: dev.cfg.room || '', priority, powerW: Math.round(this.powerOf(dev)), online: Boolean(dev.online),
        lastCut: last?.ts || null, shed: Boolean(s && s.meter === meterId), manualUntil: this.state.manual[dev.cfg.id] > now ? this.state.manual[dev.cfg.id] : null };
    }).sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name, 'fr'));
    const limit = c.subscribedKw ? Math.round(c.subscribedKw * set.startPct) / 100 : null, back = c.subscribedKw ? Math.round(c.subscribedKw * set.backPct) / 100 : null;
    return { ...set, ...(this.delayed(meterId) ? { unavailable: DELAYED } : {}), subscribedKw: c.subscribedKw ?? null, startKw: limit, backKw: back, items, shedCount: items.filter((x) => x.shed).length,
      decisions: [...(this.state.decisions[meterId] || [])].reverse().slice(0, 10),
      limits: { cutsPerHour: MAX_CUTS_PER_HOUR, maxShedMin: MAX_SHED_MS / 60000, manualMin: MANUAL_MS / 60000 } };
  }

  // Nombre d'équipements coupés en ce moment (pastille de la supervision)
  activeCount(meterId) { return Object.values(this.state.shed).filter((s) => s.meter === meterId).length; }
}

const LABEL_MODE = { off: 'désactivé', sim: 'simulation', on: 'actif' };

module.exports = { Shedder, settings, checkSettings, checkShed, priorityOf, DEFAULTS, MODES };
