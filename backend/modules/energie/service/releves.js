'use strict';
// Relevé des modules et suivi des changements de relais

exports.fonctions = (app) => {
// comp : « light » (variateur, traité comme un relais) ou « cover » (volet : ni relais, ni état allumé ou éteint)
app.extractSample = function extractSample(statusRpc, switchId, comp = '') {
  const cover = comp === 'cover', relay = cover ? null : statusRpc[`${comp || 'switch'}:${switchId}`];
  const sw = relay || statusRpc[`${cover ? 'cover' : 'pm1'}:${switchId}`] || {};
  const timerEndsAt = sw.timer_started_at && sw.timer_duration ? Math.round((sw.timer_started_at + sw.timer_duration) * 1000) : null;
  return {
    relay: Boolean(relay),
    output: relay ? sw.output : cover ? null : undefined,
    source: sw.source,
    apower: sw.apower ?? 0,
    voltage: sw.voltage ?? null,
    current: sw.current ?? null,
    freq: sw.freq ?? null,
    pf: sw.pf ?? null,
    energyTotalWh: sw.aenergy?.total ?? null,
    tempC: sw.temperature?.tC ?? null,
    overtemp: Array.isArray(sw.errors) && sw.errors.includes('overtemp'),
    errors: sw.errors || [],
    timerEndsAt,
    rssi: statusRpc.wifi?.rssi ?? null,
    uptime: statusRpc.sys?.uptime ?? null,
    updateAvailable: statusRpc.sys?.available_updates?.stable?.version || null
  };
};
;

// Intensité d'un variateur (0 à 100) : null si le module ne la donne pas
app.readLevel = (raw, n) => { const v = raw?.[`light:${n}`]?.brightness; return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null; };
// Volet : état et position (100 = ouvert). Position inconnue tant que le module n'est pas calibré ; un état non prévu reste inconnu
const COVER_STATES = new Set(['open', 'closed', 'opening', 'closing', 'stopped']);
app.readCover = (raw, n) => {
  const c = raw?.[`cover:${n}`];
  if (!c) return null;
  const canPosition = c.pos_control === true, p = c.current_pos;
  return { state: COVER_STATES.has(c.state) ? c.state : null, position: canPosition && typeof p === 'number' && Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : null, canPosition };
};
// Équipement ajouté par Internet : ce que le module commande n'est connu qu'à sa première réponse
app.learnComp = function learnComp(dev, raw) {
  const { cfg } = dev, n = cfg.switchId ?? 0;
  if (cfg.comp || cfg.meterOnly || !app.isLink(cfg.host) || raw[`switch:${n}`] || raw[`pm1:${n}`]) return;
  const comp = raw[`light:${n}`] ? 'light' : raw[`cover:${n}`] ? 'cover' : '';
  if (!comp) return;
  cfg.comp = comp;
  delete cfg.copyOffs; // choisie avant le raccordement : la copie des arrêts n'existe que pour un relais
  dev.client = app.deviceClient(cfg);
  app.saveConfig();
};

// Horloge et plannings du module (lib/arrets-module.js) : décalage de son heure locale (sys.utc_offset ; à défaut, déduit de
// sys.time et sys.unixtime, au quart d'heure), heure connue ou non (unixtime null tant qu'il ne l'a pas reprise d'Internet),
// révision de ses plannings (sys.schedule_rev, change à chaque modification, d'où qu'elle vienne)
app.moduleClock = function moduleClock(sys) {
  if (!sys) return null;
  let utcOffset = typeof sys.utc_offset === 'number' ? sys.utc_offset : null;
  if (utcOffset === null && typeof sys.unixtime === 'number' && /^\d{2}:\d{2}$/.test(sys.time || '')) {
    const local = Number(sys.time.slice(0, 2)) * 60 + Number(sys.time.slice(3)), utc = Math.floor((sys.unixtime % 86400) / 60);
    let diff = local - utc; if (diff > 720) diff -= 1440; if (diff < -720) diff += 1440;
    utcOffset = Math.round(diff / 15) * 15 * 60;
  }
  return { utcOffset, clock: sys.unixtime !== null && sys.unixtime !== undefined, scheduleRev: sys.schedule_rev ?? null };
};
// Relevés qui se chevauchent (commande passée pendant le relevé régulier, module plus lent que l'intervalle) : chacun est
// numéroté, une réponse arrivée après celle d'un relevé plus récent est ignorée (elle ramènerait un état dépassé), et l'état
// précédent est lu au moment d'appliquer la réponse. Un changement du relais n'est ainsi traité qu'une fois : une seule ligne
// au journal, avec l'auteur de la commande, une seule coupure pour les économies (vu le 11 déc. 2026 : « allumé » écrit deux
// fois, la seconde sans auteur).
const PAUSE_MS = 5 * 60000;
app.pollDevice = async function pollDevice(dev) {
  // Mot de passe manquant ou refusé, ou module saturé : plus de demande pendant 5 min (sinon il reste bloqué)
  if (dev.retry && dev.retry.client === dev.client && Date.now() < dev.retry.at) return;
  const seq = dev.pollSeq = (dev.pollSeq || 0) + 1;
  const stale = () => seq < (dev.pollDone || 0);
  try {
    if (!dev.info) dev.info = await dev.client.getDeviceInfo();
    const raw = await dev.client.getStatus();
    if (stale()) return;
    dev.pollDone = seq;
    const wasOnline = dev.online;
    const prev = dev.status, prevOutput = prev?.output;
    app.learnComp(dev, raw);
    const comp = dev.cfg.comp || '', canal = dev.cfg.switchId ?? 0;
    const s = app.extractSample(raw, canal, comp);
    dev.level = comp === 'light' ? app.readLevel(raw, canal) : null;
    dev.cover = comp === 'cover' ? app.readCover(raw, canal) : null;
    if (!s.relay && comp !== 'cover') s.output = (s.apower || 0) >= (dev.cfg.onThresholdW ?? 3); // mesure seule : « en marche » d'après la puissance
    dev.channels = app.compIds(raw, comp || 'switch');
    dev.sys = app.moduleClock(raw.sys);
    dev.inputs = app.readInputs(raw);
    s.ts = Date.now();
    dev.status = s;
    dev.online = true;
    dev.lastError = null;
    dev.lastSeen = s.ts;
    app.store.addSample(dev.cfg.id, s);
    app.power?.onSample(dev, s); // coupures (uptime revenu à zéro) et tension
    if (wasOnline === false && dev.lastSeenLogged) app.logEvent(dev.cfg.id, 'online', `${dev.cfg.name} de nouveau joignable`);
    if (s.relay) { // « Allumé depuis 07:30 » : heure du dernier changement, sinon celle du journal au premier relevé
      if (prevOutput === undefined) { dev.stateSince = app.lastSwitchTs(dev.cfg.id, s.output); dev.seenSince = s.ts; }
      else if (prevOutput !== s.output) dev.stateSince = dev.seenSince = s.ts;
    }
    if (s.relay && prevOutput !== undefined && prevOutput !== s.output) {
      // commande passée depuis le back-office il y a moins d'une minute : on note son auteur
      // commande d'un scénario : son nom remplace « back-office Yaxaanaal »
      const pend = app.viaPlatform(dev, s.source) && dev.pendingBy && Date.now() - dev.pendingBy.at < 60000 ? dev.pendingBy : null;
      dev.pendingBy = null;
      app.logEvent(dev.cfg.id, s.output ? 'on' : 'off', `${dev.cfg.name} ${s.output ? 'allumé' : 'éteint'}`, pend ? pend.label || app.SOURCE_LABEL.HTTP_in : app.SOURCE_LABEL[s.source] || s.source || '', pend?.who || '');
      // Économies : coupure par la plateforme (scénario, arrêt programmé, minuterie posée ici, commande à distance), jamais l'interrupteur mural
      const timer = s.source === 'timer' && dev.timerByPlatform && s.ts <= dev.timerByPlatform.until + 5 * 60000;
      if (!s.output) {
        const origin = pend ? pend.origin || 'remote' : timer ? 'timer' : null;
        app.economies?.onCut(dev, { origin, label: pend?.label || (origin === 'timer' ? `minuterie de ${app.nfr(dev.timerByPlatform.minutes)} min` : origin === 'remote' ? 'commande à distance' : ''), prev, ts: s.ts });
        dev.timerByPlatform = null;
      } else app.economies?.onOn(dev, s.ts);
    }
    dev.lastSeenLogged = true;
  } catch (e) {
    if (stale()) return;
    dev.pollDone = seq;
    const wasOnline = dev.online;
    dev.online = false;
    dev.lastError = e.message;
    dev.retry = e.auth || e.busy ? { client: dev.client, at: Date.now() + PAUSE_MS } : null;
    if (wasOnline) app.logEvent(dev.cfg.id, 'offline', `${dev.cfg.name} injoignable`, e.message);
  }
};
;

app.pollAll = async function pollAll() {
  await Promise.all([...app.devices.values()].map(app.pollDevice));
  app.sensors?.tick().catch((e) => console.error(`Capteurs : ${e.message}`)); // après les modules : leur état (joignable ou non) est à jour
};
};

exports.demarrer = (app) => {
// Composants d'un Shelly : relais « switch:N » (1PM, 2PM, Pro 4PM…) ou mesure seule « pm1:N » (PM Mini, sans relais)
// États des entrées du module (« input:N », contact sec) : gardés à part du relevé, jamais renvoyés par l'API des équipements
app.readInputs = (raw) => Object.fromEntries(Object.keys(raw || {}).filter((k) => /^input:\d+$/.test(k) && typeof raw[k]?.state === 'boolean').map((k) => [Number(k.slice(6)), raw[k].state]));
app.compIds = (raw, kind) => Object.keys(raw || {}).filter((k) => new RegExp(`^${kind}:\\d+$`).test(k))
  .map((k) => Number(k.split(':')[1])).sort((a, b) => a - b);
// Un relais commandable ? (inconnu avant la première lecture : on se fie à la configuration)
// Un variateur compte comme un relais, un volet jamais
app.hasRelay = (dev) => !dev.cfg.meterOnly && dev.cfg.comp !== 'cover' && dev.status?.relay !== false;
// Vrai relais seulement : réglage de démarrage et plannings du module n'existent pas de la même façon sur un variateur
app.hasSwitch = (dev) => app.hasRelay(dev) && !dev.cfg.comp;
// Appareils de la plateforme sur le même Shelly (même adresse), relais n
app.sameShelly = (host, n, via = '') => [...app.devices.values()].find((d) => d.cfg.host === host && (d.cfg.via || '') === (via || '') && (d.cfg.switchId ?? 0) === n);
;

// Changement venu de la passerelle ? En HTTP sur le réseau local, le module note « HTTP_in ». Par Internet, la valeur que
// le module note n'est pas documentée (à vérifier sur un vrai module) : on écarte seulement les sources connues d'ailleurs.
app.OUTSIDE_SOURCES = new Set(['button', 'switch', 'input', 'SHC', 'cloud', 'timer', 'schedule', 'init', 'loopback']);
app.viaPlatform = (dev, source) => source === 'HTTP_in' || (app.isLink(dev.cfg.host) && !app.OUTSIDE_SOURCES.has(source));
;
app.pollMs = (app.config.pollIntervalSeconds || 10) * 1000;
};
