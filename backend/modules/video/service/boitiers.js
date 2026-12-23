'use strict';
// Boîtiers de site : liaison avec les appareils d'un site quand la passerelle est ailleurs (adapter/boitiers.js).
const { BoxHub } = require('../adapter/boitiers');
const { setBoxes } = require('../../../core/via');

exports.fonctions = (app) => {
app.boxName = (id) => app.boitiers.record(id)?.name || 'Boîtier retiré';
app.publicBox = function publicBox(b) {
  const s = app.boitiers.state(b.id);
  return { id: b.id, name: b.name, createdAt: b.createdAt, connected: s.connected, since: s.since, lastSeen: s.lastSeen, seen: s.seen,
    cameras: app.config.cameras.filter((c) => c.via === b.id).length,
    alarms: (app.config.alarms || []).filter((c) => c.via === b.id).length,
    terminals: (app.config.accessTerminals || []).filter((c) => c.via === b.id).length,
    meters: [...(app.config.meters || []), ...(app.config.solar || [])].filter((c) => c.via === b.id).length,
    modules: new Set((app.config.devices || []).filter((c) => c.via === b.id).map((c) => c.host)).size };
};

// Réponse du boîtier : relue (tailles bornées), puis comparée aux appareils déjà ajoutés par ce boîtier
const clean = (v, depth = 0) => {
  if (typeof v === 'string') return v.slice(0, 300);
  if (v === null || typeof v !== 'object') return v;
  if (depth > 4) return null;
  if (Array.isArray(v)) return v.slice(0, 300).map((x) => clean(x, depth + 1));
  return Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [k.slice(0, 40), clean(x, depth + 1)]));
};
app.boxScan = async function boxScan(id, kind, networks = '') {
  const r = clean(await app.boitiers.scan(id, kind, networks));
  if (!r || r.error) throw new Error(r?.error || 'réponse vide du boîtier');
  const key = kind === 'cameras' ? 'cameras' : 'items';
  const found = (Array.isArray(r[key]) ? r[key] : []).filter((x) => x && typeof x.ip === 'string' && typeof x.address === 'string');
  const behind = (list) => list.filter((c) => c.via === id);
  const known = {
    modules: (it) => {
      const all = behind([...app.devices.values()].map((d) => ({ ...d.cfg, mac: d.info?.mac })));
      const same = all.filter((c) => c.host === it.address || (app.normMac(it.mac).length === 12 && app.normMac(c.mac) === app.normMac(it.mac)));
      return same.length ? { id: same[0].id, name: same.map((c) => c.name).join(', ') } : null;
    },
    cameras: (it) => {
      const c = behind([...app.cameras.values()].map((x) => x.cfg)).find((x) => x.host === it.address || x.host === it.ip);
      return c ? { id: c.id, name: c.name } : null;
    },
    alarm: (it) => app.knownAmong(behind([...app.alarms.alarms.values()].map((x) => x.cfg)), it.ip, null, it),
    access: (it) => app.knownAmong(behind([...app.access.terminals.values()].map((x) => x.cfg)), it.ip, null, it)
  }[kind];
  // Un ZKTeco appelle lui-même la passerelle : il ne s'ajoute pas par un boîtier
  r[key] = found.filter((it) => kind !== 'access' || !it.zk).map((it) => { const k = known(it); return { ...it, known: k ? { id: k.id, name: k.name, moved: null } : null }; });
  return { ...r, savedNetworks: networks };
};
// Boîtier demandé à l'ajout d'un appareil ('' : réseau de la passerelle, impossible pour un serveur en ligne)
app.checkVia = function checkVia(value, what) {
  const via = String(value || '');
  if (!via) {
    if (app.HOSTED) throw app.httpError(409, `${what} sur un serveur en ligne : choisissez le boîtier de site`);
    return '';
  }
  if (!app.boitiers.record(via)) throw app.httpError(400, 'Boîtier de site inconnu');
  if (!app.boitiers.state(via).connected) throw app.httpError(409, `Le boîtier « ${app.boxName(via)} » est hors ligne : démarrez-le sur le site, puis réessayez`);
  return via;
};
};

exports.demarrer = (app) => {
app.config.boxes = app.config.boxes || [];
app.boitiers = new BoxHub({
  boxes: () => app.config.boxes, save: () => app.saveConfig(),
  onUp: (b, { first }) => {
    if (first) app.logEvent(b.id, 'admin', `Boîtier de site « ${b.name} » raccordé`);
    // Les caméras de ce boîtier sont de nouveau joignables : sans attendre le prochain relevé
    setImmediate(() => {
      for (const cam of app.cameras?.values() || []) if (cam.cfg.via === b.id) app.pollCamera(cam);
      for (const dev of app.devices?.values() || []) if (dev.cfg.via === b.id) app.pollDevice(dev).catch(() => {});
    });
  }
});
setBoxes({ route: (id) => app.boitiers.route(id), name: (id) => app.boxName(id) });
};
