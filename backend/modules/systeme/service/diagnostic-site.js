'use strict';
// Diagnostic à la demande : la passerelle et ses appareils passés en revue pour l'administrateur (mise en service, dépannage).
// Lecture seule : aucun réglage changé, aucun mot de passe réessayé. Un appareil en pause après un refus est dit tel, sans être
// interrogé ; une caméra est jointe sans identifiants ; centrales et terminaux, relus toutes les 3 s, sont dits d'après ce relevé.
const path = require('path');
const depot = require('../../../core/repository/stockage');
const { scrub: noIp } = require('../../sites/service/console');
const { frDate } = require('./sauvegarde');

const GROUPS = { passerelle: 'Passerelle', compteurs: 'Compteurs', equipements: 'Équipements', capteurs: 'Capteurs', cameras: 'Caméras', alarme: 'Alarme', acces: "Contrôle d'accès" };
const WEAK_DBM = -75, LOW_BATTERY = 20, MAX_ISSUES = 5;
const ASK_MS = 15000; // attente par appareil : au-delà, il est dit sans réponse et le diagnostic se termine
const RANK = { ok: 0, warn: 1, bad: 2 };
const LEVEL = { critical: 'bad', warning: 'warn', info: 'warn' }; // même gravité que dans la liste des alertes
const FAULTS = { overpower: 'puissance trop forte', overcurrent: 'courant trop fort', overvoltage: 'tension trop haute', undervoltage: 'tension trop basse' };
const REFUSED = /mot de passe|trop de demandes/i; // un compteur ne garde que le texte de son dernier échec
const httpError = (status, message) => Object.assign(new Error(message), { status });
const fr = (n, d = 1) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
const some = (n, un, des) => `${fr(n)} ${n > 1 ? des : un}`;
const why = (e, sinon = 'pas de réponse') => noIp(e || sinon);
const paused = (error) => ['bad', `En pause après un refus, non interrogé${error ? `. ${why(error)}` : ''}`];
const unreachable = (error) => ['bad', `Injoignable : ${why(error)}`];
// Le plus grave l'emporte, le texte garde tout
const verdict = (base, issues) => [issues.reduce((w, [s]) => (RANK[s] > RANK[w] ? s : w), 'ok'), [base, ...issues.map(([, t]) => t)].filter(Boolean).join(', ')];

// ---------- Règles (sans accès aux appareils) : [status, texte] ----------
function deviceCheck({ paused: stopped, waiting, online, lastError, status: s }) {
  if (stopped) return paused(lastError);
  if (waiting) return ['warn', 'En attente de raccordement par Internet'];
  if (!online || !s) return unreachable(lastError);
  const weak = s.rssi != null && s.rssi < WEAK_DBM;
  return verdict(s.rssi == null || weak ? 'Joignable' : `Joignable, signal ${s.rssi} dBm`, [
    weak && ['warn', `signal Wi-Fi faible (${s.rssi} dBm)`],
    s.overtemp && ['bad', `surchauffe${s.tempC == null ? '' : ` (${fr(s.tempC)} °C)`}`],
    ...(s.errors || []).filter((e) => e !== 'overtemp').map((e) => ['bad', `défaut signalé par le module : ${FAULTS[e] || e}`]),
    s.updateAvailable && ['warn', `mise à jour ${s.updateAvailable} du module disponible`]
  ].filter(Boolean));
}
function meterCheck(v) {
  if (v.state === 'ok') return ['ok', v.powerKw == null ? 'Joignable' : `Joignable, ${fr(v.powerKw)} kW`];
  if (v.state === 'waiting') return ['warn', 'En attente de raccordement par Internet'];
  return v.state === 'wait' ? ['warn', 'Pas encore de relevé'] : unreachable(v.lastError);
}
function sensorCheck(v) {
  const unread = { module: 'Non lu : son module relais est injoignable', removed: 'Son module relais a été retiré de la plateforme', missing: "N'est plus associé au module qui le relayait",
    error: `Lecture impossible : ${why(v.error)}`, wait: 'Pas encore lu' }[v.state];
  if (unread) return ['warn', unread];
  const pile = v.values?.battery, low = pile != null && pile < LOW_BATTERY;
  const heard = v.heardAt ? `Dernière mesure le ${frDate(v.heardAt)}` : 'Aucune mesure reçue depuis son ajout';
  return verdict(pile == null || low ? heard : `${heard}, pile à ${fr(pile, 0)} %`, [v.state === 'silent' && ['warn', 'aucune nouvelle depuis'], low && ['warn', `pile faible (${fr(pile, 0)} %)`]].filter(Boolean));
}
// Centrale ou terminal : ses alertes en cours disent déjà ses défauts (détecteur, pile, porte), avec les mêmes règles
function securityCheck({ paused: stopped, online, lastError, base, alerts }) {
  if (stopped) return paused(lastError);
  if (online === false) return unreachable(lastError);
  if (online == null) return ['warn', 'Pas encore de réponse'];
  if (!alerts.length) return ['ok', base];
  const more = alerts.length - MAX_ISSUES;
  return [alerts.some((a) => LEVEL[a.level] === 'bad') ? 'bad' : 'warn', `${base}. À voir : ${alerts.slice(0, MAX_ISSUES).map((a) => noIp(a.title)).join(' ; ')}${more > 0 ? ` ; et ${some(more, 'autre', 'autres')}` : ''}`];
}
function gatewayChecks({ health, backup, video, cameras, https }) {
  const out = [], add = (id, name, [status, text]) => out.push({ id: `gw:${id}`, name, status, text, deviceId: null });
  const { disk: d, base: b, cert: c } = health, day = (ts) => new Date(ts).toLocaleDateString('fr-FR');
  add('disque', 'Espace disque', d ? [LEVEL[d.level] || 'ok', `${fr(d.freePct)} % libre (${fr(d.freeGb)} Go sur ${fr(d.totalGb)} Go)`] : ['warn', 'Mesure impossible sur cet ordinateur']);
  // Quelques écritures en cours sont normales : seules celles qui durent (Surveillance) disent une base injoignable
  if (b) add('base', 'Base de données', b.level ? ['bad', `Injoignable : ${some(b.pending, 'écriture', 'écritures')} en attente`] : ['ok', b.pending ? `En service, ${some(b.pending, 'écriture', 'écritures')} en cours` : 'En service']);
  add('certificat', 'Certificat HTTPS', c ? [LEVEL[c.level] || 'ok', c.days < 0 ? `Expiré depuis le ${day(c.validTo)}` : `Valable jusqu'au ${day(c.validTo)}`]
    : https.wanted ? ['bad', `HTTPS indisponible : ${why(https.error, 'le port ne répond pas')}`] : ['warn', 'HTTPS désactivé dans la configuration']);
  add('sauvegarde', 'Sauvegarde', backupCheck(backup));
  if (cameras) add('video', 'Service vidéo', !video?.installed ? ['warn', 'Vidéo en continu non installée : images fixes seulement'] : video.running ? ['ok', 'En marche'] : ['warn', `Arrêté : ${why(video.error)}`]);
  return out;
}
function backupCheck({ view: v, alerts }) {
  if (!v.key) return ['warn', "Aucune sauvegarde : la phrase de sauvegarde n'est pas encore choisie"];
  if (alerts.length) return ['warn', `${alerts[0].title} : ${noIp(alerts[0].text)}`];
  if (!v.auto.enabled) return ['warn', `Sauvegardes automatiques désactivées, ${v.lastManual ? `dernière sauvegarde téléchargée le ${frDate(v.lastManual.at)}` : 'aucune sauvegarde téléchargée'}`];
  return v.lastOk ? ['ok', `Dernière sauvegarde automatique le ${frDate(v.lastOk)}`] : ['warn', `Aucune sauvegarde automatique encore faite${v.auto.next ? `, prochaine le ${frDate(v.auto.next)}` : ''}`];
}

class SiteDiagnostic {
  // probes[groupe](site) → promesse de [{ id, name, status, text, deviceId }] ; site : identifiant, ou null pour toute la passerelle
  constructor({ file, probes, logEvent, now = Date.now }) {
    Object.assign(this, { file, probes, logEvent, now });
    this.busy = false;
    this.last = null;
    try { const r = JSON.parse(depot.lire(file, 'utf8')); if (Number.isFinite(r?.at) && Array.isArray(r.checks)) this.last = r; } catch { /* jamais lancé */ }
  }
  // full : faux pour la vue de la supervision (sans l'auteur)
  view(full = true) {
    if (!this.last) return { at: null, checks: [] };
    const { by, ...r } = this.last;
    return full ? this.last : r;
  }
  async group(id, site) {
    let list;
    // Un groupe en erreur se dit dans le résultat, il n'empêche pas les autres
    try { list = await this.probes[id](site); } catch (e) { list = [{ id: `err:${id}`, name: GROUPS[id], status: 'bad', text: `Contrôle impossible : ${why(e.message)}`, deviceId: null }]; }
    return list.map((c) => ({ id: c.id, group: id, groupLabel: GROUPS[id], name: c.name, status: c.status, text: c.text, deviceId: c.deviceId }));
  }
  async run({ site = null, place = '', by = '', name = '' } = {}) {
    if (this.busy) throw httpError(409, 'Un diagnostic est déjà en cours');
    this.busy = true;
    try {
      const done = {};
      await Promise.all(Object.keys(GROUPS).filter((g) => g !== 'capteurs').map(async (g) => { done[g] = await this.group(g, site); }));
      done.capteurs = await this.group('capteurs', site); // après les équipements : un capteur se lit par son module
      const checks = Object.keys(GROUPS).flatMap((g) => done[g]), counts = { ok: 0, warn: 0, bad: 0 };
      for (const c of checks) counts[c.status] += 1;
      this.last = { at: this.now(), by: name, site, counts, checks };
      try { depot.ecrire(this.file, JSON.stringify(this.last), { mode: 0o600 }); } catch { /* disque plein : le résultat est rendu quand même */ }
      this.logEvent('diagnostic', 'admin', 'Diagnostic de la plateforme', [place, `${some(checks.length, 'contrôle', 'contrôles')} : ${counts.ok} sans défaut, ${counts.warn} à voir, ${counts.bad} en défaut`].filter(Boolean).join(' · '), by);
      return this.last;
    } finally { this.busy = false; }
  }
}

Object.assign(exports, { SiteDiagnostic, GROUPS, deviceCheck, meterCheck, sensorCheck, securityCheck, gatewayChecks });

exports.demarrer = (app) => {
  // Vrai si l'appareil a répondu (ou échoué) à temps : son état se lit ensuite, un échec n'arrête pas les autres contrôles
  const within = async (p) => {
    let t;
    try { return await Promise.race([Promise.resolve(p).then(() => true, () => true), new Promise((r) => { t = setTimeout(() => r(false), ASK_MS); })]); } finally { clearTimeout(t); }
  };
  const late = ['bad', `Pas de réponse en ${ASK_MS / 1000} s`];
  const line = (kind, cfg, [status, text]) => ({ id: `${kind}:${cfg.id}`, name: cfg.name, status, text, deviceId: cfg.id });
  const on = (site) => (cfg) => !site || app.localSites.of(cfg) === site;
  const waiting = (cfg) => app.isLink(cfg.host) && app.liens.state(app.linkIdOf(cfg.host)).state === 'waiting';
  const secured = (kind, list, site, alerts, read) => list.filter((x) => on(site)(x.cfg)).map((x) => line(kind, x.cfg, securityCheck({ online: x.online, lastError: x.lastError, ...read(x), alerts: alerts.filter((a) => a.deviceId === x.cfg.id) })));
  app.siteDiagnostic = new SiteDiagnostic({ file: path.join(app.DATA_DIR, 'diagnostic.json'), logEvent: app.logEvent, probes: {
    passerelle: async () => gatewayChecks({ health: app.surveillance.view(), backup: { view: app.backup.publicView(), alerts: app.backup.alerts() }, video: app.video?.status(), cameras: app.cameras.size,
      https: { wanted: app.config.https?.enabled !== false, error: app.httpsError } }),
    compteurs: (site) => Promise.all(app.meters.list().filter(on(site)).map(async (cfg) => {
      const before = app.meters.view(cfg.id);
      if (before.state === 'offline' && REFUSED.test(before.lastError || '')) return line('meter', cfg, paused(before.lastError));
      if (before.state === 'waiting') return line('meter', cfg, meterCheck(before));
      return line('meter', cfg, await within(app.meters.poll(cfg.id)) ? meterCheck(app.meters.view(cfg.id)) : late);
    })),
    equipements: (site) => Promise.all([...app.devices.values()].filter((d) => on(site)(d.cfg)).map(async (dev) => {
      const read = () => deviceCheck({ paused: Boolean(dev.retry && dev.retry.client === dev.client && !dev.online), waiting: waiting(dev.cfg), online: dev.online, lastError: dev.lastError, status: dev.status });
      // Dernier échec = un refus : l'interroger, ce serait réessayer le mot de passe
      if ((dev.retry && dev.retry.client === dev.client && !dev.online) || waiting(dev.cfg)) return line('dev', dev.cfg, read());
      return line('dev', dev.cfg, await within(app.pollDevice(dev)) ? read() : late);
    })),
    capteurs: async (site) => {
      const list = app.sensors.list().filter(on(site));
      if (list.length) await within(app.sensors.tick());
      return list.map((c) => line('sen', c, sensorCheck(app.sensors.view(c))));
    },
    cameras: (site) => Promise.all([...app.cameras.values()].filter((c) => on(site)(c.cfg)).map(async (cam) => {
      if (cam.client.paused) return line('cam', cam.cfg, paused());
      let error = null;
      const answered = await within(cam.client.ping().catch((e) => { error = e.message; }));
      return line('cam', cam.cfg, !answered ? late : error ? unreachable(error) : ['ok', 'Joignable']);
    })),
    alarme: async (site) => secured('alarm', [...app.alarms.alarms.values()], site, app.alarms.alerts(), (al) => ({ paused: al.client.paused,
      base: `Joignable, ${some(al.subsystems.length, 'partition', 'partitions')}, ${some(al.zones.length, 'zone', 'zones')}` })),
    acces: async (site) => secured('acc', [...app.access.terminals.values()], site, app.access.alerts({ names: false }), (t) => ({ paused: t.driver.paused, base: 'Joignable' }))
  } });
};
