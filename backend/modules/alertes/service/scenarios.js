'use strict';
// Scénarios entre modules : « quand … alors … », exécutés par la passerelle elle-même.
//
// Déclencheurs :
//   armed / disarmed / intrusion  centrales d'alarme (une centrale ou toutes, une partition, n'importe laquelle, ou toutes)
//   forced                        porte forcée (contrôle d'accès)
//   last-passage                  aucun passage depuis N min, hors horaires (le dernier parti)
//   offhours-on                   équipement en marche hors horaires depuis N min (il est alors éteint)
//   time                          à une heure donnée, les jours choisis
//   motion / still                capteur de mouvement : mouvement détecté ; plus de mouvement depuis N min (5 à 240)
//   temp / hum / lux (-high, -low) capteur de température, d'humidité ou de luminosité : au-dessus ou en dessous d'un
//                                 seuil, depuis 0 à 30 min
// Actions : éteindre ou allumer des équipements (par type et un par un), envoyer l'image de caméras choisies aux
// destinataires des alertes (Telegram, e-mail).
// Garde-fous :
// - pas d'enchaînement : une action ne déclenche jamais un autre scénario (les déclencheurs sont l'alarme, le contrôle
//   d'accès et le temps, jamais un changement de relais) ;
// - un scénario ne se relance pas dans la minute (armement de plusieurs partitions à la fois) ;
// - un équipement en échec (injoignable) reçoit un seul nouvel essai, une minute plus tard ;
// - un module de mesure seule (sans relais) n'est jamais commandé ;
// - un capteur muet, retiré ou dont le module est injoignable ne déclenche rien, et « plus de mouvement » se compte
//   depuis la fin d'un mouvement vue par la passerelle, jamais depuis un silence ou le démarrage ;
// - une mesure se déclenche une fois au franchissement du seuil, puis de nouveau après un retour de la marge (0,5 °C,
//   2 points d'humidité, 10 % du seuil en lux, 5 lux au moins) ;
// - une heure donnée part une seule fois par jour choisi : le passage est noté sur le disque avant la commande, donc jamais
//   refait après une relance ; passerelle arrêtée à l'heure dite, 5 min de rattrapage au plus ; jamais au moment de
//   l'enregistrement quand l'heure est déjà passée ;
// - les images ne contiennent que ce que voient les caméras : aucun nom de personne ni adresse IP dans les messages.
const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const crypto = require('crypto');

const KINDS = {
  armed: "Alarme armée",
  disarmed: "Alarme désarmée",
  intrusion: 'Intrusion (alarme déclenchée)',
  forced: 'Porte forcée',
  'last-passage': 'Dernier passage hors horaires',
  'offhours-on': 'Équipement en marche hors horaires',
  time: 'À une heure donnée',
  motion: 'Mouvement détecté (capteur)',
  still: 'Plus de mouvement (capteur)',
  'temp-high': 'Température au-dessus d\'un seuil (capteur)',
  'temp-low': 'Température en dessous d\'un seuil (capteur)',
  'hum-high': 'Humidité au-dessus d\'un seuil (capteur)',
  'hum-low': 'Humidité en dessous d\'un seuil (capteur)',
  'lux-high': 'Luminosité au-dessus d\'un seuil (capteur)',
  'lux-low': 'Luminosité en dessous d\'un seuil (capteur)'
};
// Mesures à seuil : valeur lue dans le capteur, unité, bornes du seuil, sorte de capteur qui la fournit, marge de réarmement
const LEVEL = {
  temperature: { unit: '°C', min: -20, max: 80, need: 'climate', hyst: () => 0.5, phrase: 'la température', all: 'tous les capteurs de température', no: 'Ce capteur ne mesure pas la température' },
  humidity: { unit: '%', min: 0, max: 100, need: 'climate', hyst: () => 2, phrase: "l'humidité", all: "tous les capteurs d'humidité", no: "Ce capteur ne mesure pas l'humidité" },
  illuminance: { unit: 'lux', min: 0, max: 100000, need: 'motion', hyst: (th) => Math.max(5, th * 0.1), phrase: 'la luminosité', all: 'tous les capteurs de luminosité', no: 'Ce capteur ne mesure pas la luminosité' }
};
const LEVELS = {};
for (const [prefix, value] of [['temp', 'temperature'], ['hum', 'humidity'], ['lux', 'illuminance']]) {
  LEVELS[`${prefix}-high`] = { value, high: true, ...LEVEL[value] };
  LEVELS[`${prefix}-low`] = { value, high: false, ...LEVEL[value] };
}
const SENSOR_KINDS = new Set(['motion', 'still', ...Object.keys(LEVELS)]);
const SENSOR_NEED = { motion: 'motion', still: 'motion', ...Object.fromEntries(Object.entries(LEVELS).map(([k, l]) => [k, l.need])) };
const fnum = (n) => String(n).replace('.', ',');
const ALARM_KINDS = new Set(['armed', 'disarmed', 'intrusion']);
const PHOTO_KINDS = new Set(['armed', 'disarmed', 'intrusion', 'forced', 'motion', ...Object.keys(LEVELS)]);
const TIMED_KINDS = new Set(['last-passage', 'offhours-on']);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const CATCHUP_MS = 5 * 60000, DAY_MS = 86400000;
const CLOCK_MIN = Date.UTC(2026, 0, 1); // avant : horloge du boîtier pas encore réglée (sans pile, au démarrage)
const MODE_LABEL = { away: 'totale', stay: 'partielle', any: '' };
// Types d'équipements dans une phrase (« éteindre les climatiseurs (2), l'éclairage (3) »)
const TYPE_PHRASE = { light: "l'éclairage", ac: 'les climatiseurs', outlet: 'les prises', heater: 'les chauffe-eau', pump: 'les pompes', other: 'les autres équipements' };
const REFIRE_MS = 60000;
const RETRY_MS = 60000;
const TICK_MS = 15000;
const MAX_CAMERAS = 6;
const SNAPSHOT_TIMEOUT_MS = 8000;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const plural = (n, s, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'camera';
const armedAs = (arming, mode) => (mode === 'stay' ? arming === 'stay' : mode === 'away' ? arming === 'away' || arming === 'vacation'
  : ['away', 'stay', 'vacation'].includes(arming));
// Dernier passage de l'heure choisie, aujourd'hui ou la veille (juste après minuit) ; null si ce jour-là n'est pas choisi
function lastSlot(w, now) {
  const [h, m] = w.at.split(':').map(Number), d = new Date(now);
  for (const back of [0, 1]) {
    const slot = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, h, m);
    if (slot.getTime() <= now) return !w.days?.length || w.days.includes(slot.getDay()) ? slot.getTime() : null;
  }
  return null;
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('délai dépassé')), ms).unref?.())]);

class ScenarioEngine {
  // devices() / cameras() : Map de la passerelle ; switchDevice(dev, on, label) ; snapshot(cam) → { buffer, type } ;
  // alarms() : [{ id, name, subsystems: [{ id, name }] }] ; terminals() : [{ id, name }] ; notifier : envoi des images
  constructor({ config, save, logEvent, stateFile, isOffHours, offHoursFor = null, devices, hasRelay, switchDevice, cameras, snapshot, notifier,
    alarms, terminals, typeLabels, sensors = () => null, siteOf = () => undefined }) {
    this.offHoursFor = offHoursFor || ((dev, ts) => isOffHours(ts, dev.cfg.id)); // équipement à horaires propres : les siens
    Object.assign(this, { config, save, logEvent, stateFile, isOffHours, devices, hasRelay, switchDevice, cameras, snapshot, notifier,
      alarms, terminals, typeLabels, sensors, siteOf });
    config.scenarios = Array.isArray(config.scenarios) ? config.scenarios : [];
    this.rt = new Map();  // scénario → { lastFire, runs: Map(équipement → en marche depuis), lastPassage, firedFor }
    this.last = {};       // scénario → { at, reason, result, ok } (gardé sur disque)
    this.times = {};      // déclencheur horaire → heures passées déjà traitées jusqu'à cet instant (gardé sur disque)
    try { const s = JSON.parse(depot.lire(stateFile, 'utf8')); this.last = s.last || {}; this.times = s.times || {}; } catch { /* premier démarrage */ }
  }
  get list() { return this.config.scenarios; }
  start() {
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref?.();
  }
  state(sc) {
    let s = this.rt.get(sc.id);
    if (!s) { s = { since: Date.now(), lastFire: 0, runs: new Map(), lastPassage: 0, firedFor: 0 }; this.rt.set(sc.id, s); }
    return s;
  }
  persist() { try { depot.ecrire(this.stateFile, JSON.stringify({ last: this.last, times: this.times })); } catch { /* disque plein */ } }

  // ---------- Déclencheurs ----------
  // ev : { type: armed|disarmed|intrusion, alarmId, alarmName, subsystem, subsystemName, mode, subsystems: [{ id, arming }] }
  onAlarm(ev) {
    const now = Date.now();
    for (const sc of this.list) {
      if (sc.enabled === false || !this.matchesAlarm(sc, ev)) continue;
      if (sc.offHoursOnly && !this.isOffHours(now, ev.alarmId)) continue; // horaires du site de la centrale
      const where = `${ev.alarmName}${sc.when.subsystem === 'all' ? '' : ` · ${ev.subsystemName}`}`;
      const reason = ev.type === 'armed' ? `Alarme armée${MODE_LABEL[ev.mode === 'vacation' ? 'away' : ev.mode] ? ` (${MODE_LABEL[ev.mode === 'vacation' ? 'away' : ev.mode]})` : ''} : ${where}`
        : ev.type === 'disarmed' ? `Alarme désarmée : ${where}` : `ALARME : ${ev.alarmName} · ${ev.subsystemName}`;
      this.fire(sc, { reason, module: 'alarme', level: ev.type === 'intrusion' ? 'critical' : 'warning' });
    }
  }
  matchesAlarm(sc, ev) {
    const w = sc.when;
    if (w.kind !== ev.type || (w.alarm && w.alarm !== ev.alarmId)) return false;
    if (w.subsystem === 'all') { // toutes les partitions de la centrale : quand la dernière est armée (ou désarmée)
      if (ev.type === 'armed') return ev.subsystems.every((s) => armedAs(s.arming, w.mode));
      if (ev.type === 'disarmed') return ev.subsystems.every((s) => s.arming === 'disarm');
      return true;
    }
    if (w.subsystem !== '' && w.subsystem != null && Number(w.subsystem) !== ev.subsystem) return false;
    return ev.type !== 'armed' || armedAs(ev.mode, w.mode);
  }
  // Événement du contrôle d'accès (journal des passages) : t = { id, name }, e = passage ou événement de porte
  onAccess(t, e) {
    const now = Date.now();
    if (!e || now - (e.ts || 0) > 30 * 60000) return; // rattrapage d'anciens événements : ignoré
    const forced = e.kind === 'door' && e.code === 'forced';
    const passage = (e.kind === 'access' && e.granted === true) || e.kind === 'remote' || (e.kind === 'door' && e.code === 'button');
    for (const sc of this.list) {
      if (sc.enabled === false) continue;
      const w = sc.when, mine = !w.terminals?.length || w.terminals.includes(t.id);
      if (!mine) continue;
      if (forced && w.kind === 'forced' && (!sc.offHoursOnly || this.isOffHours(now, t.id))) {
        this.fire(sc, { reason: `Porte forcée : ${t.name}`, module: 'acces', level: 'critical' });
      }
      if (passage && w.kind === 'last-passage') Object.assign(this.state(sc), { lastPassage: now, lastTerminal: t.id }); // heure de réception : horloge du terminal ignorée
    }
  }
  // Capteur : appelé à chaque lecture du capteur (capteurs.js) et par tick() pour les durées
  onSensor(c, now = Date.now()) {
    const v = this.sensors()?.view(c, now);
    if (v) for (const sc of this.list) this.sensorStep(sc, v, now);
  }
  sensorStep(sc, v, now) {
    const w = sc.when;
    if (sc.enabled === false || !SENSOR_KINDS.has(w.kind) || (w.sensor && w.sensor !== v.id) || v.kind !== SENSOR_NEED[w.kind]) return;
    const st = this.state(sc);
    st.sens = st.sens || new Map();
    let s = st.sens.get(v.id);
    if (!s) { s = { first: true }; st.sens.set(v.id, s); }
    const first = s.first;
    s.first = false;
    const where = `${v.name}${v.room ? ` (${v.room})` : ''}`;
    const hours = () => !sc.offHoursOnly || this.isOffHours(now, v.id);
    if (v.state !== 'ok') { s.since = null; return; }  // muet, retiré, module injoignable : aucune décision
    if (w.kind === 'motion') {
      if (v.motion !== true || !v.motionAt || v.motionAt === s.seen) return;
      s.seen = v.motionAt;
      if (v.motionAt < st.since || now - v.motionAt > 120000 || !hours()) return;
      this.fire(sc, { reason: `Mouvement détecté : ${where}`, module: 'energie', level: 'warning' });
    } else if (w.kind === 'still') {
      const ms = (w.minutes || 15) * 60000;
      if (v.motion !== false || !v.quietSince || s.firedFor === v.quietSince || now - v.quietSince < ms) return;
      if (v.quietSince + ms < st.since || !hours()) { s.firedFor = v.quietSince; return; } // pas de rattrapage, hors horaires : pas cette fois
      if (this.fire(sc, { reason: `Plus de mouvement depuis ${w.minutes || 15} min : ${where}`, module: 'energie', level: 'info' })) s.firedFor = v.quietSince;
    } else {
      const L = LEVELS[w.kind], t = v.values?.[L.value], hi = L.high, marge = L.hyst(w.threshold);
      if (t == null) { s.since = null; return; }
      const over = hi ? t > w.threshold : t < w.threshold, back = hi ? t <= w.threshold - marge : t >= w.threshold + marge;
      if (over) {
        if (first) s.fired = true;                        // déjà franchi au premier relevé : seul un nouveau franchissement compte
        if (s.since == null) s.since = now;
        if (!s.fired && now - s.since >= (w.minutes || 0) * 60000) {
          if (!hours()) s.fired = true;
          else if (this.fire(sc, { reason: `${v.name} : ${fnum(t)} ${L.unit}, ${hi ? 'au-dessus' : 'en dessous'} de ${fnum(w.threshold)} ${L.unit}`, module: 'energie', level: 'warning' })) s.fired = true;
        }
      } else if (back) { s.since = null; s.fired = false; }
      else if (!s.fired) s.since = null;
    }
  }
  tick(now = Date.now()) {
    const views = this.sensors()?.publicList() || [];
    for (const sc of this.list) {
      if (sc.enabled === false) continue;
      if (SENSOR_KINDS.has(sc.when.kind)) { for (const v of views) this.sensorStep(sc, v, now); continue; }
      const st = this.state(sc), w = sc.when, ms = (w.minutes || 15) * 60000;
      if (w.kind === 'offhours-on') {
        const targets = this.targets(sc), ids = new Set(targets.map((d) => d.cfg.id)), due = [];
        for (const id of st.runs.keys()) if (!ids.has(id)) st.runs.delete(id);
        for (const dev of targets) {
          const running = dev.online && dev.status?.output && (dev.status.apower || 0) >= (dev.cfg.onThresholdW ?? 3) && this.offHoursFor(dev, now);
          if (!running) { st.runs.delete(dev.cfg.id); continue; }
          if (!st.runs.has(dev.cfg.id)) st.runs.set(dev.cfg.id, now);
          if (now - st.runs.get(dev.cfg.id) >= ms) { due.push(dev); st.runs.delete(dev.cfg.id); }
        }
        if (due.length) this.run(sc, { reason: `En marche hors horaires depuis ${w.minutes || 15} min`, devices: due }).catch(() => {});
      } else if (w.kind === 'last-passage') {
        const p = st.lastPassage;
        if (p && st.firedFor !== p && this.isOffHours(now, st.lastTerminal) && now - p >= ms && this.isOffHours(p + ms, st.lastTerminal)) { // horaires du site du terminal
          st.firedFor = p;
          this.fire(sc, { reason: `Aucun passage depuis ${w.minutes || 15} min (dernier à ${hhmm(p)})` });
        }
      } else if (w.kind === 'time') this.timeStep(sc, now);
    }
  }
  // Heure donnée : à partir de maintenant, les passages antérieurs sont traités (enregistrement, reprise après une suspension,
  // exécution). Autre déclencheur : rien à garder.
  markTime(sc, now = Date.now()) {
    if (sc.when.kind === 'time') this.times[sc.id] = now;
    else if (sc.id in this.times) delete this.times[sc.id];
    else return;
    this.persist();
  }
  timeStep(sc, now) {
    if (now < CLOCK_MIN) return;
    // Aucune trace (fichier d'état perdu) ou trace d'une horloge qui avançait de plus d'un jour : on repart de maintenant, sans rattraper
    if (!(this.times[sc.id] <= now + DAY_MS)) { this.markTime(sc, now); return; }
    const slot = lastSlot(sc.when, now);
    if (slot === null || slot <= this.times[sc.id]) return;
    this.markTime(sc, now); // avant la commande : une relance pendant l'exécution ne la refait pas
    if (now - slot > CATCHUP_MS) return;
    const late = hhmm(now) !== sc.when.at ? ` (rattrapage à ${hhmm(now)})` : '';
    // « Hors horaires » se juge à l'heure prévue et site par site : un scénario peut viser les équipements de plusieurs sites
    const devices = this.targets(sc).filter((d) => !sc.offHoursOnly || this.isOffHours(slot, d.cfg.id));
    if (sc.offHoursOnly && !devices.length) return;
    this.run(sc, { reason: `Heure prévue : ${sc.when.at}${late}`, module: 'energie', devices }).catch(() => {});
  }

  // ---------- Exécution ----------
  fire(sc, info) {
    const st = this.state(sc), now = Date.now();
    if (now - st.lastFire < REFIRE_MS) return false;
    st.lastFire = now;
    this.run(sc, info).catch(() => {});
    return true;
  }
  // Équipements visés : relais seulement, par type (y compris ceux ajoutés plus tard) ou un par un
  targets(sc) {
    const t = sc.then || {};
    return [...this.devices().values()].filter((d) => this.hasRelay(d) && ((t.types || []).includes(d.cfg.type || 'other') || (t.devices || []).includes(d.cfg.id)));
  }
  async run(sc, info, by = '') {
    const now = Date.now(), parts = [];
    let ok = true;
    const sw = sc.when.kind === 'offhours-on' ? 'off' : sc.then?.switch || '';
    if (sw) {
      const list = info.devices || this.targets(sc);
      const r = await this.switchAll(sc, list, sw === 'on');
      parts.push(this.switchSummary(r, sw === 'on', list.length));
      if (r.failed.length) {
        ok = false;
        const again = r.failed.map((f) => f.dev);
        setTimeout(() => this.retry(sc, again, sw === 'on'), RETRY_MS).unref?.();
      }
    }
    if (PHOTO_KINDS.has(sc.when.kind) && sc.then?.cameras?.length) {
      const p = await this.sendImages(sc, info).catch((e) => ({ text: `images non envoyées : ${e.message}`, ok: false }));
      parts.push(p.text);
      if (!p.ok) ok = false;
    }
    const result = parts.join(' · ') || 'aucune action';
    this.logEvent('scenarios', ok ? 'scenario' : 'error', `Scénario « ${sc.name} »${ok ? '' : ' : en partie en échec'}`, `${info.reason} · ${result}`, by);
    this.last[sc.id] = { at: now, reason: info.reason, result, ok };
    this.persist();
    return this.last[sc.id];
  }
  async switchAll(sc, list, on) {
    const label = `scénario « ${sc.name} »`;
    const res = await Promise.all(list.map(async (dev) => {
      if (!this.hasRelay(dev)) return { dev, skip: true };
      if (dev.online && dev.status && dev.status.output === on) return { dev, already: true };
      if (!on && dev.cfg.guard) return { dev, kept: true }; // protégé contre les arrêts : laissé en marche, ce n'est pas un échec
      try { await this.switchDevice(dev, on, label); return { dev, done: true }; }
      catch (e) { return { dev, error: e.message }; }
    }));
    return { done: res.filter((x) => x.done).map((x) => x.dev), already: res.filter((x) => x.already).length, kept: res.filter((x) => x.kept).map((x) => x.dev),
      failed: res.filter((x) => x.error).map((x) => ({ dev: x.dev, error: x.error })) };
  }
  switchSummary(r, on, total) {
    if (!total) return 'aucun équipement visé';
    const verb = on ? ['allumé', 'allumés'] : ['éteint', 'éteints'];
    const out = [];
    if (r.done.length) out.push(`${r.done.length > 3 ? plural(r.done.length, 'équipement') : r.done.map((d) => d.cfg.name).join(', ')} ${r.done.length > 1 ? verb[1] : verb[0]}`);
    if (r.already) out.push(`${r.already} déjà ${r.already > 1 ? verb[1] : verb[0]}`);
    if (r.kept.length) out.push(`${r.kept.map((d) => d.cfg.name).join(', ')} : protégé${r.kept.length > 1 ? 's' : ''}, laissé${r.kept.length > 1 ? 's' : ''} en marche`);
    if (r.failed.length) out.push(`échec : ${r.failed.map((f) => f.dev.cfg.name).join(', ')} (nouvel essai dans 1 min)`);
    return out.join(', ');
  }
  // Un seul nouvel essai pour les équipements en échec (scénario toujours actif)
  async retry(sc, list, on) {
    if (!this.list.includes(sc) || sc.enabled === false) return;
    const r = await this.switchAll(sc, list.filter((d) => this.devices().get(d.cfg.id) === d), on);
    if (!r.done.length && !r.failed.length) return;
    const ok = !r.failed.length;
    const text = [r.done.length && `${r.done.map((d) => d.cfg.name).join(', ')} ${on ? 'allumé' : 'éteint'}${r.done.length > 1 ? 's' : ''}`,
      r.failed.length && `toujours en échec : ${r.failed.map((f) => `${f.dev.cfg.name} (${f.error})`).join(', ')}`].filter(Boolean).join(' · ');
    this.logEvent('scenarios', ok ? 'scenario' : 'error', `Scénario « ${sc.name} » : nouvel essai`, text);
  }
  async sendImages(sc, info) {
    const all = this.cameras();
    const done = this.recentCameras?.() || new Set(); // déjà envoyées par le lien entre une zone d'alarme et ses caméras
    const wanted = (sc.then.cameras || []).map((id) => all.get(id)).filter(Boolean).slice(0, MAX_CAMERAS);
    const cams = wanted.filter((c) => !done.has(c.cfg.id));
    if (!wanted.length) return { text: 'caméras retirées : aucune image', ok: false };
    if (!cams.length) return { text: 'images déjà envoyées par le lien entre la zone et ses caméras', ok: true };
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const shots = await Promise.all(cams.map((cam) => withTimeout(this.snapshot(cam), SNAPSHOT_TIMEOUT_MS)
      .then((img) => ({ cam, img })).catch((e) => ({ cam, error: e.message }))));
    const images = shots.filter((s) => s.img?.buffer?.length).map((s) => ({
      name: `${slug(s.cam.cfg.name)}-${stamp}.${/png/.test(s.img.type) ? 'png' : 'jpg'}`, buffer: s.img.buffer, type: s.img.type || 'image/jpeg', caption: s.cam.cfg.name }));
    const missing = shots.filter((s) => !s.img?.buffer?.length).map((s) => s.cam.cfg.name);
    const r = await this.notifier.sendImages({ title: info.reason, scenario: sc.name, level: info.level || 'warning', module: info.module || '', ...(new Set(cams.map((c) => this.siteOf(c))).size === 1 ? { siteId: this.siteOf(cams[0]) } : { allSites: true }), images, missing }); // caméras de plusieurs sites : seuls les destinataires sans limite
    const got = `${plural(images.length, 'image')}${missing.length ? ` (indisponible : ${missing.join(', ')})` : ''}`;
    if (r.disabled) return { text: `${got}, non envoyées : envoi des alertes désactivé`, ok: false };
    if (!r.recipients) return { text: `${got}, non envoyées : aucun destinataire pour ce module`, ok: false };
    if (r.failed) return { text: `${got} envoyées à ${r.sent} sur ${plural(r.recipients, 'destinataire')} (${r.failed} en échec, nouvel essai dans 30 s)`, ok: false };
    return { text: `${got} ${images.length > 1 ? 'envoyées' : 'envoyée'} à ${plural(r.sent, 'destinataire')}`, ok: images.length > 0 };
  }

  // ---------- Réglages (back-office) ----------
  check(b, current = {}) {
    const bad = (m) => httpError(400, m);
    const name = String(b.name ?? current.name ?? '').trim().replace(/\s+/g, ' ');
    if (!name || name.length > 60) throw bad('Nom du scénario requis (60 caractères au plus)');
    const w = b.when || {}, t = b.then || {};
    if (!KINDS[w.kind]) throw bad('Déclencheur inconnu');
    const when = { kind: w.kind };
    if (ALARM_KINDS.has(w.kind)) {
      const list = this.alarms();
      when.alarm = String(w.alarm || '');
      const al = when.alarm ? list.find((a) => a.id === when.alarm) : null;
      if (when.alarm && !al) throw bad("Centrale d'alarme inconnue");
      const s = w.subsystem;
      if (s === 'all' || s === '' || s == null) when.subsystem = s === 'all' ? 'all' : '';
      else {
        when.subsystem = Number(s);
        if (!Number.isInteger(when.subsystem) || !al || !al.subsystems.some((x) => x.id === when.subsystem)) throw bad('Partition inconnue');
      }
      if (w.kind === 'armed') when.mode = ['away', 'stay'].includes(w.mode) ? w.mode : 'any';
    }
    if (w.kind === 'forced' || w.kind === 'last-passage') {
      const ids = new Set(this.terminals().map((x) => x.id));
      when.terminals = [...new Set(Array.isArray(w.terminals) ? w.terminals.map(String) : [])];
      if (when.terminals.some((x) => !ids.has(x))) throw bad('Terminal inconnu');
    }
    if (SENSOR_KINDS.has(w.kind)) {
      const all = this.sensors()?.list() || [], need = SENSOR_NEED[w.kind];
      when.sensor = String(w.sensor || '');
      const c = when.sensor ? all.find((x) => x.id === when.sensor) : null;
      if (when.sensor && !c) throw bad('Capteur inconnu');
      if (c && c.kind !== need) throw bad(LEVELS[w.kind]?.no || 'Ce capteur ne détecte pas le mouvement');
      if (w.kind === 'still') {
        when.minutes = w.minutes === '' || w.minutes == null ? 15 : Number(w.minutes);
        if (!Number.isInteger(when.minutes) || when.minutes < 5 || when.minutes > 240) throw bad('Durée sans mouvement : de 5 à 240 minutes');
      }
      if (LEVELS[w.kind]) {
        const L = LEVELS[w.kind];
        when.threshold = typeof w.threshold === 'number' ? w.threshold : Number(String(w.threshold ?? '').trim().replace(',', '.'));
        if (!Number.isFinite(when.threshold) || w.threshold == null || w.threshold === '' || when.threshold < L.min || when.threshold > L.max) throw bad(`Seuil : de ${L.min} à ${L.max} ${L.unit}`);
        when.minutes = w.minutes === '' || w.minutes == null ? 0 : Number(w.minutes);
        if (!Number.isInteger(when.minutes) || when.minutes < 0 || when.minutes > 30) throw bad('Durée : de 0 à 30 minutes');
      }
    }
    if (w.kind === 'time') {
      when.at = String(w.at ?? '').trim();
      if (!HHMM.test(when.at)) throw bad('Heure invalide (HH:MM, de 00:00 à 23:59)');
      if (w.days != null && !Array.isArray(w.days)) throw bad('Jours invalides (0 pour dimanche à 6 pour samedi)');
      when.days = [...new Set((w.days || []).map((d) => (/^[0-6]$/.test(String(d)) ? Number(d) : NaN)))].sort((a, b) => a - b);
      if (when.days.some(Number.isNaN)) throw bad('Jours invalides (0 pour dimanche à 6 pour samedi)');
      if (!when.days.length) when.days = [0, 1, 2, 3, 4, 5, 6];
    }
    if (TIMED_KINDS.has(w.kind)) {
      when.minutes = w.minutes === '' || w.minutes == null ? 15 : Number(w.minutes);
      if (!Number.isInteger(when.minutes) || when.minutes < 5 || when.minutes > 240) throw bad('Durée : de 5 à 240 minutes');
    }
    const devs = this.devices();
    const then = {
      switch: w.kind === 'offhours-on' ? 'off' : ['on', 'off'].includes(t.switch) ? t.switch : '',
      types: [...new Set(Array.isArray(t.types) ? t.types : [])].filter((x) => this.typeLabels[x]),
      devices: [...new Set(Array.isArray(t.devices) ? t.devices.map(String) : [])],
      cameras: PHOTO_KINDS.has(w.kind) ? [...new Set(Array.isArray(t.cameras) ? t.cameras.map(String) : [])] : []
    };
    if (then.devices.some((id) => !devs.has(id) || !this.hasRelay(devs.get(id)))) throw bad('Équipement inconnu ou sans relais');
    if (then.cameras.some((id) => !this.cameras().has(id))) throw bad('Caméra inconnue');
    if (then.cameras.length > MAX_CAMERAS) throw bad(`${MAX_CAMERAS} caméras au plus par scénario`);
    if (!then.switch) { then.types = []; then.devices = []; }
    if (then.switch && !then.types.length && !then.devices.length) throw bad(w.kind === 'offhours-on' ? 'Choisissez les équipements à surveiller' : 'Choisissez les équipements à éteindre ou allumer');
    if (!then.switch && w.kind === 'time') throw bad('Choisissez les équipements à éteindre ou allumer');
    if (!then.switch && !then.cameras.length) throw bad('Choisissez au moins une action : équipements à commander ou caméras');
    return { name, when, offHoursOnly: TIMED_KINDS.has(w.kind) ? false : Boolean(b.offHoursOnly ?? current.offHoursOnly), then };
  }
  add(b, by) {
    const sc = { id: crypto.randomBytes(6).toString('hex'), ...this.check(b), enabled: true, addedAt: Date.now() };
    this.list.push(sc);
    this.markTime(sc);
    this.save();
    this.logEvent('scenarios', 'site', `Scénario ajouté : ${sc.name}`, this.describe(sc), by);
    return sc;
  }
  get(id) {
    const sc = this.list.find((x) => x.id === id);
    if (!sc) throw httpError(404, 'Scénario inconnu');
    return sc;
  }
  update(id, b, by) {
    const sc = this.get(id);
    if (Object.keys(b).length === 1 && 'enabled' in b) {
      if ((sc.enabled !== false) === Boolean(b.enabled)) return sc;
      sc.enabled = Boolean(b.enabled);
      this.rt.delete(sc.id);
      this.markTime(sc);
      this.save();
      this.logEvent('scenarios', 'site', `Scénario ${sc.enabled ? 'activé' : 'suspendu'} : ${sc.name}`, '', by);
      return sc;
    }
    Object.assign(sc, this.check(b, sc));
    this.rt.delete(sc.id);
    this.markTime(sc);
    this.save();
    this.logEvent('scenarios', 'site', `Scénario modifié : ${sc.name}`, this.describe(sc), by);
    return sc;
  }
  remove(id, by) {
    const sc = this.get(id);
    this.config.scenarios = this.list.filter((x) => x !== sc);
    this.rt.delete(id);
    delete this.last[id];
    delete this.times[id];
    this.save(); this.persist();
    this.logEvent('scenarios', 'site', `Scénario retiré : ${sc.name}`, '', by);
  }
  // Exécution à la demande (essai depuis le back-office) : toutes les actions, sans attendre le déclencheur
  runNow(id, by) {
    const sc = this.get(id);
    return this.run(sc, { reason: 'Exécution à la demande', module: sc.when.kind === 'forced' ? 'acces' : ALARM_KINDS.has(sc.when.kind) ? 'alarme' : SENSOR_KINDS.has(sc.when.kind) || sc.when.kind === 'time' ? 'energie' : '', level: 'warning' }, by);
  }

  // Phrase lisible : « Quand l'alarme est armée (totale) — Bâtiment A, toutes les partitions, hors horaires : éteindre … »
  describe(sc) {
    const w = sc.when, t = sc.then || {};
    const alarms = this.alarms(), terms = this.terminals();
    const al = w.alarm ? alarms.find((a) => a.id === w.alarm) : null;
    const where = () => {
      const a = w.alarm ? (al ? al.name : 'centrale retirée') : alarms.length > 1 ? 'toute centrale' : '';
      const s = w.subsystem === 'all' ? 'toutes les partitions' : w.subsystem === '' || w.subsystem == null ? (al?.subsystems.length > 1 || !al ? "n'importe quelle partition" : '')
        : al?.subsystems.find((x) => x.id === w.subsystem)?.name || `partition ${w.subsystem}`;
      return [a, s].filter(Boolean).join(', ');
    };
    const doors = () => (w.terminals?.length ? w.terminals.map((id) => terms.find((x) => x.id === id)?.name || 'terminal retiré').join(', ') : 'tous les terminaux');
    let when;
    if (w.kind === 'armed') when = `Quand l'alarme est armée${w.mode !== 'any' ? ` (${MODE_LABEL[w.mode]})` : ''}${where() ? ` · ${where()}` : ''}`;
    else if (w.kind === 'disarmed') when = `Quand l'alarme est désarmée${where() ? ` · ${where()}` : ''}`;
    else if (w.kind === 'intrusion') when = `En cas d'intrusion${where() ? ` · ${where()}` : ''}`;
    else if (w.kind === 'forced') when = `Quand une porte est forcée · ${doors()}`;
    else if (w.kind === 'last-passage') when = `${w.minutes} min après le dernier passage hors horaires · ${doors()}`;
    else if (SENSOR_KINDS.has(w.kind)) {
      const all = this.sensors()?.list() || [];
      const L = LEVELS[w.kind];
      const who = w.sensor ? all.find((x) => x.id === w.sensor)?.name || 'capteur retiré' : L ? L.all : 'tous les capteurs de mouvement';
      const dur = w.minutes ? ` depuis ${w.minutes} min` : '';
      when = w.kind === 'motion' ? `Quand un mouvement est détecté · ${who}`
        : w.kind === 'still' ? `Quand il n'y a plus de mouvement depuis ${w.minutes} min · ${who}`
          : `Quand ${L.phrase} ${L.high ? 'dépasse' : 'passe sous'} ${fnum(w.threshold)} ${L.unit}${dur} · ${who}`;
    } else if (w.kind === 'time') {
      const days = w.days?.length && w.days.length < 7 ? [1, 2, 3, 4, 5, 6, 0].filter((d) => w.days.includes(d)).map((d) => DAYS[d]).join(', ') : 'chaque jour';
      when = `${days[0].toUpperCase()}${days.slice(1)} à ${w.at}`;
    } else when = `Équipement en marche hors horaires depuis ${w.minutes} min`;
    if (sc.offHoursOnly) when += ', hors horaires';
    const what = [];
    if (t.switch) {
      const all = [...this.devices().values()];
      const names = [...(t.types || []).map((k) => {
        const n = all.filter((d) => this.hasRelay(d) && (d.cfg.type || 'other') === k).length;
        return `${TYPE_PHRASE[k] || this.typeLabels[k].toLowerCase()} (${n})`;
      }), ...(t.devices || []).filter((id) => !(t.types || []).includes(this.devices().get(id)?.cfg.type)).map((id) => this.devices().get(id)?.cfg.name || 'équipement retiré')];
      what.push(`${w.kind === 'offhours-on' ? "l'éteindre" : t.switch === 'on' ? 'allumer' : 'éteindre'}${w.kind === 'offhours-on' ? ` (surveillés : ${names.join(', ')})` : ` ${names.join(', ')}`}`);
    }
    if (t.cameras?.length) {
      const cams = this.cameras(), names = t.cameras.map((id) => cams.get(id)?.cfg.name || 'caméra retirée');
      what.push(`envoyer l'image de ${names.length > 3 ? `${names.length} caméras` : names.join(', ')}`);
    }
    return `${when} : ${what.join(' et ')}.`;
  }
  publicView() {
    const devs = [...this.devices().values()];
    const n = this.notifier.cfg, sensors = this.sensors()?.list() || [];
    return {
      scenarios: this.list.map((sc) => ({ ...sc, enabled: sc.enabled !== false, summary: this.describe(sc), last: this.last[sc.id] || null,
        targets: sc.then?.switch ? this.targets(sc).length : 0 })),
      options: {
        kinds: Object.fromEntries(Object.entries(KINDS).filter(([k]) => !SENSOR_KINDS.has(k) || sensors.length || this.list.some((sc) => sc.when.kind === k))),
        sensors: sensors.map((c) => ({ id: c.id, name: c.name, kind: c.kind, room: c.room || '', building: c.building || '' })),
        alarms: this.alarms().map((a) => ({ id: a.id, name: a.name, subsystems: a.subsystems.map((s) => ({ id: s.id, name: s.name })) })),
        terminals: this.terminals(),
        devices: devs.filter((d) => this.hasRelay(d)).map((d) => ({ id: d.cfg.id, name: d.cfg.name, type: d.cfg.type || 'other', room: d.cfg.room || '' })),
        cameras: [...this.cameras().values()].map((c) => ({ id: c.cfg.id, name: c.cfg.name, room: c.cfg.room || '', snapshot: Boolean(c.client ? c.client.snapshotUrl : c.cfg.snapshotUri) })),
        types: this.typeLabels,
        maxCameras: MAX_CAMERAS
      },
      notify: { enabled: n.enabled !== false, recipients: n.recipients.filter((r) => r.enabled !== false).length }
    };
  }
}

module.exports = { ScenarioEngine, KINDS, TYPE_PHRASE };
