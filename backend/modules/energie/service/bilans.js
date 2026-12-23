'use strict';
// Économies, courant et redémarrage échelonné
const path = require('path');
const { Economies } = require('./economies');
const { PowerMonitor } = require('./courant');

exports.fonctions = (app) => {
app.setRestartAfterCut = async function setRestartAfterCut(dev, on, by) {
  const sid = dev.cfg.switchId ?? 0;
  if (on) {
    const cur = await dev.client.call('Switch.GetConfig', { id: sid });
    await dev.client.call('Switch.SetConfig', { id: sid, config: { initial_state: 'off' } });
    dev.cfg.initialStateBefore = cur?.initial_state || 'restore_last';
    dev.cfg.restartAfterCut = true;
  } else {
    await dev.client.call('Switch.SetConfig', { id: sid, config: { initial_state: dev.cfg.initialStateBefore || 'restore_last' } });
    delete dev.cfg.restartAfterCut;
  }
  const back = dev.cfg.initialStateBefore || 'restore_last';
  if (!on) delete dev.cfg.initialStateBefore;
  app.logEvent(dev.cfg.id, 'settings', `${dev.cfg.name} : redémarrage échelonné ${on ? 'activé' : 'désactivé'}`,
    on ? 'au retour du courant, le module reste éteint et la passerelle le rallume' : `au retour du courant, le module ${app.INITIAL_LABEL[back] || back}`, by);
};
};

exports.demarrer = (app) => {
;

// ---------- Économies et bilan mensuel (lib/economies.js) ----------
app.economies = new Economies({ config: app.config, file: path.join(app.DATA_DIR, 'economies.json'), store: app.store, devices: () => app.devices, isOffHours: app.isOffHours, sites: app.localSites, bucketMin: app.BUCKET_MIN,
  retentionDays: app.config.retentionDays || 30, typeLabels: app.TYPE_LABEL, logEvent: app.logEvent, siteName: () => app.config.siteName,
  sendReport: (msg) => app.notifier.sendReport(msg), reportRecipients: () => app.notifier.reportRecipients().length,
  powerReport: (from, to, site) => app.power?.report(from, to, site) || null, identity: (site) => app.siteIdentity(site),
  meterReport: (from, to) => (app.meters?.report(from, to) || []).map((r) => ({ ...r, site: app.localSites.multi ? app.localSites.name(app.localSites.of(app.meters.cfg(r.id))) : '' })), sitesReport: (ym) => (app.sites?.size ? app.sites.monthRows(ym) : null) });
app.economies.start();

// ---------- Grille tarifaire et recharges Woyofal (tarifs.js, woyofal.js) ----------
require('./tarifs').setGrid(app.config.tariffGrid || null);
app.recharges = new (require('./woyofal').Recharges)({ file: path.join(app.DATA_DIR, 'recharges.json'), sites: app.localSites, logEvent: app.logEvent,
  consumption: (site, now, days) => require('./woyofal').dailyConsumption(app, site, now, days) });
app.savingsCache = new Map();
 // site → tuile « Économisé ce mois » de la supervision (60 s)

// ---------- Courant électrique (lib/courant.js) ----------
app.power = new PowerMonitor({ config: app.config, file: path.join(app.DATA_DIR, 'courant.json'), devices: () => app.devices, hasRelay: app.hasSwitch, isOffHours: app.isOffHours, sites: app.localSites, switchDevice: app.switchDevice, logEvent: app.logEvent,
  notify: (m) => app.notifier.notifyEvent(m) });
app.power.start();

// ---------- Anomalies de consommation (anomalies.js) ----------
app.anomalies = new (require('./anomalies').Anomalies)({ config: app.config, file: path.join(app.DATA_DIR, 'anomalies.json'), devices: () => app.devices, meters: app.meters,
  economies: app.economies, sites: app.localSites, isOffHours: app.isOffHours, bucketMin: app.BUCKET_MIN, logEvent: app.logEvent,
  notify: (m) => app.notifier.notifyEvent(m), currency: () => app.config.currency || 'FCFA' });
app.anomalies.start();

// ---------- Délestage du compteur général (delestage.js) ----------
app.shedder = new (require('./delestage').Shedder)({ file: path.join(app.DATA_DIR, 'delestage.json'), devices: () => app.devices, meters: app.meters, sites: app.localSites,
  hasRelay: app.hasRelay, switchDevice: app.switchDevice, logEvent: app.logEvent, save: app.saveConfig, notify: (m) => app.notifier.notifyEvent(m) });
app.shedder.start();
// ---------- Factures Senelec (factures.js) ----------
app.invoices = new (require('./factures').Invoices)({ file: path.join(app.DATA_DIR, 'factures.json'), meters: app.meters,
  tracked: (id, from, to, now) => app.economies.trackedKwh(from, to, app.localSites.of(app.meters.cfg(id)), now) });

// ---------- Groupe électrogène (groupe.js) ----------
app.generator = new (require('./groupe').Generator)({ config: app.config, file: path.join(app.DATA_DIR, 'groupe.json'), devices: () => app.devices, sites: app.localSites,
  power: () => app.power, logEvent: app.logEvent, save: app.saveConfig, notify: (m) => app.notifier.notifyEvent(m) });
app.generator.start();
// Redémarrage échelonné : le module reste éteint au retour du courant (initial_state « off ») et la passerelle le rallume.
// Réglage du module changé seulement à la demande (case cochée dans le back-office) ; l'ancien est gardé pour le rétablir.
app.INITIAL_LABEL = { off: 'reste éteint', on: 'se rallume', restore_last: 'reprend son dernier état', match_input: "suit l'interrupteur" };
};
