// Capteurs Bluetooth relayés par un module (composants BTHome du firmware : bthomedevice:2xx pour le capteur,
// bthomesensor:2xx pour chacune de ses mesures). Le capteur est associé au module depuis l'interface web du module ;
// la passerelle lit ensuite ses dernières valeurs. Le firmware 1.3.3 ne les met pas dans Shelly.GetStatus : il faut
// Shelly.GetComponents (dynamic_only, config et status), qui répond par pages de 9 composants (offset, total).
// Vérifié le 9 déc. 2026 sur un 1PM Gen3 (1.3.3) avec un capteur de température et d'humidité et un détecteur de
// mouvement : valeurs déjà mises à l'échelle (26,2 °C ; 37 % ; 96 lx ; true), last_updated_ts en secondes.

const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const path = require('path');

// Mesures connues, d'après le numéro d'objet BTHome (obj_id) : 0x45 et 0x2E sont ceux des capteurs vus sur le terrain
const MEASURE = { 1: 'battery', 2: 'temperature', 69: 'temperature', 3: 'humidity', 46: 'humidity', 5: 'illuminance', 33: 'motion', 58: 'button' };
// silentMin : délai sans aucune réception avant l'alerte « aucune nouvelle ». Le capteur de température envoie environ une
// fois par minute ; le détecteur de mouvement surtout quand il voit un mouvement (une pièce vide peut rester muette
// longtemps, d'où 24 h).
const KINDS = {
  climate: { label: 'Température et humidité', name: 'Capteur de température', silentMin: 30 },
  motion: { label: 'Mouvement et luminosité', name: 'Détecteur de mouvement', silentMin: 24 * 60 },
  other: { label: 'Capteur Bluetooth', name: 'Capteur', silentMin: 60 }
};
const LOW_BATTERY = 20; // %
const HYST = 0.5; // °C : écart pour lever une alerte de température (pas d'alerte qui clignote autour du seuil)

const normAddr = (a) => {
  const h = String(a || '').toLowerCase().replace(/[^0-9a-f]/g, '');
  return h.length === 12 ? h.match(/../g).join(':') : '';
};
// Les noms donnés par le module peuvent contenir les codes « é » au lieu des lettres accentuées
const cleanName = (s) => String(s || '').replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\s+/g, ' ').trim().slice(0, 60);
const kindOf = (m) => ('motion' in m ? 'motion' : 'temperature' in m || 'humidity' in m ? 'climate' : 'other');
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
// Heure donnée par le module (secondes) : retenue seulement si elle est vraisemblable (horloge du module réglée)
const plausible = (sec, now) => sec > 0 && sec * 1000 <= now + 120000 && sec * 1000 > now - 30 * 86400000;
const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const whenFr = (ts) => {
  const d = new Date(ts), today = new Date();
  if (d.toDateString() === today.toDateString()) return `à ${hhmm(ts)}`;
  return `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${hhmm(ts)}`;
};
const httpError = (status, message) => Object.assign(new Error(message), { status });

// Tous les composants ajoutés au module (capteurs Bluetooth et leurs mesures), page après page
async function readComponents(client) {
  const out = [];
  let offset = 0;
  for (let page = 0; page < 20; page++) {
    const r = await client.call('Shelly.GetComponents', { dynamic_only: true, include: ['config', 'status'], offset });
    const list = Array.isArray(r.components) ? r.components : [];
    out.push(...list);
    offset += list.length;
    if (!list.length || offset >= (Number(r.total) || 0)) break;
  }
  return out;
}

// Capteurs du module, regroupés par adresse Bluetooth : nom, signal, pile, mesures (valeur, heure, composant)
function groupByAddr(comps) {
  const m = new Map();
  const get = (addr) => {
    if (!m.has(addr)) m.set(addr, { addr, name: '', rssi: null, battery: null, ts: 0, measures: {} });
    return m.get(addr);
  };
  for (const c of comps) {
    const [type, id] = String(c?.key || '').split(':');
    const cfg = c.config || {}, st = c.status || {}, addr = normAddr(cfg.addr);
    if (!addr) continue;
    if (type === 'bthomedevice') {
      const g = get(addr);
      g.name = cleanName(cfg.name);
      g.rssi = typeof st.rssi === 'number' ? st.rssi : null;
      g.battery = typeof st.battery === 'number' ? st.battery : null;
      g.ts = Number(st.last_updated_ts) || 0;
    } else if (type === 'bthomesensor') {
      const name = MEASURE[cfg.obj_id];
      if (!name) continue;
      const g = get(addr);
      if (g.measures[name]) continue; // même mesure en double (idx > 0) : la première suffit
      g.measures[name] = { value: st.value ?? null, ts: Number(st.last_updated_ts) || 0, comp: Number(id) };
    }
  }
  return m;
}
const valueOf = (g, k) => g.measures[k]?.value;
const batteryOf = (g) => (typeof valueOf(g, 'battery') === 'number' ? valueOf(g, 'battery') : g.battery);

function friendly(e) {
  const msg = String(e?.message || e);
  if (/No handler|\(404\)|\(-114\)/.test(msg)) return "ce module ne relaie pas de capteurs Bluetooth (firmware trop ancien : mettez-le à jour depuis son interface web)";
  return msg;
}

class SensorManager {
  // modules() → [{ host, name, online, client }] : un élément par module (adresse), name = équipements de ce module
  constructor({ config, save, dataDir, bucketMinutes = 5, retentionDays = 30, logEvent, modules, taken }) {
    this.config = config; this.save = save; this.logEvent = logEvent; this.modules = modules; this.taken = taken || (() => false);
    this.dir = path.join(dataDir, 'capteurs');
    fs.mkdirSync(this.dir, { recursive: true });
    this.bucketMin = bucketMinutes;
    this.bucketMs = bucketMinutes * 60000;
    this.retentionMs = retentionDays * 86400000;
    this.rt = new Map(); // id → état lu (valeurs, réception, mouvement, erreur)
    this.series = new Map(); this.cur = new Map(); // historique par tranches
    this.busy = false;
  }

  list() { return Array.isArray(this.config.sensors) ? this.config.sensors : []; }
  get(id) { return this.list().find((c) => c.id === id) || null; }
  has(id) { return Boolean(this.get(id)); }
  state(id) { if (!this.rt.has(id)) this.rt.set(id, {}); return this.rt.get(id); }
  module(host) { return this.modules().find((m) => m.host === host) || null; }

  // ---------- Relevé (appelé après chaque relevé des modules, toutes les 10 s) ----------
  async tick() {
    if (this.busy || !this.list().length) return;
    this.busy = true;
    try {
      const byHost = new Map();
      for (const c of this.list()) { if (!byHost.has(c.host)) byHost.set(c.host, []); byHost.get(c.host).push(c); }
      await Promise.all([...byHost].map(([host, list]) => this.readHost(host, list)));
    } finally { this.busy = false; }
  }

  async readHost(host, list) {
    const mod = this.module(host), now = Date.now();
    // Module retiré ou injoignable : rien n'est demandé, l'alerte du module suffit
    if (!mod || !mod.online) { for (const c of list) this.state(c.id).module = mod ? 'offline' : 'removed'; return; }
    let groups;
    try { groups = groupByAddr(await readComponents(mod.client)); } catch (e) {
      for (const c of list) Object.assign(this.state(c.id), { module: 'ok', error: friendly(e) });
      return;
    }
    for (const c of list) {
      const r = this.state(c.id), g = groups.get(c.addr);
      r.module = 'ok'; r.error = null; r.readAt = now;
      r.missing = !g;
      if (g) this.update(c, r, g, now);
    }
  }

  update(c, r, g, now) {
    // Capteur ajouté avant que le module crée ses mesures (vu sur le terrain juste après l'association) : la sorte suit
    const k = kindOf(g.measures);
    if (c.kind === 'other' && k !== 'other') {
      c.kind = k;
      this.save();
      this.logEvent(c.id, 'settings', `${c.name} : ${KINDS[k].label.toLowerCase()}`, 'mesures reçues du module', null);
    }
    // Réception : quand l'heure du dernier envoi change (heure du module si elle est vraisemblable)
    if (g.ts && g.ts !== r.ts) { r.heardAt = plausible(g.ts, now) ? g.ts * 1000 : r.ts !== undefined ? now : null; r.ts = g.ts; }
    r.rssi = g.rssi;
    r.values = { temperature: num(valueOf(g, 'temperature')), humidity: num(valueOf(g, 'humidity')), illuminance: num(valueOf(g, 'illuminance')), battery: num(batteryOf(g)) };
    const m = valueOf(g, 'motion');
    if (typeof m === 'boolean') {
      const mts = g.measures.motion.ts, at = plausible(mts, now) ? mts * 1000 : null;
      // Heure d'un changement vu par la passerelle ; au premier relevé, « aucun mouvement » n'a pas d'heure connue
      // (heure en secondes : un mouvement fini puis revu dans la même seconde ne change pas l'heure, d'où le test sur la valeur)
      if (m && (mts !== r.motionTs || r.motion === false)) r.motionAt = at ?? now;
      if (!m && r.motion === true) r.quietSince = at ?? now;
      r.motion = m; r.motionTs = mts;
    }
    // Seuils de température, avec un écart pour revenir à la normale
    const t = r.values.temperature;
    if (t == null) r.tempState = null;
    else if (c.tempMax != null && t > c.tempMax) r.tempState = 'high';
    else if (c.tempMin != null && t < c.tempMin) r.tempState = 'low';
    else if (r.tempState === 'high' && (c.tempMax == null || t <= c.tempMax - HYST)) r.tempState = null;
    else if (r.tempState === 'low' && (c.tempMin == null || t >= c.tempMin + HYST)) r.tempState = null;
    // Historique : seulement des mesures fraîches (pas de valeur répétée pendant un silence du capteur)
    const silentMs = (KINDS[c.kind] || KINDS.other).silentMin * 60000;
    if (r.heardAt && now - r.heardAt <= Math.min(silentMs, 30 * 60000)) {
      this.addSample(c.id, { ts: now, ...r.values, motion: typeof m === 'boolean' ? m : null });
    }
    try { this.onUpdate?.(c); } catch (e) { console.error(`Capteurs : ${e.message}`); }
  }

  // ---------- Vues ----------
  view(c, now = Date.now()) {
    const r = this.state(c.id), kind = KINDS[c.kind] ? c.kind : 'other', K = KINDS[kind];
    const since = r.heardAt ?? c.addedAt ?? now;
    const silent = !r.missing && r.module === 'ok' && !r.error && now - since > K.silentMin * 60000;
    const state = r.module === 'removed' ? 'removed' : r.module === 'offline' ? 'module' : r.error ? 'error' : r.missing ? 'missing'
      : r.readAt == null ? 'wait' : silent ? 'silent' : 'ok';
    return {
      id: c.id, name: c.name, site: c.site || 'principal', building: c.building || '', room: c.room || '', kind, kindLabel: K.label,
      addr: c.addr, host: c.host, module: this.module(c.host)?.name || null,
      tempMin: c.tempMin ?? null, tempMax: c.tempMax ?? null, silentMin: K.silentMin,
      state, online: state === 'ok', error: r.error || null,
      values: r.values || { temperature: null, humidity: null, illuminance: null, battery: null },
      motion: typeof r.motion === 'boolean' ? r.motion : null, motionAt: r.motionAt ?? null, quietSince: r.quietSince ?? null,
      rssi: r.rssi ?? null, heardAt: r.heardAt ?? null, tempState: r.tempState || null, addedAt: c.addedAt || null
    };
  }
  publicList() { const now = Date.now(); return this.list().map((c) => this.view(c, now)); }
  // Supervision : ni adresse Bluetooth, ni adresse du module, ni message technique
  frontList() {
    return this.publicList().map(({ addr, host, module, error, rssi, silentMin, addedAt, ...v }) => v);
  }

  alerts() {
    const out = [], now = Date.now();
    for (const c of this.list()) {
      const v = this.view(c, now), mod = v.module || 'le module';
      const a = (level, title, text) => out.push({ level, deviceId: c.id, title, text, action: null });
      if (v.state === 'removed') a('warning', `${c.name} : module relais retiré`, 'Le module qui relayait ce capteur a été retiré de la plateforme : associez le capteur à un autre module, puis ajoutez-le de nouveau.');
      else if (v.state === 'missing') a('warning', `${c.name} : plus associé au module`, `Le module ${mod} ne relaie plus ce capteur. Associez-le de nouveau depuis l'interface web du module, ou retirez-le.`);
      else if (v.state === 'error') a('warning', `${c.name} : lecture impossible`, v.error);
      else if (v.state === 'silent') {
        a('warning', `${c.name} : aucune nouvelle`, `${v.heardAt ? `Dernière mesure reçue ${whenFr(v.heardAt)}` : 'Aucune mesure reçue depuis son ajout'}. Pile vide, ou capteur trop loin du module ${mod}.`);
      }
      if (v.state === 'ok' || v.state === 'silent') {
        if (v.values.battery != null && v.values.battery < LOW_BATTERY) a('warning', `${c.name} : pile faible`, `Pile à ${v.values.battery} %. Remplacez-la avant qu'elle soit vide.`);
        const t = v.values.temperature;
        if (v.state === 'ok' && v.tempState === 'high') a('warning', `${c.name} au-dessus de ${String(c.tempMax).replace('.', ',')} °C`, `${String(t).replace('.', ',')} °C mesurés (seuil réglé dans la fiche du capteur).`);
        if (v.state === 'ok' && v.tempState === 'low') a('warning', `${c.name} en dessous de ${String(c.tempMin).replace('.', ',')} °C`, `${String(t).replace('.', ',')} °C mesurés (seuil réglé dans la fiche du capteur).`);
      }
    }
    return out;
  }

  // ---------- Recherche des capteurs associés aux modules (back-office, ajout) ----------
  async discover() {
    const mods = this.modules(), now = Date.now(), sensors = [], errors = [];
    await Promise.all(mods.map(async (m) => {
      if (!m.online) { errors.push({ module: m.name, error: 'module injoignable' }); return; }
      try {
        for (const g of groupByAddr(await readComponents(m.client)).values()) {
          const kind = kindOf(g.measures), known = this.list().find((c) => c.addr === g.addr);
          sensors.push({
            addr: g.addr, host: m.host, module: m.name, name: g.name || KINDS[kind].name, kind, kindLabel: KINDS[kind].label,
            values: { temperature: num(valueOf(g, 'temperature')), humidity: num(valueOf(g, 'humidity')), illuminance: num(valueOf(g, 'illuminance')), battery: num(batteryOf(g)) },
            motion: typeof valueOf(g, 'motion') === 'boolean' ? valueOf(g, 'motion') : null,
            rssi: g.rssi, heardAt: plausible(g.ts, now) ? g.ts * 1000 : null, known: known ? known.name : null
          });
        }
      } catch (e) { errors.push({ module: m.name, error: friendly(e) }); }
    }));
    sensors.sort((a, b) => (a.known ? 1 : 0) - (b.known ? 1 : 0) || a.name.localeCompare(b.name, 'fr'));
    return { sensors, errors, modules: mods.length };
  }

  // ---------- Ajout, fiche, retrait ----------
  async add(b, actor) {
    const addr = normAddr(b?.addr), host = String(b?.host || '');
    if (!addr) throw httpError(400, 'Adresse du capteur manquante');
    const m = this.module(host);
    if (!m) throw httpError(400, 'Module relais inconnu');
    const dup = this.list().find((c) => c.addr === addr);
    if (dup) throw httpError(409, `Ce capteur est déjà ajouté : ${dup.name}`);
    if (!m.online) throw httpError(502, `Le module ${m.name} est injoignable : impossible de vérifier le capteur`);
    let g;
    try { g = groupByAddr(await readComponents(m.client)).get(addr); } catch (e) { throw httpError(502, `Module ${m.name} : ${friendly(e)}`); }
    if (!g) throw httpError(400, `Ce capteur n'est pas associé au module ${m.name}`);
    const kind = kindOf(g.measures);
    const name = cleanName(b.name) || g.name || KINDS[kind].name;
    let id = `capteur-${slug(name) || 'bluetooth'}`;
    for (let n = 2; this.has(id) || this.taken(id); n++) id = `capteur-${slug(name) || 'bluetooth'}-${n}`;
    const c = { id, name, addr, host, kind, building: clean(b.building), room: clean(b.room), addedAt: Date.now() };
    if (!Array.isArray(this.config.sensors)) this.config.sensors = [];
    this.config.sensors.push(c);
    this.save();
    this.logEvent(id, 'added', `${name} ajouté à la plateforme`, `${KINDS[kind].label} · relayé par ${m.name}`, actor);
    this.update(c, this.state(id), g, Date.now());
    Object.assign(this.state(id), { module: 'ok', readAt: Date.now(), missing: false });
    return this.view(c);
  }

  settings(id, b, actor) {
    const c = this.get(id);
    if (!c) throw httpError(404, 'Capteur inconnu');
    const next = { ...c };
    if (b.name !== undefined) { const n = cleanName(b.name); if (!n) throw httpError(400, 'Nom manquant'); next.name = n; }
    if (b.building !== undefined) next.building = clean(b.building);
    if (b.room !== undefined) next.room = clean(b.room);
    if (b.site !== undefined) { if (b.site) next.site = String(b.site); else delete next.site; } // site vérifié par server.js
    for (const k of ['tempMin', 'tempMax']) {
      if (b[k] === undefined) continue;
      if (b[k] === null || b[k] === '') { delete next[k]; continue; }
      const v = Number(String(b[k]).replace(',', '.'));
      if (!Number.isFinite(v) || v < -40 || v > 80) throw httpError(400, 'Seuil de température entre −40 et 80 °C');
      next[k] = round(v, 1);
    }
    if (next.tempMin != null && next.tempMax != null && next.tempMin >= next.tempMax) throw httpError(400, 'Le seuil bas doit être inférieur au seuil haut');
    const changed = JSON.stringify(next) !== JSON.stringify(c);
    if (changed) {
      Object.keys(c).forEach((k) => delete c[k]); Object.assign(c, next);
      this.save();
      const lims = [c.tempMin != null && `mini ${c.tempMin} °C`, c.tempMax != null && `maxi ${c.tempMax} °C`].filter(Boolean).join(', ');
      this.logEvent(id, 'settings', `${c.name} : fiche modifiée`, [[c.building, c.room].filter(Boolean).join(' › '), lims].filter(Boolean).join(' · '), actor);
      this.state(id).tempState = null; // seuils changés : l'alerte est réévaluée au prochain relevé
    }
    return this.view(c);
  }

  remove(id, actor) {
    const c = this.get(id);
    if (!c) throw httpError(404, 'Capteur inconnu');
    this.config.sensors = this.list().filter((x) => x.id !== id);
    this.save();
    const cur = this.cur.get(id); if (cur) this.finalize(id, cur);
    this.rt.delete(id); this.series.delete(id); this.cur.delete(id);
    this.logEvent(id, 'removed', `${c.name} retiré de la plateforme`, '', actor);
    return c;
  }

  // ---------- Historique par tranches (5 min) : data/capteurs/<id>.jsonl ----------
  file(id) { return path.join(this.dir, `${id}.jsonl`); }
  load(id) {
    if (this.series.has(id)) return;
    const list = [], f = this.file(id), min = Date.now() - this.retentionMs;
    if (depot.existe(f)) {
      for (const line of depot.lire(f, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { const b = JSON.parse(line); if (b.ts >= min) list.push(b); } catch { /* ligne abîmée ignorée */ }
      }
    }
    this.series.set(id, list);
  }
  addSample(id, s) {
    this.load(id);
    const start = Math.floor(s.ts / this.bucketMs) * this.bucketMs;
    let cur = this.cur.get(id);
    if (cur && cur.ts !== start) { this.finalize(id, cur); cur = null; }
    if (!cur) { cur = { ts: start, t: [0, 0], h: [0, 0], lx: [0, 0], mv: [0, 0] }; this.cur.set(id, cur); }
    const add = (k, v) => { if (typeof v === 'number') { cur[k][0] += v; cur[k][1] += 1; } };
    add('t', s.temperature); add('h', s.humidity); add('lx', s.illuminance);
    if (typeof s.motion === 'boolean') add('mv', s.motion ? 1 : 0);
  }
  summarize(cur, partial) {
    const avg = (p, d) => (p[1] ? round(p[0] / p[1], d) : null);
    // mv : minutes de la tranche pendant lesquelles le capteur signalait un mouvement
    return { ts: cur.ts, t: avg(cur.t, 1), h: avg(cur.h, 0), lx: avg(cur.lx, 0), mv: cur.mv[1] ? round((cur.mv[0] / cur.mv[1]) * this.bucketMin, 1) : null, ...(partial ? { partial: true } : {}) };
  }
  finalize(id, cur) {
    this.load(id);
    const b = this.summarize(cur, false), list = this.series.get(id);
    list.push(b);
    try { depot.ajouter(this.file(id), JSON.stringify(b) + '\n'); } catch { /* disque plein ou lecture seule */ }
    const min = Date.now() - this.retentionMs;
    while (list.length && list[0].ts < min) list.shift();
  }
  history(id, sinceTs) {
    this.load(id);
    const out = this.series.get(id).filter((b) => b.ts >= sinceTs), cur = this.cur.get(id);
    if (cur && cur.ts >= sinceTs) out.push(this.summarize(cur, true));
    return out;
  }
}

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);

module.exports = { SensorManager, KINDS, readComponents, groupByAddr, normAddr, cleanName };
