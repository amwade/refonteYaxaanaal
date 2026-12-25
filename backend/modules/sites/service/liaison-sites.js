'use strict';
// Console centrale et rattachement
const https = require('https');
const os = require('os');
const crypto = require('crypto');
const path = require('path');
const { SiteConsole, scrub: noIp } = require('./console');
const { CentralLink } = require('./rattachement');

exports.fonctions = (app) => {
 // { at, data } : totaux du mois en cours et du précédent (5 min)
app.siteMonths = function siteMonths(now) {
  if (app.monthFigures && now - app.monthFigures.at < 300000) return app.monthFigures.data;
  const d = new Date(now), data = {};
  for (const ym of [app.ymOf(new Date(d.getFullYear(), d.getMonth() - 1, 1)), app.ymOf(d)]) {
    try {
      const m = app.economies.month(ym, now), t = m.totals, pw = app.power ? app.power.stats(m.from, Math.min(m.to, now + 1)) : null;
      data[ym] = { wh: t.wh, offWh: t.offWh, savedWh: t.savedWh, cuts: t.cuts, cost: t.cost, offCost: t.offCost, savedCost: t.savedCost,
        measuredDays: m.measuredDays, elapsedDays: m.elapsedDays, totalDays: m.totalDays, complete: m.complete, currency: m.currency, tariff: m.tariff,
        power: pw ? { cuts: pw.cuts, cutMs: pw.cutMs } : null };
    } catch { /* mois illisible : omis */ }
  }
  app.monthFigures = { at: now, data };
  return data;
};
;
// État de ce site envoyé à la console (et ligne « ce site » de la console) : chiffres, équipements, alertes sans nom de personne
app.siteReport = function siteReport() {
  const now = Date.now();
  const devs = [...app.devices.values()].map((dev) => {
    const d = app.publicDevice(dev);
    return { id: d.id, name: noIp(d.name), room: noIp(d.room || ''), type: d.type, typeLabel: d.typeLabel, online: Boolean(d.online), on: Boolean(d.status?.output),
      relay: Boolean(d.relay), powerW: d.online ? app.round(d.status?.apower || 0, 1) : null, todayWh: d.todayWh, offHoursNow: Boolean(d.offHoursNow) };
  });
  const pv = app.power ? app.power.publicView(now) : null, sv = app.economies ? app.economies.summary(now) : null, bv = app.backup ? app.backup.publicView() : null;
  const acc = app.access.status(false), terms = acc.terminals;
  // Détail par site interne, seulement quand la passerelle en suit plusieurs : chiffres et noms de sites, rien d'autre
  const sitesInternes = app.localSites.list();
  const alertes = app.alerts(false).filter((a) => a.deviceId !== 'console');
  const parts = sitesInternes.length > 1 ? sitesInternes.map((x) => {
    const ds = devs.filter((d) => app.siteOfId(d.id) === x.id);
    const sav = app.economies ? app.economies.summary(now, x.id) : null;
    return { id: x.id, name: noIp(x.name), devices: ds.length, running: ds.filter((d) => d.on).length, offline: ds.filter((d) => !d.online).length,
      offHours: ds.filter((d) => d.on && d.offHoursNow).length, powerW: app.round(ds.reduce((a, d) => a + (d.powerW || 0), 0), 1),
      todayWh: app.round(ds.reduce((a, d) => a + (d.todayWh || 0), 0), 1), savedWh: sav?.savedWh ?? null, savedCost: sav?.savedCost ?? null,
      alerts: alertes.filter((a) => a.siteId === x.id && a.level !== 'info').length };
  }) : [];
  return {
    v: 1, at: now, name: app.config.siteName || 'Site principal', version: app.VERSION, startedAt: app.STARTED,
    offHours: app.isOffHours(now), today: app.calendar.today(now).text || null, currency: app.config.currency || 'FCFA', tariff: app.localSites.tariff('principal'),
    energy: { todayWh: app.round(devs.reduce((a, d) => a + (d.todayWh || 0), 0), 1), powerW: app.round(devs.reduce((a, d) => a + (d.powerW || 0), 0), 1) },
    devices: devs, parts,
    power: pv ? { state: pv.state, since: pv.since, voltage: pv.now.voltage, monthCuts: pv.month.cuts, monthCutMs: pv.month.cutMs } : null,
    savings: sv ? { month: sv.month, label: sv.label, savedWh: sv.savedWh, savedCost: sv.savedCost, cuts: sv.cuts, openCuts: sv.openCuts } : null,
    months: app.economies ? app.siteMonths(now) : {},
    alerts: app.alerts(false).filter((a) => a.deviceId !== 'console').slice(0, 100).map((a) => ({ level: a.level, title: noIp(a.title), text: noIp(a.text), deviceId: a.deviceId || '', module: app.moduleOf(a.deviceId) || '' })),
    alarms: app.alarms.list().map((a) => ({ name: a.name, online: Boolean(a.online), partitions: a.subsystems.map((p) => ({ name: p.name, label: p.label, arming: p.arming, alarm: Boolean(p.alarm) })) })),
    access: { terminals: terms.length, online: terms.filter((t) => t.online).length, today: acc.counts.today, refusedToday: acc.counts.refusedToday, people: acc.counts.users },
    cameras: { total: app.cameras.size, online: [...app.cameras.values()].filter((c) => c.online !== false).length },
    backup: bv ? { key: Boolean(bv.key), auto: Boolean(bv.auto?.enabled), lastOk: bv.lastOk, failing: Boolean(bv.lastAuto && !bv.lastAuto.ok), describe: bv.auto?.describe || '' } : null
  };
};
;
// Commande d'un relais demandée par la console (permise par l'administrateur du site) : comptée comme une commande à distance
app.remoteSwitch = async function remoteSwitch({ deviceId, on, by }) {
  const dev = app.devices.get(deviceId);
  if (!dev) throw new Error('Équipement inconnu sur ce site');
  if (!app.hasRelay(dev)) throw new Error(`${dev.cfg.name} : ce module mesure sans relais, il ne peut pas être allumé ni éteint à distance`);
  if (dev.cfg.codeHash) throw new Error(`${dev.cfg.name} est protégé par un code de commande : commandez-le depuis ce site`);
  if (!on) app.refuseAutoOff(dev);
  const from = app.config.central?.consoleName || 'console centrale';
  dev.pendingBy = { who: by ? `${by} · ${from}` : from, label: 'console centrale', origin: 'remote', at: Date.now() };
  await dev.client.setSwitch(dev.cfg.switchId ?? 0, on);
  await app.pollDevice(dev);
  return { id: dev.cfg.id, on: Boolean(dev.status?.output), online: Boolean(dev.online), powerW: dev.online ? app.round(dev.status?.apower || 0, 1) : null };
};
};

exports.demarrer = (app) => {
// ---------- Plusieurs sites : console centrale (lib/sites.js) et rattachement à une console (lib/rattachement.js) ----------
app.VERSION = (() => { try { return require(`${app.RACINE}/package.json`).version; } catch { return ''; } })();
app.STARTED = Date.now();
app.ymOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
app.monthFigures = null;
;
// Adresse proposée dans les clés de rattachement. Serveur en ligne : l'adresse publique du certificat (config.https.addresses), que
// les sites joignent à travers Internet ; sinon la première adresse du PC sur son réseau.
app.lanUrl = () => {
  const pub = app.HOSTED ? (app.config.https?.addresses || []).find((x) => typeof x === 'string' && x.trim()) : null;
  if (pub) return `https://${pub.trim()}${app.httpsPort === 443 ? '' : `:${app.httpsPort}`}`;
  const ip = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address || 'localhost';
  return `https://${ip}:${app.httpsPort}`;
};
app.sites = new SiteConsole({ config: app.config, save: app.saveConfig, file: path.join(app.DATA_DIR, 'sites.json'), logEvent: app.logEvent, consoleName: () => app.config.siteName || 'Site principal',
  httpsReady: () => app.httpsReady(), defaultUrl: app.lanUrl, forget: (id) => app.notifier?.forgetSite(id),
  caFingerprint: () => { const der = app.tls?.caDer(); return der ? crypto.createHash('sha256').update(der).digest('base64url') : null; } });
app.sites.start();
app.auth.siteIds = () => app.sites.ids();
app.auth.localSiteIds = () => app.localSites.list().map((x) => x.id);
app.link = new CentralLink({ config: app.config, save: app.saveConfig, logEvent: app.logEvent, buildReport: app.siteReport, runCommand: app.remoteSwitch, isConsole: () => app.sites.size > 0,
  siteName: () => app.config.siteName || 'Site principal', version: app.VERSION });
app.link.start();
// Alertes du site changées : état envoyé tout de suite à la console (sinon chaque minute)
app.linkAlertsKey = '';
setInterval(() => {
  if (!app.link.linked) return;
  const k = app.alerts(false).filter((a) => a.deviceId !== 'console').map((a) => `${a.level}|${a.title}`).join('\n');
  if (k !== app.linkAlertsKey) { const first = !app.linkAlertsKey; app.linkAlertsKey = k; if (!first) app.link.push(); }
}, 10000).unref();
// Compte limité à d'autres sites (console centrale) : rien de ce site-ci
app.remoteOnly = (sess) => Boolean(sess?.sites && !sess.sites.includes('local') && !sess.sites.some((x) => String(x).startsWith('local:') && app.localSites.has(x.slice(6))));
};
