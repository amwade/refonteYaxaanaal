'use strict';
// Scènes rapides : quatre scènes fixes par site, réglées par un gestionnaire, qui allument ou éteignent des équipements et, pour la
// nuit et l'absence, arment une centrale. Une scène pas encore réglée ne commande rien. Elle s'applique une fois, à la demande :
// aucun nouvel essai, et un équipement protégé par un code de commande n'est jamais commandé.
const path = require('path');
const depot = require('../../../core/repository/stockage');
const { scrub: noIp } = require('../../sites/service/console');
const { TYPE_PHRASE } = require('./scenarios');

// suggest : réglage proposé à l'écran, jamais appliqué tant qu'il n'est pas enregistré
const SCENES = [
  { id: 'arrival', name: 'Retour à la maison', detail: 'Lumières et confort', suggest: { on: ['light'] } },
  { id: 'night', name: 'Mode nuit', detail: 'Éclairage réduit', arms: true, suggest: { off: ['light'] } },
  { id: 'away', name: 'Mode absence', detail: 'Éteindre et armer', arms: true, suggest: { off: ['light', 'ac'], arm: true } },
  { id: 'eco', name: 'Éco énergie', detail: 'Réduire les usages', suggest: { off: ['ac'] } }
];
const CODE_LOCK = 'protégé par un code de commande';
const httpError = (status, message, plus) => Object.assign(new Error(message), { status, ...plus });
const some = (n, un, des) => `${n} ${n > 1 ? des : un}`;
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} et ${a.at(-1)}` : a[0] || '');
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const used = (side) => side.types.length + side.devices.length > 0;
const configured = (s) => Boolean(s.arm) || used(s.on) || used(s.off);
const typeOf = (dev) => dev.cfg.type || 'other';
const aimed = (side, dev) => side.types.includes(typeOf(dev)) || side.devices.includes(dev.cfg.id);

class Scenes {
  // devices() : Map de la passerelle ; sites : LocalSites ; alarms() : AlarmManager ; switchDevice(dev, on, label, origin, who)
  constructor({ config, save, file, logEvent, devices, hasRelay, switchDevice, sites, alarms, typeLabels, now = Date.now }) {
    Object.assign(this, { config, save, file, logEvent, devices, hasRelay, switchDevice, sites, alarms, typeLabels, now });
    this.running = new Set(); // sites où une scène est en cours
    this.state = {}; // { [site]: { active, last: { [scène]: { at, by, ok, result } } } }
    try { const s = JSON.parse(depot.lire(file, 'utf8')); if (s && typeof s === 'object' && !Array.isArray(s)) this.state = s; } catch { /* aucune scène appliquée */ }
  }
  persist() { try { depot.ecrire(this.file, JSON.stringify(this.state), { mode: 0o600 }); } catch (e) { console.error(`Scènes : dernière exécution non enregistrée (${e.message})`); } }
  def(id) {
    const def = SCENES.find((s) => s.id === id);
    if (!def) throw httpError(404, 'Scène inconnue');
    return def;
  }
  // Équipements commandables du site
  scope(site) { return [...this.devices().values()].filter((d) => this.hasRelay(d) && this.sites.of(d.cfg) === site); }
  central(site, id) { const al = this.alarms().alarms.get(id); return al && this.sites.of(al.cfg) === site ? al : null; }
  // Réglage enregistré, sans les équipements retirés depuis (ou passés sur un autre site)
  setting(site, id) {
    const s = this.config.scenes?.[site]?.[id], here = new Set(this.scope(site).map((d) => d.cfg.id));
    const side = (x) => ({ types: [...(x?.types || [])], devices: (x?.devices || []).filter((d) => here.has(d)) });
    return { on: side(s?.on), off: side(s?.off), arm: s?.arm ? { ...s.arm } : null };
  }

  // ---------- Réglage ----------
  check(site, def, b) {
    const here = this.scope(site), known = new Map(here.map((d) => [d.cfg.id, d]));
    const ids = (v) => {
      if (v == null) return [];
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw httpError(400, 'Réglage de la scène invalide');
      return [...new Set(v)];
    };
    const side = (x) => {
      if (x != null && (typeof x !== 'object' || Array.isArray(x))) throw httpError(400, 'Réglage de la scène invalide');
      const types = ids(x?.types), devices = ids(x?.devices);
      if (types.some((t) => !Object.hasOwn(this.typeLabels, t))) throw httpError(400, "Type d'équipement inconnu");
      if (devices.some((d) => !known.has(d))) throw httpError(400, 'Équipement inconnu sur ce site, ou sans relais');
      return { types, devices };
    };
    const on = side(b.on), off = side(b.off), same = on.types.find((t) => off.types.includes(t));
    if (same) throw httpError(400, `« ${this.typeLabels[same]} » ne peut pas être à la fois allumé et éteint`);
    const both = here.find((d) => aimed(on, d) && aimed(off, d));
    if (both) throw httpError(400, `« ${both.cfg.name} » ne peut pas être à la fois allumé et éteint`);
    return { on, off, arm: b.arm == null ? null : this.checkArm(site, def, b.arm) };
  }
  checkArm(site, def, a) {
    if (!def.arms) throw httpError(400, "Cette scène n'arme pas d'alarme");
    const al = typeof a === 'object' && this.central(site, a.alarm);
    if (!al) throw httpError(400, "Centrale d'alarme inconnue sur ce site");
    if (!['away', 'stay'].includes(a.mode)) throw httpError(400, 'Armement total ou partiel (mode : away ou stay)');
    const subsystem = a.subsystem === 'all' ? 'all' : Number(a.subsystem);
    if (subsystem !== 'all' && !al.subsystems.some((s) => s.id === subsystem)) throw httpError(400, 'Partition inconnue sur cette centrale');
    return { alarm: al.cfg.id, subsystem, mode: a.mode };
  }
  // limited : compte qui ne voit que l'état de l'alarme depuis Internet, il ne touche pas à une scène qui arme
  configure(site, id, b, { by = '', limited = false } = {}) {
    const def = this.def(id), next = this.check(site, def, b), prev = this.setting(site, id);
    if (limited && (next.arm || prev.arm)) throw this.restricted();
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    const all = (this.config.scenes ||= {}), mine = (all[site] ||= {});
    if (configured(next)) mine[id] = next;
    else {
      delete mine[id];
      if (!Object.keys(mine).length) delete all[site];
      if (!Object.keys(all).length) delete this.config.scenes;
      if (this.state[site]?.active === id) { this.state[site].active = null; this.persist(); }
    }
    this.save();
    this.logEvent('scenes', 'site', `Scène « ${def.name} » ${configured(next) ? 'réglée' : 'vidée'}`, [this.place(site), this.describe(site, next)].filter(Boolean).join(' · '), by);
  }
  restricted() { return httpError(403, "Cette scène arme l'alarme, que votre compte ne commande pas depuis Internet", { restricted: true }); }
  place(site) { return this.sites.multi ? this.sites.name(site) : ''; }
  forget(site) {
    if (this.config.scenes?.[site]) { delete this.config.scenes[site]; if (!Object.keys(this.config.scenes).length) delete this.config.scenes; this.save(); }
    if (this.state[site]) { delete this.state[site]; this.persist(); }
  }

  // ---------- Vue ----------
  describe(site, s) {
    const here = this.scope(site);
    const side = (x) => {
      const names = here.filter((d) => x.devices.includes(d.cfg.id) && !x.types.includes(typeOf(d))).map((d) => `« ${d.cfg.name} »`);
      return list([...x.types.map((t) => `${TYPE_PHRASE[t] || this.typeLabels[t]} (${here.filter((d) => typeOf(d) === t).length})`), ...(names.length > 2 ? [`${names.length} équipements choisis`] : names)]);
    };
    const parts = [];
    if (used(s.on)) parts.push(`allume ${side(s.on)}`);
    if (used(s.off)) parts.push(`éteint ${side(s.off)}`);
    if (s.arm) parts.push(!this.central(site, s.arm.alarm) ? "arme l'alarme (centrale retirée)" : s.arm.mode === 'stay' ? "arme l'alarme en mode partiel" : "arme l'alarme");
    return cap1(parts.join(', '));
  }
  view(site, full = true) {
    const here = this.scope(site), st = this.state[site] || {}, centrals = [...this.alarms().alarms.values()].filter((al) => this.sites.of(al.cfg) === site);
    const count = (t) => here.filter((d) => typeOf(d) === t).length;
    const offered = (types = []) => ({ types: types.filter(count), devices: [] });
    const scenes = SCENES.map((def) => {
      const s = this.setting(site, def.id), last = st.last?.[def.id] || null;
      return { id: def.id, name: def.name, detail: def.detail, configured: configured(s), description: this.describe(site, s), ...s, needsCode: Boolean(s.arm && this.central(site, s.arm.alarm)),
        suggested: { on: offered(def.suggest.on), off: offered(def.suggest.off), arm: def.suggest.arm && centrals.length ? { alarm: centrals[0].cfg.id, subsystem: 'all', mode: 'away' } : null },
        active: st.active === def.id, last: last && { at: last.at, ...(full && { by: last.by }), ok: last.ok, result: last.result } };
    });
    const types = Object.keys(this.typeLabels).filter((t) => count(t) || scenes.some((s) => s.on.types.includes(t) || s.off.types.includes(t)));
    return { site, scenes, options: { types: types.map((t) => ({ id: t, label: this.typeLabels[t], count: count(t) })),
      devices: here.map((d) => ({ id: d.cfg.id, name: d.cfg.name, type: typeOf(d), room: d.cfg.room || '', building: d.cfg.building || '' })),
      alarms: centrals.map((al) => ({ id: al.cfg.id, name: al.cfg.name, subsystems: al.subsystems.map((s) => ({ id: s.id, name: s.name })) })) } };
  }

  // ---------- Exécution ----------
  // by : auteur pour le journal ; name : son nom, seul gardé dans « dernière exécution »
  async run(site, id, { code, by = '', name = '', limited = false } = {}) {
    const def = this.def(id), s = this.setting(site, id);
    if (!configured(s)) throw httpError(409, `La scène « ${def.name} » n'est pas encore réglée`);
    if (s.arm && limited) throw this.restricted();
    if (this.running.has(site)) throw httpError(409, 'Une scène est déjà en cours sur ce site');
    const al = s.arm && this.central(site, s.arm.alarm);
    // Même contrôle et mêmes blocages que la commande d'alarme ; sans code valable, rien n'est commandé
    if (al) try { this.alarms().checkCode(al, code, by); } catch (e) { throw httpError(e.status === 400 ? 403 : e.status, e.message, { reason: 'code' }); }
    this.running.add(site);
    try {
      const alarm = !s.arm ? { armed: null, text: '' } : al ? await this.arm(al, s.arm, code, by) : { armed: false, text: 'alarme non armée : centrale retirée de la plateforme' };
      const label = `scène « ${def.name} »`;
      const res = await Promise.all(this.scope(site).filter((d) => aimed(s.on, d) || aimed(s.off, d)).map(async (dev) => {
        const on = aimed(s.on, dev), who = { id: dev.cfg.id, name: dev.cfg.name };
        if (dev.cfg.codeHash) return { skipped: { ...who, reason: CODE_LOCK } };
        if (on && aimed(s.off, dev)) return { skipped: { ...who, reason: 'à la fois dans les équipements à allumer et à éteindre' } }; // son type a changé après le réglage
        if (!dev.online || !dev.status) return { failed: { ...who, error: 'injoignable' } };
        if (dev.status.output === on) return { already: true };
        if (!on && dev.cfg.guard) return { skipped: { ...who, reason: 'protégé contre les arrêts automatiques' } };
        try { await this.switchDevice(dev, on, label, 'remote', by); return { done: on ? 'on' : 'off' }; } catch (e) { return { failed: { ...who, error: noIp(e.message) } }; }
      }));
      const n = (k) => res.filter(k).length, on = n((r) => r.done === 'on'), off = n((r) => r.done === 'off'), already = n((r) => r.already);
      const failed = res.flatMap((r) => r.failed || []), skipped = res.flatMap((r) => r.skipped || []), ok = !failed.length && alarm.armed !== false;
      const result = [on && some(on, 'équipement allumé', 'équipements allumés'), off && some(off, 'équipement éteint', 'équipements éteints'), alarm.text, already && `${already} déjà dans l'état voulu`,
        failed.length && `${failed.length} en échec (${list(failed.map((f) => f.name))})`, skipped.length && some(skipped.length, 'non commandé', 'non commandés')].filter(Boolean).join(', ') || 'aucun équipement concerné';
      const st = (this.state[site] ||= { active: null, last: {} });
      if (on || off || already || alarm.armed) st.active = id; // rien n'a répondu : la scène précédente reste celle en place
      st.last = { ...st.last, [id]: { at: this.now(), by: name, ok, result } };
      this.persist();
      this.logEvent('scenes', ok ? 'scenario' : 'error', `Scène « ${def.name} »${ok ? '' : ' : en partie en échec'}`, [this.place(site), result].filter(Boolean).join(' · '), by);
      return { ok, result, done: on + off, already, failed, skipped, armed: alarm.armed };
    } finally { this.running.delete(site); }
  }
  // Un échec n'arrête pas la scène : les équipements sont commandés quand même et l'échec est dit
  async arm(al, { subsystem, mode }, code, by) {
    // Déjà armée comme demandé : pas de nouvelle commande (la centrale pourrait la refuser et faire croire à un échec). Seulement
    // d'après un relevé commencé ici : une alarme désarmée il y a une seconde doit être réarmée.
    const settled = async () => { while (al.busy) await new Promise((r) => setTimeout(r, 50)); };
    let asked = Infinity;
    if (al.online) { await settled(); asked = Date.now(); await this.alarms().poll(al); await settled(); } // connue injoignable : la commande seule, sans attendre deux fois
    const aim = al.subsystems.filter((s) => subsystem === 'all' || s.id === subsystem);
    if (al.lastSeen >= asked && aim.length && aim.every((s) => s.arming === mode)) return { armed: true, text: 'alarme déjà armée' };
    try { await this.alarms().command(al.cfg.id, { action: 'arm', subsystem, mode, code }, by); return { armed: true, text: mode === 'stay' ? 'alarme armée en mode partiel' : 'alarme armée' }; } catch (e) { return { armed: false, text: `alarme non armée : ${noIp(e.message)}` }; }
  }
}

Object.assign(exports, { Scenes, SCENES });

exports.demarrer = (app) => {
  app.scenes = new Scenes({ config: app.config, save: app.saveConfig, file: path.join(app.DATA_DIR, 'scenes.json'), logEvent: app.logEvent, devices: () => app.devices, hasRelay: app.hasRelay,
    switchDevice: app.switchDevice, sites: app.localSites, alarms: () => app.alarms, typeLabels: app.TYPE_LABEL });
};
