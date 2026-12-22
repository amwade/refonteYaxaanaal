'use strict';
// Recherche des appareils sur le réseau
const { parseNetworks } = require('../adapter/decouverte-cameras');

exports.fonctions = (app) => {
app.runDeviceScan = async function runDeviceScan(key, start) {
  while (app.deviceScan && app.deviceScanKey !== key) await app.deviceScan.catch(() => {});
  if (!app.deviceScan) { app.deviceScanKey = key; app.deviceScan = start().finally(() => { app.deviceScan = null; }); }
  return app.deviceScan;
};
;
// Autres réseaux à parcourir, communs aux modules, centrales et terminaux : `networks` (texte) remplace ceux enregistrés
// (config.deviceNetworks) ; absent, ce sont eux qui sont analysés. Erreur 400 si un réseau est invalide ou trop grand.
app.scanNetworks = function scanNetworks(b, actor) {
  if (typeof b.networks === 'string') {
    const sweep = parseNetworks(b.networks), list = sweep.map((x) => x.text);
    if (list.join(' ') !== (app.config.deviceNetworks || []).join(' ')) {
      app.config.deviceNetworks = list;
      app.saveConfig();
      app.logEvent('site', 'site', 'Réseaux des appareils modifiés', list.length ? list.join(', ') : 'aucun autre réseau', actor);
    }
    return sweep;
  }
  try { return parseNetworks((app.config.deviceNetworks || []).join(' ')); } catch { return []; }
};
app.knownAmong = function knownAmong(cfgs, ip, port, id = {}) {
  const at = cfgs.find((x) => x.host === ip && (x.port || null) === (port || null));
  if (at) return { id: at.id, name: at.name };
  const mac = app.normMac(id.mac);
  const same = cfgs.find((x) => (mac.length === 12 && app.normMac(x.mac) === mac) || app.sameSerial(x.serial, id.serial));
  return same ? { id: same.id, name: same.name, moved: same.port ? `${same.host}:${same.port}` : same.host } : null;
};
;
// Module : un équipement par canal, tous à la même adresse ; MAC lue sur le module (dev.info) quand il a répondu
app.knownModule = function knownModule(address, mac) {
  const all = [...app.devices.values()].filter((d) => !d.cfg.via), m = app.normMac(mac);
  let same = all.filter((d) => d.cfg.host === address), moved = null;
  if (!same.length && m.length === 12) { same = all.filter((d) => app.normMac(d.info?.mac) === m); moved = same[0] && !app.isLink(same[0].cfg.host) ? same[0].cfg.host : null; }
  return same.length ? { id: same[0].cfg.id, name: same.map((d) => d.cfg.name).join(', '), ...(moved ? { moved } : {}) } : null;
};
 // modules | alarm | access → résultat
app.movedTarget = function movedTarget(kind, address, same) {
  const r = app.lastScan[kind];
  if (!r || Date.now() - r.at > 15 * 60000) throw app.httpError(409, "Recherche trop ancienne : relancez la recherche, puis mettez à jour l'adresse.");
  const it = r.items.find((x) => x.address === address);
  if (!it || !same(it)) throw app.httpError(409, "Cet appareil n'a pas été retrouvé à cette adresse lors de la dernière recherche : relancez-la.");
  if (!it.onLan) throw app.httpError(409, it.hint || "Cette adresse n'est pas sur le réseau de la passerelle.");
  return it;
};
};

exports.demarrer = (app) => {
// Arrêt quotidien programmé (autoOffAt "HH:MM") et plannings hebdomadaires : lib/plannings.js (créé plus bas)

// ---------- Caméras ----------
app.cameras = new Map();
 // id -> { cfg, client, online, lastError, lastSeen, seenOnce, snap, pending }
app.discovering = null; app.discoveringKey = '';
 // recherche des caméras en cours (une seule à la fois, partagée si mêmes réseaux)
// Recherche des modules, centrales et terminaux : une à la fois (ports 5353, 37020, 37810 partagés), commune si même demande
app.deviceScan = null; app.deviceScanKey = '';
;
// Appareil déjà enregistré : même adresse, sinon même MAC ou même numéro de série à une autre adresse (moved = adresse enregistrée)
app.normMac = (m) => String(m || '').replace(/[^0-9a-f]/gi, '').toLowerCase();
app.sameSerial = (a, b) => {
  a = String(a || '').toUpperCase(); b = String(b || '').toUpperCase();
  return Boolean(a && b) && (a === b || (a.length >= 9 && b.endsWith(a)) || (b.length >= 9 && a.endsWith(b)));
};
;
// Dernier résultat de chaque recherche. Une adresse ne se met à jour que vers celle où la recherche vient de retrouver le
// même appareil (même MAC ou même numéro de série), sur le réseau de la passerelle : jamais une adresse saisie à la main.
app.lastScan = {};
;
app.sameId = (it, cfg) => (app.normMac(it.mac).length === 12 && app.normMac(it.mac) === app.normMac(cfg.mac)) || app.sameSerial(it.serial, cfg.serial);
app.scanKey = (kind, sweep) => `${kind}|${sweep.map((x) => x.text).join(' ')}`;
app.scanReply = (r) => ({ ...r, savedNetworks: (app.config.deviceNetworks || []).join(', ') });
};
