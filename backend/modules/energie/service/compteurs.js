// Compteur général d'un site, triphasé ou monophasé : puissance appelée face à la puissance souscrite, énergie en pointe et hors pointe.
// Tenu à part des équipements : il mesure tout le site, sa consommation s'ajouterait sinon une seconde fois aux totaux.
// La production solaire se mesure avec la même classe, dans une seconde instance qui a ses propres réglages et ses propres fichiers
// (service/solaire.js) : ses kWh ne s'ajoutent jamais à une consommation.
// La puissance comparée à la souscription est la moyenne sur 10 minutes. C'est une estimation : seul le compteur Senelec
// fait foi pour la facture (sa durée de moyenne n'est pas vérifiée).
'use strict';

const fs = require('fs');
const path = require('path');
const depot = require('../../../core/repository/stockage');
const differe = require('./compteur-differe');

const WINDOW_MS = 10 * 60000;
const FINE_MS = 5 * 60000; // tranches gardées en plus, pour les données à 5 ou 15 min (compteur-export.js) ; les calculs restent sur 10 min
const MIN_SPAN_MS = 5 * 60000; // une tranche à peine commencée ne fait pas un maximum
const AVG_MS = 60000; // alerte : moyenne d'une minute, pour ignorer les appels de démarrage des moteurs
const STALE_MS = 2 * 60000;
const KEEP_DAYS = 400;
const HYST_PCT = 3;
const READ_STEP_MS = 6 * 3600000; // compteur lu après coup : période demandée par lecture, pour un rattrapage qui garde ce qui est déjà lu
const PAUSE_MS = 5 * 60000; // mot de passe refusé ou module saturé : même pause que pour les équipements (releves.js)
const INFO_RETRY_MS = 5 * 60000; // modèle du module resté sans réponse : demandé de nouveau après ce délai
const DEFAULTS = { subscribedKw: null, peakStart: '19:00', peakEnd: '23:00', peakPrice: null, offPrice: null, fixedPerKw: null, alertPct: 90, pfMin: null, imbalanceMaxPct: null };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const round = (x, d = 1) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const nf = (x, d = 1) => x.toLocaleString('fr-FR', { maximumFractionDigits: d });
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function isPeak(ts, c) {
  const d = new Date(ts), m = d.getHours() * 60 + d.getMinutes(), a = minutes(c.peakStart), b = minutes(c.peakEnd);
  return a <= b ? m >= a && m < b : m >= a || m < b;
}
// Part de l'intervalle passée en heures de pointe (pas d'une minute au plus)
function peakShare(t0, t1, c) {
  const n = Math.max(1, Math.min(2000, Math.ceil((t1 - t0) / 60000)));
  let k = 0;
  for (let i = 0; i < n; i++) if (isPeak(t0 + ((i + 0.5) * (t1 - t0)) / n, c)) k++;
  return k / n;
}

// Réglages de l'abonnement repris de la facture ; un champ vide reste « non renseigné »
function checkContract(body, current = DEFAULTS) {
  const out = { ...DEFAULTS, ...current };
  const num = (k, min, max, msg) => {
    if (!(k in body)) return;
    if (body[k] === null || body[k] === '') { out[k] = null; return; }
    const v = Number(String(body[k]).replace(',', '.'));
    if (!Number.isFinite(v) || v < min || v > max) throw httpError(400, msg);
    out[k] = v;
  };
  num('subscribedKw', 1, 100000, 'Puissance souscrite invalide (1 à 100 000 kW)');
  num('peakPrice', 0, 10000, 'Prix en heures de pointe invalide');
  num('offPrice', 0, 10000, 'Prix hors pointe invalide');
  num('fixedPerKw', 0, 1000000, 'Prime fixe invalide');
  num('alertPct', 50, 100, "Seuil d'alerte invalide (50 à 100 %)");
  num('pfMin', 0.5, 1, 'Facteur de puissance minimal invalide (0,5 à 1)');
  num('imbalanceMaxPct', 1, 100, 'Déséquilibre maximal invalide (1 à 100 %)');
  if (out.alertPct === null) out.alertPct = DEFAULTS.alertPct;
  for (const k of ['peakStart', 'peakEnd']) {
    if (!(k in body)) continue;
    if (!HHMM.test(body[k] || '')) throw httpError(400, 'Heures de pointe invalides (HH:MM)');
    out[k] = body[k];
  }
  if (out.peakStart === out.peakEnd) throw httpError(400, 'Le début et la fin des heures de pointe doivent différer');
  return out;
}

// ---------- Mesure donnée par le module ----------
// Nombre de phases : choisi par une personne à l'ajout, jamais déduit d'une phase absente (une phase coupée ferait passer un compteur
// triphasé pour un monophasé). Absent : triphasé, comme tous les compteurs ajoutés avant ce choix.
const phasesOf = (cfg) => (Number(cfg?.phases) === 1 ? 1 : 3);
function checkPhases(v) {
  const n = typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
  if (n !== 1 && n !== 3) throw httpError(400, 'Nombre de phases invalide (1 ou 3)');
  return n;
}

// Ce que le module donne, rien d'inventé : une valeur absente reste null (modèle sans facteur de puissance, par exemple)
const given = (x) => (x !== null && x !== undefined && x !== '' && typeof x !== 'boolean' && Number.isFinite(Number(x)) ? Number(x) : null);
const num = (x, d = 0) => (given(x) === null ? null : round(given(x), d));
const kilo = (x, d) => (given(x) === null ? null : round(given(x) / 1000, d));

// Compteur triphasé : em:0 (trois phases et totaux) et emdata:0 (énergies cumulées, en Wh)
function readThree(s) {
  const em = s?.['em:0'], data = s?.['emdata:0'];
  if (!em) return null;
  const phases = ['a', 'b', 'c'].map((p) => ({ v: round(em[`${p}_voltage`]), a: round(em[`${p}_current`], 2), kw: kilo(em[`${p}_act_power`], 2),
    kva: kilo(em[`${p}_aprt_power`], 2), pf: num(em[`${p}_pf`], 2), hz: num(em[`${p}_freq`], 2) }));
  const hzs = phases.map((f) => f.hz).filter((x) => x != null);
  return { src: 'em:0', power: Number(em.total_act_power) || 0, phases, va: given(em.total_aprt_power), total: given(data?.total_act), ret: given(data?.total_act_ret),
    extra: { hz: hzs.length ? round(hzs.reduce((a, b) => a + b, 0) / hzs.length, 2) : null, neutralA: num(em.n_current, 2),
      totalKva: kilo(em.total_aprt_power, 2), totalA: num(em.total_current, 2), inKwh: kilo(data?.total_act, 1), outKwh: kilo(data?.total_act_ret, 1) } };
}

// Compteur monophasé : la première mesure que le module sait donner, de la plus faite pour cela (em1, compteur) à la moins (relais qui
// mesure sa charge). Un module triphasé réglé en monophasé : sa première phase, et le total du module pour la puissance et l'énergie.
// Le courant du neutre n'a pas de sens ici (c'est celui de la phase).
function readSingle(s) {
  const one = (src, l, power, data) => (given(power) === null ? null : { src, power: given(power), va: given(data.va), total: given(data.total), ret: given(data.ret), integrate: data.integrate === true,
    phases: [{ v: num(l.v, 1), a: num(l.a, 2), kw: kilo(l.w, 2), kva: kilo(l.va, 2), pf: num(l.pf, 2), hz: num(l.hz, 2) }],
    extra: { hz: num(l.hz, 2), neutralA: null, totalKva: kilo(data.va, 2), totalA: num(data.a, 2), inKwh: kilo(data.total, 1), outKwh: kilo(data.ret, 1),
      ...(data.calculated ? { calculated: data.calculated } : {}) } }); // valeurs calculées par la passerelle, dites telles à l'écran
  const em1 = s?.['em1:0'], em1d = s?.['em1data:0'], em = s?.['em:0'], emd = s?.['emdata:0'];
  if (em1) {
    const r = one('em1:0', { v: em1.voltage, a: em1.current, w: em1.act_power, va: em1.aprt_power, pf: em1.pf, hz: em1.freq }, em1.act_power,
      { va: em1.aprt_power, a: em1.current, total: em1d?.total_act_energy, ret: em1d?.total_act_ret_energy, calculated: em1.calculated, integrate: em1.integrate });
    if (r) return r;
  }
  for (const src of ['pm1:0', 'switch:0']) {
    const c = s?.[src];
    if (!c) continue;
    const r = one(src, { v: c.voltage, a: c.current, w: c.apower, va: c.aprtpower, pf: c.pf, hz: c.freq }, c.apower,
      { va: c.aprtpower, a: c.current, total: c.aenergy?.total, ret: c.ret_aenergy?.total });
    if (r) return r;
  }
  return em ? one('em:0', { v: em.a_voltage, a: em.a_current, w: em.a_act_power, va: em.a_aprt_power, pf: em.a_pf, hz: em.a_freq }, em.total_act_power,
    { va: em.total_aprt_power, a: em.total_current, total: emd?.total_act, ret: emd?.total_act_ret }) : null;
}

// Durée mesurée d'une tranche : toute la tranche, sauf si l'énergie est calculée d'après la puissance (ms)
const covered = (w, size) => (w.ms == null ? size : Math.min(w.ms, size));
const PHASE_KEYS = ['kw', 'v', 'a']; // valeurs gardées par phase et par tranche, dans cet ordre
const phaseNames = (count) => (count === 1 ? ['L'] : ['L1', 'L2', 'L3']);

// Mesure lue dans l'état d'un module, ou null s'il ne donne pas celle que demande le nombre de phases choisi :
// { src (composant lu), power (W), phases (une ou trois lignes), extra, va (VA), total et ret (énergies cumulées, consommée et réinjectée, en Wh) }
const readStatus = (s, phases = 3) => (phases === 1 ? readSingle(s) : readThree(s));
const missingMeasure = (phases) => `Ce module ne donne pas de mesure ${phases === 1 ? 'monophasée' : 'triphasée'}`;

class Meters {
  // client(cfg) → objet avec call() ; linkState(cfg) → état d'une liaison par Internet, null sinon
  // key, folder, stateFile, prefix : clé de la configuration, dossier des tranches, fichier d'état et début des identifiants
  // fine : garde aussi des tranches de 5 min, dans un fichier à part lu seulement pour un export
  constructor({ config, save, dataDir, client, linkState = () => null, logEvent = () => {}, currency = () => 'FCFA', subscription = () => ({}),
    key = 'meters', folder = 'compteurs', stateFile = 'compteurs.json', prefix = 'compteur', fine = false }) {
    Object.assign(this, { config, save, client, linkState, logEvent, currency, subscription, key, prefix, fine });
    this.dir = path.join(dataDir, folder);
    this.stateFile = path.join(dataDir, stateFile);
    this.live = new Map();
    let saved = {};
    try { saved = JSON.parse(depot.lire(this.stateFile, 'utf8')); } catch { /* premier démarrage */ }
    this.saved = saved;
    this.savedAt = 0;
    this.config[key] = this.config[key] || [];
    for (const m of this.config[key]) this.open(m);
  }

  list() { return this.config[this.key]; }
  has(id) { return this.live.has(id); }
  cfg(id) { return this.list().find((m) => m.id === id) || null; }
  get(id) { const m = this.live.get(id); if (!m) throw httpError(404, 'Compteur inconnu'); return m; }
  file(id) { return path.join(this.dir, `${id}.jsonl`); }
  fineFile(id) { return path.join(this.dir, `${id}.5min.jsonl`); }

  open(cfg) {
    const windows = this.load(this.file(cfg.id));
    const s = this.saved[cfg.id] || {};
    // follow, sent, pending : compteur lu après coup (suivi, envois encore utiles, tranches ouvertes), voir follow()
    // src : composant dont viennent les énergies cumulées gardées (un état d'avant ce champ vient d'un compteur triphasé)
    const m = { cfg, client: this.client(cfg), windows, current: null, fine: null, fineSince: this.fine ? this.load(this.fineFile(cfg.id))[0]?.ts ?? null : null, samples: [], lastTotal: s.total ?? null, lastTs: s.ts ?? null,
      lastRet: s.ret ?? null, src: s.src || (s.total == null ? null : 'em:0'), info: null, infoAt: 0,
      online: false, lastError: null, lastSeen: null, power: null, phases: [], level: null, busy: false, retry: null, follow: s.follow || null, sent: [], pending: null, readTo: null };
    this.live.set(cfg.id, m);
    return m;
  }

  // Tranches d'un fichier ; celles de plus de 400 jours en sont retirées
  load(f) {
    if (!depot.existe(f)) return [];
    const all = depot.lireLignes(f), limit = Date.now() - KEEP_DAYS * 86400000, kept = all.filter((w) => w.ts >= limit);
    if (kept.length < all.length) depot.ecrire(f, kept.map((w) => `${JSON.stringify(w)}\n`).join(''));
    return kept;
  }

  // Tranches de 10 min pas encore fermées : une seule pour un compteur interrogé en direct, plusieurs pour un compteur lu après coup
  unclosed(m) { return m.pending || (m.current ? [this.record(m.current)] : []); }
  // Tranches de [from, to[, ouvertes comprises
  between(m, from, to) { return [...m.windows, ...this.unclosed(m)].filter((w) => w.ts >= from && w.ts < to); }

  // Tranches fermées de [from, to[, de 10 ou de 5 min
  closed(m, from, to, size = WINDOW_MS) {
    const list = size === WINDOW_MS ? m.windows : m.fineSince != null && m.fineSince < to ? depot.lireLignes(this.fineFile(m.cfg.id)) : [];
    return list.filter((w) => w.ts >= from && w.ts < to);
  }

  newId(name) {
    const base = slug(name) || this.prefix;
    let id = `${this.prefix}-${base}`;
    for (let n = 2; this.cfg(id); n++) id = `${this.prefix}-${base}-${n}`;
    return id;
  }

  add(cfg) {
    this.list().push(cfg);
    this.save();
    return this.open(cfg);
  }

  // Nouvelle adresse ou nouveau mot de passe : le client est refait, l'historique gardé
  reconnect(id) { const m = this.get(id); m.client = this.client(m.cfg); m.online = false; m.lastError = null; m.retry = null; this.forgetInfo(id); }
  // Un autre module a peut-être pris la place : son modèle sera redemandé
  forgetInfo(id) { const m = this.get(id); m.info = null; m.infoAt = 0; }

  remove(id) {
    const i = this.list().findIndex((m) => m.id === id);
    if (i < 0) throw httpError(404, 'Compteur inconnu');
    this.list().splice(i, 1);
    this.live.delete(id);
    delete this.saved[id];
    this.persist(true);
    this.save();
    for (const f of [this.file(id), this.fineFile(id)]) try { if (depot.existe(f)) depot.supprimer(f); } catch { /* fichier déjà absent */ }
  }

  setContract(id, body) {
    const m = this.get(id);
    m.cfg.contract = checkContract(body, m.cfg.contract);
    m.level = null;
    this.save();
    return m.cfg.contract;
  }
  // Abonnement du compteur ; les prix laissés vides viennent de l'abonnement Senelec choisi pour le site
  contract(m) {
    const own = Object.entries(m.cfg.contract || {}).filter(([, v]) => v !== null);
    return { ...DEFAULTS, ...this.subscription(m.cfg), ...Object.fromEntries(own) };
  }

  async poll(id, now = null) {
    const m = this.live.get(id);
    if (!m || m.busy) return;
    // Après un refus, plus de demande pendant 5 min : le module bloquerait la plateforme. Un nouveau client (adresse ou mot de passe changé) est essayé tout de suite
    if (m.retry && m.retry.client === m.client && (now ?? Date.now()) < m.retry.at) return;
    m.busy = true;
    try {
      if (m.client.delayed) return await this.follow(m, now ?? Date.now());
      const s = await m.client.call('Shelly.GetStatus');
      this.sample(m, s, now ?? Date.now());
      m.online = true; m.lastError = null; m.retry = null;
      await this.identify(m);
    } catch (e) {
      m.retry = e.auth || e.busy ? { client: m.client, at: (now ?? Date.now()) + PAUSE_MS } : null;
      m.online = false; m.lastError = e.message; m.samples = []; m.power = null;
    } finally { m.busy = false; }
  }

  // Compteur lu après coup (adapter/service-en-ligne.js) : ses envois datés sont relus toutes les 5 min, puis rangés dans les mêmes tranches
  // que les autres compteurs. Un arrêt de la plateforme est rattrapé, 7 jours au plus.
  async follow(m, now) {
    const { client, cfg } = m, gone = () => this.live.get(cfg.id) !== m || m.client !== client;
    if (m.follow?.dev !== cfg.deviceId) {
      Object.assign(m, { follow: differe.begin(cfg.deviceId, m.windows.length ? m.windows[m.windows.length - 1].ts + WINDOW_MS : 0, now), sent: [], pending: null, readTo: null, lastSeen: null });
    }
    m.follow = differe.resume(m.follow, now);
    try {
      for (let t = Math.max(m.follow.until, (m.readTo ?? 0) - differe.LATE_MS); t < now; t = m.readTo) {
        const to = Math.min(t + READ_STEP_MS, now), got = await client.sent(t, to);
        if (gone()) return;
        m.sent = differe.merge(m.sent, got); m.readTo = to;
      }
    } catch (e) {
      if (gone()) return;
      m.retry = { client, at: now + (e.pauseMs || AVG_MS) };
      // Coupure passagère d'Internet : les dernières mesures restent, leur heure est affichée. Un refus se dit tout de suite
      if (e.refused || now - (m.readTo ?? 0) > differe.LATE_MS) this.lose(m, e.message, e.refused);
      return;
    }
    m.retry = { client, at: now + differe.READ_MS };
    const peak = (a, b) => peakShare(a, b, this.contract(m)), done = differe.close(m.follow, m.sent, now, peak);
    if (done) {
      m.windows.push(...done.ten);
      this.append(this.file(cfg.id), done.ten);
      if (this.fine && done.fine.length) { m.fineSince ??= done.fine[0].ts; this.append(this.fineFile(cfg.id), done.fine); }
      m.follow = done.next; m.sent = done.sent;
      this.saved[cfg.id] = { follow: m.follow };
      this.persist(true);
    }
    m.pending = differe.build(m.follow, m.sent, now, WINDOW_MS, peak);
    const last = differe.latest(m.follow, m.sent), counted = [...m.sent].reverse().find((e) => e.k === 'e');
    m.lastSeen = last?.ts ?? null;
    m.countedTo = counted?.ts ?? m.follow.addTs;
    if (last && now - last.ts <= differe.HOLD_MS && last.w != null) {
      const r = readStatus(client.status(last), 1);
      Object.assign(m, { online: true, lastError: null, refused: false, power: r.power, phases: r.phases, extra: r.extra });
      return;
    }
    const up = await client.online().catch(() => null); // un appel de plus, seulement quand le compteur se tait
    if (!gone()) this.lose(m, up === false ? "Le compteur n'est plus relié à Internet : vérifier son alimentation et le Wi-Fi du site" : "Le compteur n'a envoyé aucune mesure depuis plus d'une heure");
  }

  lose(m, why, refused = false) { m.online = false; m.lastError = why; m.power = null; m.refused = refused; }
  append(file, rows) { try { fs.mkdirSync(this.dir, { recursive: true }); depot.ajouter(file, rows.map((w) => `${JSON.stringify(w)}\n`).join('')); } catch { /* disque plein */ } }

  tick() { return Promise.all([...this.live.keys()].map((id) => this.poll(id))); }

  // Modèle du module (vue complète) : demandé une fois, puis de temps en temps tant qu'il n'a pas répondu ; la mesure n'en dépend pas
  async identify(m, now = Date.now()) {
    if (m.info || now - m.infoAt < INFO_RETRY_MS) return;
    m.infoAt = now;
    try { m.info = await m.client.call('Shelly.GetDeviceInfo'); } catch { /* modèle inconnu pour l'instant */ }
  }

  sample(m, s, now) {
    const count = phasesOf(m.cfg), r = readStatus(s, count);
    if (!r) throw new Error(missingMeasure(count));
    const { power } = r;
    m.lastSeen = now;
    m.power = power;
    m.phases = r.phases;
    m.extra = r.extra;
    m.samples = [...m.samples.filter((x) => now - x[0] < AVG_MS), [now, power]];

    const imb = this.imbalance(m.phases);
    const slots = [this.slot(m, 'current', WINDOW_MS, now), ...(this.fine ? [this.slot(m, 'fine', FINE_MS, now)] : [])];
    for (const w of slots) {
      w.last = now; w.sum += power; w.n++; w.max = Math.max(w.max, power);
      // Puissance apparente et déséquilibre de la tranche (facteur de puissance moyen du mois, rapports) ; absents si le module ne les donne pas
      if (r.va !== null) { w.vaSum += r.va; w.vaN++; }
      if (imb != null) w.imb = Math.max(w.imb ?? 0, imb);

      // Moyenne de chaque phase sur la tranche ; type de compteur changé en cours de tranche : le détail repart avec le nouveau type
      if (w.ph?.length !== m.phases.length) w.ph = m.phases.map(() => PHASE_KEYS.map(() => [0, 0]));
      m.phases.forEach((f, i) => PHASE_KEYS.forEach((k, j) => { if (f[k] != null) { w.ph[i][j][0] += f[k]; w.ph[i][j][1]++; } }));
    }

    // Autre composant du module (nombre de phases changé) : ses compteurs cumulés partent d'ailleurs, l'écart ne serait pas une énergie
    if (m.src !== r.src) { m.src = r.src; m.lastTotal = null; m.lastRet = null; }
    // Énergie réinjectée dans le réseau : dans la tranche seulement si le module la mesure (autoconsommation d'une production solaire)
    if (r.ret !== null) {
      if (m.lastRet !== null && r.ret >= m.lastRet && now > m.lastTs) for (const w of slots) w.ret = (w.ret || 0) + r.ret - m.lastRet;
      m.lastRet = r.ret;
    }
    // Module sans énergie cumulée : puissance × durée entre deux relevés. Au-delà de 2 min sans relevé, rien n'est compté ni supposé ;
    // ms, la durée comptée, donne la part réellement mesurée
    if (r.integrate) {
      const dt = m.read ? now - m.read.ts : 0, wh = (Math.max(0, m.read?.w ?? 0) + Math.max(0, power)) * dt / 7200000;
      const ok = dt > 0 && dt <= STALE_MS, peak = ok ? wh * peakShare(m.read.ts, now, this.contract(m)) : 0;
      for (const w of slots) { w.ms = (w.ms || 0) + (ok ? dt : 0); if (ok) { w.wh += wh; w.peakWh += peak; } }
      m.read = { ts: now, w: power };
      m.lastTotal = null; delete this.saved[m.cfg.id];
    } else m.read = null;
    // Énergie d'après le compteur cumulé du module : un arrêt de la plateforme n'en fait pas perdre
    const { total } = r;
    if (total !== null) {
      if (m.lastTotal !== null && total >= m.lastTotal && now > m.lastTs) {
        const wh = total - m.lastTotal, peak = wh * peakShare(m.lastTs, now, this.contract(m));
        for (const w of slots) { w.wh += wh; w.peakWh += peak; }
      }
      m.lastTotal = total; m.lastTs = now;
      this.saved[m.cfg.id] = { total, ts: now, src: r.src, ...(r.ret !== null ? { ret: r.ret } : {}) };
      this.persist();
    }
  }

  persist(force = false) {
    if (!force && Date.now() - this.savedAt < 60000) return;
    this.savedAt = Date.now();
    try { fs.mkdirSync(path.dirname(this.stateFile), { recursive: true }); depot.ecrire(this.stateFile, JSON.stringify(this.saved)); } catch { /* disque plein ou lecture seule */ }
  }

  record(w) {
    return { ts: w.ts, avgW: Math.round(w.sum / w.n), maxW: Math.round(w.max), wh: round(w.wh, 2), peakWh: round(w.peakWh, 2), span: w.last - w.first, ...(w.ms != null ? { ms: w.ms } : {}),
      ...(w.vaN ? { va: Math.round(w.vaSum / w.vaN) } : {}), ...(w.imb != null ? { imb: w.imb } : {}), ...(w.ret != null ? { ret: round(w.ret, 2) } : {}),
      ...(w.ph?.some((f) => f.some(([, n]) => n)) ? { ph: w.ph.map((f) => f.map(([sum, n], j) => (n ? round(sum / n, j === 1 ? 1 : 2) : null))) } : {}) };
  }

  // Tranche en cours (m.current sur 10 min, m.fine sur 5 min) ; la précédente est fermée et gardée
  slot(m, key, size, now) {
    const start = Math.floor(now / size) * size;
    if (m[key] && m[key].ts !== start) this.close(m, key);
    return m[key] || (m[key] = { ts: start, first: now, last: now, sum: 0, n: 0, max: 0, wh: 0, peakWh: 0, vaSum: 0, vaN: 0, imb: null });
  }

  close(m, key) {
    const r = this.record(m[key]);
    m[key] = null;
    if (key === 'current') m.windows.push(r); else m.fineSince ??= r.ts;
    try { fs.mkdirSync(this.dir, { recursive: true }); depot.ajouter(key === 'current' ? this.file(m.cfg.id) : this.fineFile(m.cfg.id), `${JSON.stringify(r)}\n`); } catch { /* disque plein */ }
  }

  // Chiffres d'une période [from, to[
  period(m, from, to, now = Date.now()) {
    const c = this.contract(m), limit = c.subscribedKw ? c.subscribedKw * 1000 : null;
    const list = this.between(m, from, to);
    let wh = 0, peakWh = 0, max = null, exceed = 0, pfWh = 0, vah = 0, imbMax = null, imbSum = 0, imbN = 0;
    for (const w of list) {
      wh += w.wh; peakWh += w.peakWh;
      if (w.span < MIN_SPAN_MS) continue;
      if (!max || w.avgW > max.avgW) max = w;
      if (limit && w.avgW > limit) exceed++;
      if (w.va > 0 && w.wh > 0) { pfWh += w.wh; vah += (w.va * (w.ms ?? w.span)) / 3600000; }
      if (w.imb != null) { imbMax = Math.max(imbMax ?? 0, w.imb); imbSum += w.imb; imbN++; }
    }
    const peakKwh = peakWh / 1000, offKwh = Math.max(0, wh - peakWh) / 1000;
    const money = (x) => (x == null ? null : Math.round(x));
    const peakCost = c.peakPrice == null ? null : money(peakKwh * c.peakPrice);
    const offCost = c.offPrice == null ? null : money(offKwh * c.offPrice);
    const fixedCost = c.fixedPerKw == null || !c.subscribedKw ? null : money(c.fixedPerKw * c.subscribedKw);
    const elapsed = Math.max(0, Math.min(to, now) - from);
    return {
      peakKwh: round(peakKwh, 2), offKwh: round(offKwh, 2), kwh: round(wh / 1000, 2),
      maxKw: max ? round(max.avgW / 1000, 1) : null, maxTs: max ? max.ts : null, exceed: limit ? exceed : null,
      pf: vah > 0 ? round(Math.min(1, pfWh / vah), 2) : null, imbMax, imbAvg: imbN ? Math.round(imbSum / imbN) : null,
      peakCost, offCost, fixedCost, cost: peakCost == null || offCost == null ? null : peakCost + offCost + (fixedCost || 0),
      coverage: elapsed ? Math.min(100, Math.round((list.reduce((a, w) => a + covered(w, WINDOW_MS), 0) * 100) / elapsed)) : 0
    };
  }

  // Un résumé par jour local de [from, to[ : énergie, part en pointe, puissance maximale (moyenne sur 10 min), dépassements
  daily(m, from, to, now = Date.now()) {
    const c = this.contract(m), limit = c.subscribedKw ? c.subscribedKw * 1000 : null;
    const list = this.between(m, from, to);
    const days = [];
    for (let t = from; t < to; ) {
      const next = new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate() + 1).getTime();
      const w = list.filter((x) => x.ts >= t && x.ts < next);
      let wh = 0, peakWh = 0, max = null, exceed = 0;
      for (const x of w) {
        wh += x.wh; peakWh += x.peakWh;
        if (x.span < MIN_SPAN_MS) continue;
        if (!max || x.avgW > max.avgW) max = x;
        if (limit && x.avgW > limit) exceed++;
      }
      days.push({ ts: t, measured: w.length > 0, kwh: round(wh / 1000, 2), peakKwh: round(peakWh / 1000, 2), offKwh: round(Math.max(0, wh - peakWh) / 1000, 2),
        maxKw: max ? round(max.avgW / 1000, 1) : null, maxTs: max ? max.ts : null, exceed, windows: w.length, future: t > now });
      t = next;
    }
    return days;
  }

  // Détail par phase d'une tranche : [{ kw, v, a }], une ligne par phase du type choisi. null si la tranche ne l'a pas : mesurée avant que
  // ce détail soit gardé, ou avec l'autre type de compteur. Jamais reconstitué d'après le total.
  phasesIn(m, w, size = WINDOW_MS) {
    return w?.ph?.length === phasesOf(m.cfg) && w.span >= size / 2 ? w.ph.map((f) => Object.fromEntries(PHASE_KEYS.map((k, j) => [k, f[j] ?? null]))) : null;
  }

  // Chaque phase sur [from, to[, d'après les moyennes de 10 min : puissance (kW), tension (V), courant (A), puissance par heure du jour ;
  // null si aucune tranche n'a ce détail
  phaseStats(m, from, to, now = Date.now()) {
    const list = this.between(m, from, to);
    const l = list.map((w) => ({ hour: new Date(w.ts).getHours(), f: this.phasesIn(m, w) })).filter((x) => x.f);
    if (!l.length) return null;
    const avg = (x) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null), of = (i, k, h) => l.filter((x) => h == null || x.hour === h).map((x) => x.f[i][k]).filter((x) => x != null);
    return { windows: l.length, rows: phaseNames(phasesOf(m.cfg)).map((name, i) => {
      const kw = of(i, 'kw'), v = of(i, 'v'), a = of(i, 'a'), max = (x) => (x.length ? Math.max(...x) : null);
      return { name, avgKw: round(avg(kw), 2), maxKw: max(kw), vMin: v.length ? Math.min(...v) : null, vMax: max(v), avgA: round(avg(a), 2), maxA: max(a),
        hours: Array.from({ length: 24 }, (_, h) => round(avg(of(i, 'kw', h)), 2)) };
    }) };
  }

  // Courbe : une valeur par tranche de 10 min de [from, to[ (moyenne et maximum du total, en kW, et chaque phase) ; null = tranche non mesurée
  curve(m, from, to, now = Date.now()) {
    const list = this.between(m, from, to);
    const by = new Map(list.map((w) => [w.ts, w]));
    const out = [];
    for (let t = Math.ceil(from / WINDOW_MS) * WINDOW_MS; t < to && t <= now; t += WINDOW_MS) {
      const w = by.get(t);
      out.push({ ts: t, avgKw: w && w.span >= MIN_SPAN_MS ? round(w.avgW / 1000, 2) : null, maxKw: w && w.span >= MIN_SPAN_MS ? round(w.maxW / 1000, 2) : null, phases: this.phasesIn(m, w) });
    }
    return out;
  }

  // Profil par heure du jour sur [from, to[ : puissance moyenne (des moyennes de 10 min) et maximale de chaque heure, en kW
  profile(m, from, to, now = Date.now()) {
    const list = this.between(m, from, to).filter((w) => w.span >= MIN_SPAN_MS);
    return Array.from({ length: 24 }, (_, h) => {
      const w = list.filter((x) => new Date(x.ts).getHours() === h);
      return { hour: h, n: w.length, avgKw: w.length ? round(w.reduce((a, x) => a + x.avgW, 0) / w.length / 1000, 2) : null,
        maxKw: w.length ? round(Math.max(...w.map((x) => x.avgW)) / 1000, 2) : null };
    });
  }

  // Puissance moyenne sur la dernière minute, en kW ; null sans mesure récente. Compteur lu après coup : sa dernière mesure connue
  recentKw(m, now = Date.now()) {
    if (m.client?.delayed) return this.fresh(m, now) && m.power != null ? m.power / 1000 : null;
    const s = m.samples.filter((x) => now - x[0] < AVG_MS);
    return m.online && s.length ? s.reduce((a, x) => a + x[1], 0) / s.length / 1000 : null;
  }

  // Mesure encore valable : 2 min pour un compteur interrogé en direct, une heure et une lecture pour un compteur lu après coup
  fresh(m, now) { return m.online && now - m.lastSeen < (m.client?.delayed ? differe.HOLD_MS + differe.READ_MS : STALE_MS); }

  view(id, now = Date.now()) {
    const m = this.get(id), c = this.contract(m), kw = this.recentKw(m, now);
    const link = this.linkState(m.cfg);
    const d = new Date(now), month = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const fresh = this.fresh(m, now);
    return {
      id, name: m.cfg.name, online: fresh, state: fresh ? 'ok' : link?.state === 'waiting' ? 'waiting' : m.lastError ? 'offline' : 'wait',
      lastSeen: m.lastSeen, lastError: m.lastError, link,
      powerKw: fresh && m.power != null ? round(m.power / 1000, 2) : null, avgKw: fresh ? round(kw, 2) : null,
      pct: fresh && kw != null && c.subscribedKw ? Math.round((kw / c.subscribedKw) * 100) : null,
      phaseCount: phasesOf(m.cfg), phases: fresh ? m.phases : [], extra: fresh ? this.extraView(m, c) : null, contract: c, currency: this.currency(),
      ...(m.client?.delayed ? { delayed: true, countedTo: m.countedTo ?? null } : {}),
      month: this.period(m, month, now + 1, now), today: this.period(m, day, now + 1, now), week: this.week(m, now)
    };
  }

  // Maximum des 7 derniers jours
  week(m, now) { const p = this.period(m, now - 7 * 86400000, now + 1, now); return { maxKw: p.maxKw, maxTs: p.maxTs }; }

  // Mesures du moment ; les seuils du facteur de puissance et du déséquilibre n'existent que s'ils sont réglés (aucune valeur supposée)
  extraView(m, c) {
    const imbalancePct = this.imbalance(m.phases);
    const pfs = m.phases.map((f) => f.pf).filter((x) => x != null), vs = m.phases.map((f) => f.v).filter((x) => x != null);
    const pfMin = pfs.length ? Math.min(...pfs) : null;
    return { ...m.extra, imbalancePct, pfMin, vMin: vs.length ? Math.min(...vs) : null,
      pfLow: c.pfMin != null && pfMin != null ? pfMin < c.pfMin : null, imbalanceHigh: c.imbalanceMaxPct != null && imbalancePct != null ? imbalancePct > c.imbalanceMaxPct : null };
  }

  // Déséquilibre des courants : écart maximal à la moyenne, en % de la moyenne ; rien sous 1 A de moyenne (bruit de mesure)
  imbalance(phases) {
    const a = phases.map((f) => f.a).filter((x) => x != null);
    if (a.length < 3) return null;
    const avg = a.reduce((x, y) => x + y, 0) / a.length;
    return avg < 1 ? null : Math.round((Math.max(...a.map((x) => Math.abs(x - avg))) / avg) * 100);
  }

  alerts(now = Date.now()) {
    const out = [];
    for (const m of this.live.values()) {
      const { id, name } = m.cfg, c = this.contract(m), kw = this.recentKw(m, now);
      if (!m.online) {
        m.level = null;
        if (m.lastError && this.linkState(m.cfg)?.state !== 'waiting') out.push({ level: 'critical', deviceId: id, title: m.refused ? `Lecture de ${name} refusée` : `${name} injoignable`, text: m.lastError, action: null });
        continue;
      }
      if (!c.subscribedKw || kw == null) { m.level = null; continue; }
      const pct = (kw / c.subscribedKw) * 100;
      // Une alerte levée ne tombe qu'à 3 points sous son seuil : pas de clignotement
      const over = pct > 100 || (m.level === 'over' && pct > 100 - HYST_PCT);
      const near = pct >= c.alertPct || (m.level && pct > c.alertPct - HYST_PCT);
      m.level = over ? 'over' : near ? 'near' : null;
      if (!m.level) continue;
      const when = m.client?.delayed ? `à la mesure de ${new Date(m.lastSeen).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : 'sur la dernière minute';
      const text = `${nf(kw)} kW ${when} pour ${nf(c.subscribedKw)} kW souscrits (${Math.round(pct)} %). Arrêtez les équipements non indispensables.`;
      out.push(over ? { level: 'critical', deviceId: id, title: 'Puissance souscrite dépassée', text, action: null }
        : { level: 'warning', deviceId: id, title: 'Puissance proche de la souscription', text, action: null });
    }
    return out;
  }

  // Bilan d'une période, pour chaque compteur qui a des mesures
  report(from, to) {
    return [...this.live.values()].map((m) => ({ id: m.cfg.id, name: m.cfg.name, contract: this.contract(m), currency: this.currency(), ...this.period(m, from, to) }))
      .filter((r) => r.kwh > 0 || r.maxKw != null);
  }
}

module.exports = { Meters, checkContract, isPeak, peakShare, phasesOf, phaseNames, checkPhases, readStatus, missingMeasure, covered, DEFAULTS, WINDOW_MS, FINE_MS };
