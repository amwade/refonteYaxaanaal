'use strict';
// Alertes en cours

exports.fonctions = (app) => {
// names : faux pour le front (aucun nom de personne dans les alertes du contrôle d'accès)
app.alerts = function alerts(names = true) {
  const out = [];
  const dark = app.power ? app.power.darkIds() : new Set(); // tous injoignables : une seule alerte (lib/courant.js)
  for (const dev of app.devices.values()) {
    const d = app.publicDevice(dev);
    if (!d.online && dark.has(d.id) && !d.guarded) continue; // un équipement protégé garde son alerte et son « Rétabli »
    if (!d.online && d.link?.state === 'waiting') continue; // raccordement par Internet pas encore fait : pas une panne
    if (!d.online) out.push({ level: 'critical', deviceId: d.id, title: `${d.name} injoignable`, text: `${d.lastError || 'Pas de réponse du module'}${d.guarded ? '. Équipement protégé : son état n\'est plus connu, vérifiez sur place.' : ''}`, action: null });
    else {
      const garde = app.guardAlert?.(dev);
      if (garde) out.push(garde);
      if (d.status?.overtemp) out.push({ level: 'critical', deviceId: d.id, title: `${d.name} en surchauffe`, text: `Température interne ${d.status.tempC ?? '?'} °C : le module a coupé le relais.`, action: null });
      const thr = dev.cfg.onThresholdW ?? 3;
      if (d.offHoursNow && d.status?.output && (d.status.apower || 0) >= thr) {
        out.push({ level: 'warning', deviceId: d.id, title: `${d.name} en marche hors horaires`, text: `Consomme ${app.round(d.status.apower).toLocaleString('fr-FR')} W en ce moment.${d.relay ? '' : ' Ce module mesure sans relais : coupure à faire sur place.'}`, action: d.relay ? 'off' : null });
      } else if (d.relay && d.offHours24hWh >= 50 && d.offHours24hMin >= 15 && !d.autoOffAt && !d.planning) {
        out.push({ level: 'warning', deviceId: d.id, title: `${d.name} a consommé hors horaires`, text: `${app.round(d.offHours24hWh / 1000, 2).toLocaleString('fr-FR')} kWh sur les dernières 24 h (${d.offHours24hMin} min de marche).`, action: 'schedule' });
      }
      if (d.status?.updateAvailable) out.push({ level: 'info', deviceId: d.id, title: 'Mise à jour disponible', text: `Firmware ${d.status.updateAvailable} pour ${d.name} (à installer depuis l'interface du module).`, action: 'open' });
    }
  }
  if (app.sensors) out.push(...app.sensors.alerts());
  if (app.meters) out.push(...app.meters.alerts());
  for (const cam of app.cameras.values()) {
    const n = cam.cfg.name;
    if (cam.online === false) out.push({ level: 'critical', deviceId: cam.cfg.id, title: `Caméra ${n} injoignable`, text: cam.lastError || 'Pas de réponse de la caméra', action: null });
    else if (cam.client.paused) {
      out.push({ level: 'warning', deviceId: cam.cfg.id, title: `Caméra ${n} : mot de passe refusé`, text: "L'image et la vidéo sont suspendues quelques minutes pour ne pas bloquer le compte. Le mot de passe a peut-être été changé dans la caméra : retirez-la puis ajoutez-la de nouveau.", action: null });
    }
  }
  if (app.power) out.push(...app.power.alerts());
  if (app.economies) for (const a of app.economies.objectiveAlerts()) out.push(app.localSites.multi ? { ...a, title: `${app.localSites.name(a.siteId)} · ${a.title}` } : a);
  if (app.generator) out.push(...app.generator.alerts());
  if (app.backup) out.push(...app.backup.alerts());
  if (app.surveillance) out.push(...app.surveillance.alerts());
  if (app.scheduledReports) out.push(...app.scheduledReports.alerts());
  if (app.link) out.push(...app.link.alerts());
  out.push(...app.alarms.alerts(), ...app.access.alerts({ names }));
  for (const a of out) { // les alertes du courant portent déjà leur site (une par site)
    if (a.siteId !== undefined) continue;
    const c = app.cfgOfId(a.deviceId);
    if (!c) continue;
    a.siteId = app.localSites.of(c);
    if (app.localSites.multi) a.title = `${app.localSites.name(a.siteId)} · ${a.title}`;
  }
  const order = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
};
};

