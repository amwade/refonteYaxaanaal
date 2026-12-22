// Arrêts copiés dans le module (lot 4 des modules par Internet, description validée par l'utilisateur le 11 déc. 2026).
//
// Les arrêts des plannings (lib/plannings.js) partent de la passerelle : Internet coupé pour un module raccordé par
// Internet, PC de la passerelle arrêté ou en veille pour un module du réseau local, et rien ne part. Avec la case « Copier
// aussi les arrêts dans le module » (cfg.copyOffs, choix de l'utilisateur pour cet équipement), les arrêts des 7 prochains
// jours sont aussi écrits dans le module (Schedule.*), qui éteint alors seul.
//  - Arrêts seulement, jamais d'allumage (un allumage sans surveillance est un risque, pas une économie).
//  - 1 min après l'heure de la passerelle (AFTER_MS) : en temps normal la passerelle éteint d'abord (journal, économies
//    comptées) et le module ne change rien à un relais déjà éteint. Un arrêt fait par le module seul n'est pas compté dans
//    les économies (source « loopback », relevée sur un vrai module, comme pour une programmation faite dans l'application
//    du fabricant).
//  - Un planning par heure du module : « 0 31 18 * * 1,2,3,4,5 » (secondes, minutes, heures, jour, mois, jours de la
//    semaine, 0 = dimanche), à l'heure locale du module (décalage sys.utc_offset relevé avec l'état).
//  - 20 plannings au plus par module (documentation du fabricant), partagés avec ceux de son application : la passerelle ne
//    touche qu'aux siens (identifiants gardés dans cfg.moduleJobs), jamais Schedule.DeleteAll. Pas assez de place : rien
//    n'est écrit, message sur la fiche.
//  - Tenus à jour à chaque passage : fenêtre glissante de 7 jours (horaires du site, jours fériés, périodes, planning, arrêt
//    quotidien). Changement fait ailleurs (sys.schedule_rev) : relecture, et les siens modifiés ou effacés sont recopiés.
//  - Case décochée, planning retiré, équipement retiré : ses plannings sont retirés du module.
// Limite : le module suit son horloge ; après une coupure de courant sans Internet il n'a sans doute plus l'heure
// (sys.unixtime null) et ses plannings ne partent pas avant le retour d'Internet (à vérifier sur un vrai module).

const WINDOW_MS = 7 * 86400000;
const AFTER_MS = 60000;
const MAX_JOBS = 20;
const TICK_MS = 60000;
const RETRY_MS = 10 * 60000;
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const TIMESPEC_RE = /^0 (\d{1,2}) (\d{1,2}) \* \* (\*|[0-6](?:,[0-6]){0,6})$/;

// Heure du module pour une action de la passerelle (ts absolu), arrêt décalé de AFTER_MS
function moduleTime(ts, offsetSec) {
  const d = new Date(ts + AFTER_MS + offsetSec * 1000);
  return { min: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay() };
}
const offCall = (switchId) => ({ method: 'Switch.Set', params: { id: switchId, on: false } });

// Plannings voulus pour un canal : arrêts de la fenêtre (actions de lib/plannings.js) regroupés par heure du module
function wantedJobs(actions, { offsetSec = 0, switchId = 0 } = {}) {
  const byMin = new Map();
  for (const a of actions) {
    if (a.on) continue;
    const t = moduleTime(a.ts, offsetSec);
    if (!byMin.has(t.min)) byMin.set(t.min, new Set());
    byMin.get(t.min).add(t.dow);
  }
  return [...byMin.entries()].sort((a, b) => a[0] - b[0]).map(([min, days]) => ({
    timespec: `0 ${min % 60} ${Math.floor(min / 60)} * * ${days.size === 7 ? '*' : [...days].sort((x, y) => x - y).join(',')}`,
    calls: [offCall(switchId)]
  }));
}

// Même planning ? (timespec et appels ; le module rend les appels tels qu'écrits)
const callKey = (c) => `${c?.method}|${c?.params?.id ?? 0}|${c?.params?.on}`;
const sameJob = (a, b) => Boolean(a && b) && a.timespec === b.timespec && (a.calls || []).map(callKey).join(';') === (b.calls || []).map(callKey).join(';');
const sameSet = (want, mine) => want.length === mine.length && want.every((w) => mine.some((m) => sameJob(w, m)));

// « 18:31 du lundi au vendredi · 13:01 le samedi » (jours dans l'ordre lundi → dimanche)
function describeDays(spec) {
  if (spec === '*') return 'chaque jour';
  const order = [1, 2, 3, 4, 5, 6, 0], set = new Set(spec.split(',').map(Number));
  const idx = order.map((d) => set.has(d));
  const runs = [];
  for (let i = 0; i < 7; i++) if (idx[i]) { if (runs.length && runs[runs.length - 1][1] === i - 1) runs[runs.length - 1][1] = i; else runs.push([i, i]); }
  if (runs.length === 1 && runs[0][1] - runs[0][0] >= 2) return `du ${DAYS[order[runs[0][0]]]} au ${DAYS[order[runs[0][1]]]}`;
  const names = order.filter((d) => set.has(d)).map((d) => DAYS[d]);
  return names.length === 1 ? `le ${names[0]}` : `le ${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;
}
function describeJobs(jobs) {
  return (jobs || []).map((j) => {
    const m = TIMESPEC_RE.exec(j.timespec || '');
    if (!m) return null;
    return `${String(m[2]).padStart(2, '0')}:${String(m[1]).padStart(2, '0')} ${describeDays(m[3])}`;
  }).filter(Boolean).join(' · ');
}

// Planning acceptable sur une liaison par Internet (lib/liens.js) : seulement ceux que cette passerelle écrit
function allowedJob(p, update = false) {
  if (!p || typeof p !== 'object') return false;
  const keys = Object.keys(p);
  if (keys.some((k) => !['id', 'enable', 'timespec', 'calls'].includes(k))) return false;
  if (update ? !Number.isInteger(p.id) : 'id' in p) return false;
  if ('enable' in p && p.enable !== true) return false;
  if (typeof p.timespec !== 'string' || !TIMESPEC_RE.test(p.timespec)) return false;
  return Array.isArray(p.calls) && p.calls.length === 1 && p.calls.every((c) => c && c.method === 'Switch.Set' && c.params
    && Object.keys(c).every((k) => k === 'method' || k === 'params') && Object.keys(c.params).every((k) => k === 'id' || k === 'on')
    && Number.isInteger(c.params.id) && c.params.id >= 0 && c.params.id < 4 && c.params.on === false);
}

const rpc = (client, method, params) => (client.callPost ? client.callPost(method, params) : client.call(method, params));

// Un module physique : deux boîtiers peuvent avoir la même adresse sur leurs réseaux
const keyOf = (cfg) => (cfg.via ? `${cfg.via}|${cfg.host}` : cfg.host);

class ModuleOffs {
  // devices() : Map des équipements { cfg, client, online, status, sys } ; plannings : PlanningEngine (actions) ;
  // hasRelay(dev) ; save() : écrit config.json ; logEvent(id, kind, text, detail, by)
  constructor({ devices, plannings, hasRelay, save, logEvent = () => {} }) {
    Object.assign(this, { devices, plannings, hasRelay, save, logEvent });
    this.st = new Map(); // module (host) → { state, error, at, nextTry, lastErr, by }
    this.busy = new Set();
  }
  start(delayMs = 20000) {
    this.first = setTimeout(() => { this.tick().catch(() => {}); this.timer = setInterval(() => this.tick().catch(() => {}), TICK_MS); this.timer.unref?.(); }, delayMs);
    this.first.unref?.();
  }
  group(host) { return [...this.devices().values()].filter((d) => keyOf(d.cfg) === host); }
  concerned(dev) { return Boolean(dev.cfg.copyOffs || dev.cfg.moduleJobs?.length); }

  // Plannings voulus pour un équipement (null : heure du module inconnue)
  wanted(dev, now = Date.now()) {
    const cfg = dev.cfg;
    if (!cfg.copyOffs || dev.dropOffs || !this.hasRelay(dev) || !(cfg.planning || cfg.autoOffAt)) return [];
    const off = dev.sys?.utcOffset;
    if (typeof off !== 'number') return null;
    return wantedJobs(this.plannings.actions(cfg, now - AFTER_MS, now + WINDOW_MS - AFTER_MS - 1), { offsetSec: off, switchId: cfg.switchId ?? 0 });
  }
  // Module à relire et à mettre à jour ?
  due(host, now = Date.now()) {
    const chans = this.group(host).filter((d) => this.concerned(d) || d.dropOffs);
    if (!chans.length) return false;
    const lead = chans[0], s = this.st.get(host);
    if (!lead.online || !lead.sys) return false;
    if (s?.nextTry && now < s.nextTry) return false;
    if (chans.some((d) => { const w = this.wanted(d, now); return w && !sameSet(w, d.cfg.moduleJobs || []); })) return true;
    const rev = chans.find((d) => d.cfg.moduleJobsRev !== undefined)?.cfg.moduleJobsRev;
    return lead.sys.scheduleRev !== undefined && lead.sys.scheduleRev !== null && rev !== lead.sys.scheduleRev;
  }
  async tick(now = Date.now()) {
    const hosts = new Set([...this.devices().values()].filter((d) => this.concerned(d)).map((d) => keyOf(d.cfg)));
    for (const host of hosts) if (this.due(host, now)) await this.sync(host).catch(() => {});
  }
  // Réglage changé par l'utilisateur (planning, case, arrêt quotidien) : mise à jour sans attendre le passage suivant
  kick(dev, by = null) {
    if (!this.concerned(dev)) return Promise.resolve();
    const host = keyOf(dev.cfg), s = this.st.get(host) || {};
    this.st.set(host, { ...s, nextTry: 0, by });
    if (!dev.online) { this.st.set(host, { ...this.st.get(host), state: 'wait' }); return Promise.resolve(); }
    return this.sync(host).catch(() => {});
  }

  async sync(host, now = Date.now()) {
    if (this.busy.has(host)) return;
    this.busy.add(host);
    const chans = this.group(host).filter((d) => this.concerned(d) || d.dropOffs);
    const s = this.st.get(host) || {};
    const by = s.by || null;
    let dirty = false;
    try {
      if (!chans.length) return;
      const lead = chans[0];
      const wants = new Map();
      for (const d of chans) {
        const w = this.wanted(d, now);
        if (w === null) throw Object.assign(new Error("heure locale du module inconnue (décalage horaire absent de son état) : arrêts non copiés"), { quiet: true });
        wants.set(d, w);
      }
      const list = await rpc(lead.client, 'Schedule.List', {});
      const onModule = new Map((list?.jobs || []).map((j) => [j.id, j]));
      let rev = list?.rev ?? null, count = onModule.size;
      // Ce qu'il faut faire, canal par canal
      const plans = [];
      for (const d of chans) {
        const want = wants.get(d), mine = d.cfg.moduleJobs || [], left = [...want], keep = [], free = [];
        let outside = 0;
        for (const j of mine) {
          const m = onModule.get(j.id);
          if (!m) { outside++; continue; } // effacé ailleurs : l'identifiant est oublié, le planning recréé s'il est voulu
          if (!sameJob(m, j)) outside++; // changé ailleurs : remis comme voulu
          const i = left.findIndex((w) => sameJob(w, m));
          if (i >= 0) { keep.push({ id: j.id, ...left[i] }); left.splice(i, 1); } else free.push(j.id);
        }
        const updates = left.slice(0, free.length).map((w, i) => ({ id: free[i], ...w }));
        const creates = left.slice(free.length);
        const deletes = free.slice(left.length);
        plans.push({ d, want, mine, keep, updates, creates, deletes, outside });
      }
      const need = plans.reduce((n, p) => n + p.creates.length - p.deletes.length, 0);
      if (count + need > MAX_JOBS) {
        const others = count - plans.reduce((n, p) => n + p.keep.length + p.updates.length + p.deletes.length, 0);
        throw Object.assign(new Error(`il manque de la place (${plans.reduce((n, p) => n + p.want.length, 0)} arrêts à copier ; ${MAX_JOBS} plannings au plus par module, dont ${others} déjà pris par d'autres programmations)`), { full: true });
      }
      // Écritures : retraits, mises à jour, créations (dans cet ordre, pour libérer la place d'abord)
      for (const p of plans) {
        const kept = [...p.keep];
        const record = () => { p.d.cfg.moduleJobs = kept.length ? kept : undefined; if (!kept.length) delete p.d.cfg.moduleJobs; dirty = true; };
        try {
          for (const id of p.deletes) { const r = await rpc(lead.client, 'Schedule.Delete', { id }); rev = r?.rev ?? rev; count--; }
          for (const u of p.updates) { const r = await rpc(lead.client, 'Schedule.Update', { id: u.id, enable: true, timespec: u.timespec, calls: u.calls }); rev = r?.rev ?? rev; kept.push(u); }
          for (const c of p.creates) {
            const r = await rpc(lead.client, 'Schedule.Create', { enable: true, timespec: c.timespec, calls: c.calls });
            if (!Number.isInteger(r?.id)) throw new Error('réponse du module sans identifiant de planning');
            rev = r.rev ?? rev; count++; kept.push({ id: r.id, ...c });
          }
        } finally { if (p.deletes.length || p.updates.length || p.creates.length || p.outside || p.mine.length !== kept.length) record(); }
        const changed = !sameSet(p.want, p.mine);
        if (changed && by) {
          this.logEvent(p.d.cfg.id, 'settings', p.want.length ? `${p.d.cfg.name} : arrêts copiés dans le module` : `${p.d.cfg.name} : arrêts retirés du module`,
            p.want.length ? describeJobs(p.want) : '', by);
        } else if (p.outside && p.want.length) {
          this.logEvent(p.d.cfg.id, 'settings', `${p.d.cfg.name} : arrêts du module recopiés`, 'modifiés ou effacés hors de la plateforme');
        }
      }
      for (const d of chans) { d.cfg.moduleJobsRev = rev; if (!this.concerned(d)) delete d.cfg.moduleJobsRev; }
      dirty = true;
      this.st.set(host, { state: 'ok', at: now });
    } catch (e) {
      const msg = e.message || String(e);
      if (msg !== s.lastErr && !e.quiet) {
        for (const d of chans.slice(0, 1)) this.logEvent(d.cfg.id, 'error', `${d.cfg.name} : copie des arrêts dans le module impossible`, msg, by);
      }
      this.st.set(host, { state: e.full ? 'full' : 'error', error: msg, at: now, nextTry: now + RETRY_MS, lastErr: msg });
    } finally {
      this.busy.delete(host);
      if (dirty) this.save();
    }
  }

  // Équipement retiré de la plateforme : ses plannings sont retirés du module ; renvoie le nombre resté dans le module
  async clear(dev) {
    if (!dev.cfg.moduleJobs?.length) return 0;
    if (!dev.online) return dev.cfg.moduleJobs.length;
    // copie en cours pour ce module (passage régulier) : l'attendre, sinon le retrait serait sauté
    for (let i = 0; i < 60 && this.busy.has(keyOf(dev.cfg)); i++) await new Promise((r) => setTimeout(r, 250));
    dev.dropOffs = true;
    this.st.set(keyOf(dev.cfg), { ...this.st.get(keyOf(dev.cfg)), nextTry: 0 });
    try { await this.sync(keyOf(dev.cfg)); } finally { delete dev.dropOffs; }
    return dev.cfg.moduleJobs?.length || 0;
  }

  // Vue pour la fiche (back-office) : jamais affichée sur la supervision
  view(dev, now = Date.now()) {
    const cfg = dev.cfg, jobs = cfg.moduleJobs || [], s = this.st.get(keyOf(cfg)) || {};
    if (!cfg.copyOffs && !jobs.length) return null;
    let state = 'ok';
    const want = dev.online && dev.sys ? this.wanted(dev, now) : undefined;
    if (s.state === 'full' || s.state === 'error') state = s.state;
    else if (want === null) state = 'error';
    else if (want === undefined ? Boolean(cfg.copyOffs && (cfg.planning || cfg.autoOffAt) && !jobs.length) : !sameSet(want, jobs)) state = dev.online ? 'pending' : 'wait';
    return {
      on: Boolean(cfg.copyOffs), count: jobs.length, text: describeJobs(jobs), state,
      error: state === 'error' || state === 'full' ? s.error || (want === null ? "heure locale du module inconnue" : null) : null,
      clock: dev.sys ? dev.sys.clock !== false : null, at: s.at || null
    };
  }
}

module.exports = { ModuleOffs, wantedJobs, describeJobs, allowedJob, sameJob, TIMESPEC_RE, AFTER_MS, MAX_JOBS };
