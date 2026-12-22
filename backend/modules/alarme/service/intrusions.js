'use strict';
// Alarme et vidéo liées : à l'intrusion dans une zone liée à des caméras, la passerelle prend une image de chaque caméra
// au déclenchement puis 10 s plus tard, les envoie avec l'alerte et les garde 30 jours pour les relire dans le back-office.
// Une seule fois par déclenchement ; ni nom de personne ni adresse IP dans les messages ; images hors sauvegarde.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const depot = require('../../../core/repository/stockage');

const DAY = 86400000, KEEP_MS = 30 * DAY, MAX_EVENTS = 50, MAX_CAMS_ZONE = 4, MAX_CAMS = 4, AFTER_MS = 10000, SNAP_TIMEOUT_MS = 8000, RECENT_MS = 60000;
const bad = (m, s = 400) => { const e = new Error(m); e.status = s; return e; };
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'camera';
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé')), ms))]);

// Réglage reçu { "<zone>": ["<caméra>", …] } → forme gardée ; `zones` = identifiants de zone de la centrale, `cams` = Set des caméras connues
function checkLinks(body, zones, cams) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw bad('Liens de zones invalides');
  const out = {};
  for (const [k, v] of Object.entries(body)) {
    const ids = [...new Set(Array.isArray(v) ? v.map(String) : [])];
    if (!ids.length) continue;
    if (!zones.has(Number(k))) throw bad('Zone inconnue');
    if (ids.length > MAX_CAMS_ZONE) throw bad(`${MAX_CAMS_ZONE} caméras au plus par zone`);
    if (ids.some((c) => !cams.has(c))) throw bad('Caméra inconnue');
    out[String(Number(k))] = ids;
  }
  return out;
}
// Caméras à interroger pour des zones en alarme : celles des zones liées, 4 au plus au total
function camerasFor(links, zoneIds) {
  const out = [];
  for (const z of zoneIds) for (const c of links?.[String(z)] || []) if (!out.includes(c)) out.push(c);
  return out.slice(0, MAX_CAMS);
}

class Intrusions {
  // cameras() : Map des caméras ; snapshot(cam) → { buffer, type } ; send(msg) → résultat de Notifier.sendImages ; alarm(id) → { cfg, subsystems, zones } ou null
  constructor({ file, dir, cameras, snapshot, send, alarm, siteOf, logEvent, now = Date.now, delayMs = AFTER_MS }) {
    Object.assign(this, { file, dir, cameras, snapshot, send, alarm, siteOf, logEvent, now, delayMs });
    this.events = []; this.recent = new Map(); // caméra → dernière prise (ms), pour ne pas doubler un scénario
    try { const s = JSON.parse(depot.lire(file, 'utf8')); this.events = Array.isArray(s.events) ? s.events : []; } catch { /* premier démarrage */ }
  }
  persist() { try { depot.ecrire(this.file, JSON.stringify({ events: this.events })); } catch { /* disque plein ou lecture seule */ } }
  imageFile(id, n) { return path.join(this.dir, `${id}-${n}.jpg`); }
  // Les scénarios d'images ne renvoient pas ce que le lien de zone vient d'envoyer
  recentCameras(now = this.now()) { return new Set([...this.recent].filter(([, t]) => now - t < RECENT_MS).map(([c]) => c)); }

  // ev : changement `intrusion` d'une partition avec `zones: [{ id, name }]` ; rend la promesse de l'événement (essais), jamais d'exception
  onAlarm(ev) {
    if (ev?.type !== 'intrusion' || !ev.zones?.length) return null;
    const al = this.alarm(ev.alarmId);
    const ids = camerasFor(al?.cfg.zoneCameras, ev.zones.map((z) => z.id));
    if (!ids.length) return null;
    const now = this.now();
    for (const c of ids) this.recent.set(c, now); // posé tout de suite : le scénario d'images du même déclenchement le voit
    return this.capture(ev, al, ids, now).catch(() => null);
  }
  async capture(ev, al, ids, ts) {
    const all = this.cameras();
    const cams = ids.map((id) => all.get(id)).filter(Boolean);
    const rec = { id: crypto.randomBytes(6).toString('hex'), ts, alarmId: ev.alarmId, alarmName: ev.alarmName, subsystemName: ev.subsystemName || '', zones: ev.zones.map((z) => ({ id: z.id, name: z.name })),
      site: this.siteOf(al.cfg), shots: [] };
    const take = async (at) => {
      await Promise.all(cams.map(async (cam) => {
        const n = rec.shots.length; rec.shots.push({ n, cam: cam.cfg.id, camName: cam.cfg.name, at, ok: false, error: '' });
        const shot = rec.shots[n];
        if (cam.online === false || cam.client?.paused) { shot.error = 'caméra injoignable'; return; }
        try {
          const img = await withTimeout(this.snapshot(cam), SNAP_TIMEOUT_MS);
          if (!img?.buffer?.length) throw new Error('image vide');
          fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
          depot.ecrire(this.imageFile(rec.id, n), img.buffer, { mode: 0o600 });
          Object.assign(shot, { ok: true, type: /png/.test(img.type) ? 'image/png' : 'image/jpeg', buffer: img.buffer });
        } catch (e) { shot.error = String(e.message || e).slice(0, 80); }
      }));
    };
    await take(0);
    await new Promise((r) => { const t = setTimeout(r, this.delayMs); t.unref?.(); });
    await take(AFTER_MS / 1000);
    const stamp = new Date(ts).toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const images = rec.shots.filter((s) => s.ok).sort((a, b) => a.at - b.at).slice(0, 8).map((s) => ({ name: `${slug(s.camName)}-${stamp}-${s.at ? 'plus10s' : 'declenchement'}.jpg`, buffer: s.buffer, type: s.type, caption: `${s.camName}${s.at ? `, ${s.at} s plus tard` : ''}` }));
    const missing = [...new Set(rec.shots.filter((s) => !s.ok).map((s) => s.camName))];
    let result = { text: 'aucune image', ok: false };
    try {
      const r = await this.send({ title: `Intrusion, ${rec.zones.map((z) => z.name).join(', ')}`, scenario: 'Alarme et vidéo liées', level: 'critical', module: 'alarme', siteId: rec.site, images, missing });
      result = r.disabled ? { text: 'non envoyées : envoi des alertes désactivé', ok: false } : !r.recipients ? { text: 'non envoyées : aucun destinataire pour l\'alarme', ok: false }
        : { text: `envoyées à ${r.sent} sur ${r.recipients}`, ok: !r.failed };
    } catch (e) { result = { text: `non envoyées : ${e.message}`, ok: false }; }
    rec.sent = result.ok;
    for (const s of rec.shots) delete s.buffer;
    this.events.unshift(rec);
    this.prune();
    this.persist();
    this.logEvent(rec.alarmId, 'admin', `Images d'intrusion gardées : ${rec.zones.map((z) => z.name).join(', ')}`, `${images.length} image${images.length > 1 ? 's' : ''} ${result.text}`);
    return rec;
  }
  prune(now = this.now()) {
    const keep = this.events.filter((e) => now - e.ts < KEEP_MS).slice(0, MAX_EVENTS);
    for (const e of this.events) if (!keep.includes(e)) this.dropFiles(e);
    const n = this.events.length; this.events = keep;
    return n - keep.length;
  }
  dropFiles(e) { for (const s of e.shots || []) fs.rmSync(this.imageFile(e.id, s.n), { force: true }); }
  remove(id) {
    const e = this.events.find((x) => x.id === id);
    if (!e) throw bad('Événement inconnu', 404);
    this.dropFiles(e); this.events = this.events.filter((x) => x !== e); this.persist();
  }
  forgetAlarm(alarmId) { for (const e of this.events.filter((x) => x.alarmId === alarmId)) this.dropFiles(e); this.events = this.events.filter((x) => x.alarmId !== alarmId); this.persist(); }
  image(id, n) { const e = this.events.find((x) => x.id === id); if (!e?.shots.some((s) => s.n === n && s.ok)) return null; try { return fs.readFileSync(this.imageFile(id, n)); } catch { return null; } }
  view() { return this.events.map(({ id, ts, alarmId, alarmName, subsystemName, zones, site, sent, shots }) => ({ id, ts, alarmId, alarmName, subsystemName, zones, site, sent, shots: shots.map(({ n, camName, at, ok, error }) => ({ n, camName, at, ok, error })) })); }
  // Liens enregistrés pour l'écran : centrales, zones et caméras choisies
  setLinks(alarmId, body, by = '') {
    const al = this.alarm(alarmId);
    if (!al) throw bad('Centrale inconnue', 404);
    const links = checkLinks(body, new Set(al.zones.map((z) => z.id)), new Set([...this.cameras().keys()]));
    if (Object.keys(links).length) al.cfg.zoneCameras = links; else delete al.cfg.zoneCameras;
    this.logEvent(alarmId, 'admin', `Centrale ${al.cfg.name} : caméras liées aux zones modifiées`, `${Object.keys(links).length} zone${Object.keys(links).length > 1 ? 's' : ''} liée${Object.keys(links).length > 1 ? 's' : ''}`, by);
    return links;
  }
}

exports.Intrusions = Intrusions; exports.checkLinks = checkLinks; exports.camerasFor = camerasFor; exports.KEEP_MS = KEEP_MS;
exports.demarrer = (app) => {
  app.intrusions = new Intrusions({
    file: path.join(app.DATA_DIR, 'intrusions.json'), dir: path.join(app.DATA_DIR, 'intrusions', 'images'),
    cameras: () => app.cameras, snapshot: (cam) => app.cameraSnapshot(cam), send: (m) => app.notifier.sendImages(m),
    alarm: (id) => app.alarms.alarms.get(id) || null, siteOf: (cfg) => app.localSites.of(cfg), logEvent: app.logEvent
  });
  const t = setInterval(() => { if (app.intrusions.prune()) app.intrusions.persist(); }, 6 * 3600000); t.unref?.();
};
