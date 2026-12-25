'use strict';
// Ajout et vues des équipements
const { MODELS } = require('../../recherche/adapter/decouverte-appareils');
const { describePlanning } = require('./plannings');
const { scrub: noIp } = require('../../sites/service/console');
const crypto = require('crypto');

// Code de commande d'un équipement (4 à 8 chiffres) : même règle que le code d'une centrale d'alarme. Haché par scrypt avec un sel
// propre, jamais renvoyé ; 5 codes faux bloquent les commandes manuelles de cet équipement 5 min. Les arrêts automatiques
// (planning, scénario, minuterie, arrêt quotidien) ne le demandent pas.
const CODE_MAX_FAILS = 5, CODE_LOCK_MS = 5 * 60 * 1000;
const hashControlCode = (code, salt) => crypto.scryptSync(String(code), salt, 32).toString('hex');

// Ce que commande un canal qui n'est pas un relais (cfg.comp)
const COMP_LABEL = { light: 'variateur', cover: 'volet' };
exports.COMP_LABEL = COMP_LABEL;

exports.fonctions = (app) => {
// Enregistre les canaux « chans » d'un Shelly : un appareil de la plateforme par relais (ou par mesure)
app.addShellyChannels = function addShellyChannels({ host, password, type, room, building, site = null, meterOnly = false, via = '', comp = '' }, base, chans, total, actor) {
  const added = [], what = meterOnly ? 'mesure' : COMP_LABEL[comp] || 'relais';
  for (const n of chans) {
    const name = total > 1 ? `${base} (${what} ${n + 1})` : base;
    let newId = app.slugify(name);
    while (app.devices.has(newId) || app.cameras.has(newId) || app.alarms.has(newId) || app.access.has(newId)) newId += '-2';
    const cfg = { id: newId, name, type: app.TYPE_LABEL[type] ? type : 'other', room: String(room || '').trim().slice(0, 60), host, switchId: n, password, ...(via ? { via } : {}),
      ...(String(building || '').trim() ? { building: String(building).trim().slice(0, 60) } : {}),
      ...(site ? { site } : {}), ...(meterOnly ? { meterOnly: true } : {}), ...(comp ? { comp } : {}) };
    app.config.devices.push(cfg);
    app.registerDevice(cfg);
    added.push(newId);
    app.logEvent(newId, 'added', `${name} ajouté à la plateforme`,
      [app.isLink(host) ? 'par Internet' : via ? `boîtier « ${app.boxName(via)} »` : host, total > 1 && `${what} ${n + 1} sur ${total}`, meterOnly && 'mesure seule, sans relais', total === 1 && COMP_LABEL[comp]].filter(Boolean).join(' · '), actor);
  }
  app.saveConfig();
  return added;
};
;

// Vérifie le code d'une commande manuelle. Renvoie null si elle peut partir, sinon { status, body } à renvoyer tel quel.
app.checkControlCode = function checkControlCode(dev, code, from) {
  if (!dev.cfg.codeHash) return null;
  const now = Date.now();
  if (dev.codeLockedUntil > now) return { status: 423, body: { error: `Trop de codes erronés : commandes de ${dev.cfg.name} bloquées jusqu'à ${new Date(dev.codeLockedUntil).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, reason: 'code' } };
  const s = String(code ?? '').trim();
  if (!s) return { status: 403, body: { error: `${dev.cfg.name} est protégé par un code de commande`, reason: 'code' } };
  const ok = /^\d{4,8}$/.test(s) && crypto.timingSafeEqual(Buffer.from(hashControlCode(s, dev.cfg.codeSalt), 'hex'), Buffer.from(dev.cfg.codeHash, 'hex'));
  if (ok) { dev.codeFails = 0; return null; }
  dev.codeFails = (dev.codeFails || 0) + 1;
  if (dev.codeFails >= CODE_MAX_FAILS) {
    dev.codeFails = 0; dev.codeLockedUntil = now + CODE_LOCK_MS;
    app.logEvent(dev.cfg.id, 'code', `${CODE_MAX_FAILS} codes erronés : commandes de ${dev.cfg.name} bloquées 5 min`, '', from);
    return { status: 423, body: { error: `Code incorrect. ${CODE_MAX_FAILS} essais erronés : commandes bloquées jusqu'à ${new Date(dev.codeLockedUntil).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, reason: 'code' } };
  }
  const left = CODE_MAX_FAILS - dev.codeFails;
  return { status: 403, body: { error: `Code incorrect (encore ${left} essai${left > 1 ? 's' : ''} avant blocage des commandes)`, reason: 'code' } };
};
// Pose ou retire le code (null ou vide : retrait). Lève une erreur de validation si le code n'a pas 4 à 8 chiffres.
app.setControlCode = function setControlCode(dev, code, actor) {
  const had = Boolean(dev.cfg.codeHash);
  if (code === null || code === '') {
    delete dev.cfg.codeHash; delete dev.cfg.codeSalt; dev.codeFails = 0; dev.codeLockedUntil = 0;
    if (had) app.logEvent(dev.cfg.id, 'settings', `Code de commande de ${dev.cfg.name} retiré`, '', actor);
    return;
  }
  const s = String(code).trim();
  if (!/^\d{4,8}$/.test(s)) { const e = new Error('Code de commande : 4 à 8 chiffres'); e.status = 400; throw e; }
  dev.cfg.codeSalt = crypto.randomBytes(16).toString('hex');
  dev.cfg.codeHash = hashControlCode(s, dev.cfg.codeSalt);
  dev.codeFails = 0; dev.codeLockedUntil = 0;
  app.logEvent(dev.cfg.id, 'settings', `Code de commande de ${dev.cfg.name} ${had ? 'changé' : 'posé'}`, '', actor);
};

app.publicDevice = function publicDevice(dev) {
  const { password, moduleJobs, moduleJobsRev, codeHash, codeSalt, comp, guard, ...cfg } = dev.cfg;
  const st = app.deviceStats(cfg.id), now = Date.now(), offNow = app.deviceOffHours(dev.cfg, now);
  return {
    type: 'other', ...cfg, typeLabel: app.TYPE_LABEL[cfg.type] || app.TYPE_LABEL.other,
    protected: Boolean(password), codeLock: Boolean(codeHash), guarded: Boolean(guard), online: dev.online, lastSeen: dev.lastSeen, lastError: dev.lastError,
    model: dev.info?.model || null, app: dev.info?.app || null, gen: dev.info?.gen || null,
    modelLabel: MODELS[dev.info?.app]?.[0] || null, // nom du produit sans marque (« 1PM Gen3 »), jamais le code « S1PMG3 »
    firmware: dev.info?.ver || null, mac: dev.info?.mac || null, shellyId: dev.info?.id || null,
    status: dev.status,
    // Réglage continu : intensité d'un variateur, position d'un volet ; null pour un relais ou une mesure
    control: comp === 'light' ? 'brightness' : comp === 'cover' ? 'cover' : null, level: dev.level ?? null,
    ...(comp === 'cover' ? { cover: dev.cover || { state: null, position: null, canPosition: false } } : {}),
    relay: app.hasRelay(dev), channel: cfg.switchId ?? 0, channelCount: dev.channels?.length || (cfg.meterOnly ? 0 : null),
    missingChannels: app.hasRelay(dev) || comp === 'cover' ? (dev.channels || []).filter((n) => !app.sameShelly(cfg.host, n, cfg.via)) : [],
    todayWh: app.round(st.todayWh), yesterdaySameTimeWh: app.round(st.yesterdaySameTimeWh), yesterdayWh: app.round(st.yesterdayWh),
    onMinutesToday: st.onMinutesToday, offHours24hWh: app.round(st.offHours24hWh), offHours24hMin: st.offHours24hMin,
    offHoursTodayWh: app.round(st.offHoursTodayWh),
    site: app.localSites.of(cfg), offHoursNow: offNow, stateSince: dev.stateSince ?? null,
    offHoursSince: offNow && dev.status?.output ? app.deviceOffSince(dev, cfg, now) : null,
    offsCopy: app.moduleOffs ? app.moduleOffs.view(dev) : null, // arrêts copiés dans le module (back-office seulement)
    planningText: describePlanning(cfg.planning), nextAction: app.hasRelay(dev) && app.plannings ? app.plannings.next(dev.cfg)[0] || null : null,
    ...(cfg.via ? { boxName: app.boxName(cfg.via) } : {}),
    internet: app.isLink(cfg.host), ...(app.isLink(cfg.host) ? { link: app.liens.state(app.linkIdOf(cfg.host)) } : {})
  };
};
;

// Équipement vu de la supervision : ni adresse IP, ni MAC, ni identifiant ou code du module (`modelLabel` reste)
app.frontDevice = function frontDevice(dev) {
  const { host, via, boxName, mac, shellyId, model, app: _codeModule, gen, lastError, offsCopy, copyOffs, ...d } = app.publicDevice(dev);
  return { ...d, lastError: lastError && noIp(lastError) };
};
};

exports.demarrer = (app) => {
;
// Centrale vue de la supervision : ni identifiant, ni interface web, ni adresse, ni numéro de série
app.frontAlarm = ({ username, webUrl, host, port, serial, lastError, via, boxName, ...a }) => ({ ...a, lastError: lastError && noIp(lastError) });
};
