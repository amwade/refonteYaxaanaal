// Centrales d'alarme Hikvision AX PRO / AX Hybrid PRO, pilotées en local par l'API ISAPI (HTTP), sans dépendance.
//
// Connexion par session, comme l'interface web de la centrale (d'après la bibliothèque libre hikaxpro, licence MIT) :
//   1. GET  /ISAPI/Security/sessionLogin/capabilities?username=…  → sessionID, challenge, salt, iterations…
//   2. POST /ISAPI/Security/sessionLogin?timeStamp=…  (mot de passe haché en SHA-256 avec sel et défi) → cookie WebSession
//   3. requêtes suivantes avec ce cookie ; JSON avec ?format=json.
// États : /ISAPI/SecurityCP/status/subSystems (partitions), /status/zones (détecteurs), /status/exDevStatus (sirènes,
// claviers, répéteurs…). Commandes : /control/arm/{id}?ways=away|stay, /control/disarm/{id}, /control/bypass/{zone},
// /control/Recoverbypass/{zone}. Sorties relais : /status/outputStatus, /control/outputs/{id} { OutputsCtrl: { switch } }
// (d'après la documentation ISAPI SecurityCP ; non vérifié sur une vraie centrale).
//
// Prudence avec le mot de passe : la centrale verrouille le compte après quelques essais refusés. Au plus un essai refusé,
// puis plus aucun essai pendant 5 min (ou jusqu'au déverrouillage annoncé par la centrale).

'use strict';
const { viaFetch } = require('../../../core/via');
const crypto = require('crypto');
const { netReason, elements, text, xesc } = require('../../video/adapter/camera');

const AUTH_PAUSE_MS = 5 * 60000;
const H = (s) => crypto.createHash('sha256').update(String(s).replace(/\r\n/g, '\n'), 'utf8').digest('hex');

// Mot de passe de /ISAPI/Security/sessionLogin (trois variantes selon la centrale)
function encodePassword(cap, username, password) {
  const it = Math.max(1, Number(cap.iterations) || 1);
  let r;
  if (cap.isIrreversible) {
    r = cap.sessionIDVersion === '2' ? H(username + cap.salt + password) : H(username + cap.salt2 + H(username + cap.salt + password));
    r = H(r + cap.challenge);
    for (let i = 2; i < it; i++) r = H(r);
  } else {
    r = H(password) + cap.challenge;
    for (let i = 1; i < it; i++) r = H(r);
  }
  return r;
}

// ---------- Libellés ----------
const ARMING = { disarm: 'Désarmée', away: 'Armée totale', stay: 'Armée partielle', vacation: 'Armée (vacances)', arming: 'Armement en cours' };
const ZONE_TYPE = {
  Instant: 'Instantanée', Delay: 'Temporisée', Follow: 'Suiveuse', Perimeter: 'Périmétrique', '24h': '24 h/24',
  '24hNoSound': '24 h/24 silencieuse', Emergency: 'Urgence', Fire: 'Incendie', Gas: 'Gaz', Medical: 'Médicale',
  Timeout: 'Temporisation', Key: 'Clé marche/arrêt', 'Non-Alarm': 'Sans alarme'
};
const DETECTOR = [
  [/pircam/i, 'Détecteur de mouvement avec caméra'],
  [/tri(ple)?tech/i, 'Détecteur de mouvement triple technologie'],
  [/dualtech|DTAM/i, 'Détecteur de mouvement double technologie'],
  [/activeInfrared|singleInfrared/i, 'Barrière infrarouge'],
  [/PIR|infraredDetector$|panoramic|motion|curtain/i, 'Détecteur de mouvement'],
  [/magnetShock/i, "Contact d'ouverture et de choc"],
  [/magnet|magnetic/i, "Contact d'ouverture"],
  [/glassBreak/i, 'Détecteur de bris de vitre'],
  [/smoke/i, 'Détecteur de fumée'],
  [/heat/i, 'Détecteur de chaleur'],
  [/CO/, 'Détecteur de monoxyde de carbone'],
  [/gas/i, 'Détecteur de gaz'],
  [/water/i, "Détecteur d'inondation"],
  [/panic/i, "Bouton d'urgence"],
  [/vibration/i, 'Détecteur de vibration'],
  [/temperature|humidity/i, 'Sonde de température'],
  [/smartLock/i, 'Serrure connectée'],
  [/switch/i, 'Interrupteur'],
  [/singleZoneModule/i, "Module d'entrée"],
  [/tamper/i, "Détecteur d'autoprotection"],
  [/displacement/i, 'Détecteur de déplacement']
];
const detectorLabel = (t) => (t ? (DETECTOR.find(([re]) => re.test(t)) || [null, 'Détecteur'])[1] : 'Détecteur');
const isContact = (t) => /magnet|magnetic/i.test(t || '');
const DEVICE_KIND = {
  Siren: 'Sirène', Keypad: 'Clavier', Repeater: 'Répéteur', Output: 'Sortie relais', OutputMod: 'Module de sortie',
  ExtensionModule: "Module d'extension", Remote: 'Télécommande', CardReader: 'Lecteur de badges', Transmitter: 'Émetteur'
};

// Sous-code d'erreur ISAPI → texte
const ISAPI_SUB = {
  notSupport: 'fonction non prise en charge par cette centrale',
  badParameters: 'paramètres refusés',
  invalidOperation: 'opération refusée dans cet état',
  deviceBusy: 'centrale occupée, réessayez'
};

function isapiStatus(body) {
  const s = String(body || '');
  try {
    const j = JSON.parse(s);
    const r = j.ResponseStatus || j;
    return { statusCode: Number(r.statusCode) || null, statusString: r.statusString || null, subStatusCode: r.subStatusCode || null, errorMsg: r.errorMsg || null };
  } catch { /* XML */ }
  return { statusCode: Number(text(s, 'statusCode')) || null, statusString: text(s, 'statusString'), subStatusCode: text(s, 'subStatusCode'), errorMsg: text(s, 'errorMsg') };
}
function isapiError(r, what = "l'opération") {
  const st = isapiStatus(r.text);
  const why = ISAPI_SUB[st.subStatusCode] || st.subStatusCode || st.errorMsg || st.statusString || `HTTP ${r.status}`;
  return Object.assign(new Error(`La centrale a refusé ${what} : ${why}`), { isapi: st, status: r.status });
}

const list = (arr, key) => (Array.isArray(arr) ? arr : arr ? [arr] : []).map((x) => (x && x[key]) || x).filter((x) => x && typeof x === 'object');
const num = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

class HikAlarmClient {
  constructor(cfg) {
    this.cfg = cfg;
    this.cookie = null;
    this.blockedUntil = 0;
    this.loginPromise = null;
  }

  get base() { return `http://${this.cfg.host}${this.cfg.port && this.cfg.port !== 80 ? `:${this.cfg.port}` : ''}`; }
  get paused() { return Date.now() < this.blockedUntil; }
  pauseAfterRefusal(ms = AUTH_PAUSE_MS) { this.blockedUntil = Math.max(this.blockedUntil, Date.now() + ms); this.cookie = null; }
  pausedError() {
    const at = new Date(this.blockedUntil).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return Object.assign(new Error(`Mot de passe refusé par la centrale : nouvel essai à ${at} seulement, pour ne pas bloquer le compte`), { paused: true });
  }

  async raw(method, path, { body, json, auth = true, timeoutMs = 6000 } = {}) {
    const headers = { 'X-Userlevel': '1' };
    if (auth && this.cookie) headers.Cookie = this.cookie;
    if (json !== undefined) { body = JSON.stringify(json); headers['Content-Type'] = 'application/json'; }
    else if (body !== undefined) headers['Content-Type'] = 'application/xml';
    try {
      const res = await viaFetch(this.cfg.via, this.base + path, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
      return { status: res.status, headers: res.headers, text: await res.text() };
    } catch (e) {
      throw Object.assign(new Error(`${this.cfg.host} : ${netReason(e)}`), { network: true });
    }
  }

  // Ouvre une session. Un seul essai ; en cas de refus, pause de 5 min (aucun nouvel essai pendant ce temps).
  async login() {
    if (this.paused) throw this.pausedError();
    const { username, password } = this.cfg;
    const capR = await this.raw('GET', `/ISAPI/Security/sessionLogin/capabilities?username=${encodeURIComponent(username)}`, { auth: false });
    if (capR.status === 404 || capR.status === 405) {
      throw Object.assign(new Error("Pas d'interface ISAPI à cette adresse : est-ce bien une centrale d'alarme Hikvision (AX PRO, AX Hybrid PRO) ?"), { notAlarm: true });
    }
    if (capR.status !== 200) throw new Error(`La centrale a répondu HTTP ${capR.status} à la demande de connexion`);
    const x = capR.text, t = (n) => text(x, n);
    const cap = {
      sessionID: t('sessionID'), challenge: t('challenge'), salt: t('salt') || '', salt2: t('salt2') || '',
      iterations: num(t('iterations')) || 1, isIrreversible: t('isIrreversible') === 'true', sessionIDVersion: t('sessionIDVersion')
    };
    if (!cap.sessionID || !cap.challenge) {
      throw Object.assign(new Error("Réponse de connexion inattendue : cet appareil n'est pas reconnu comme une centrale d'alarme Hikvision"), { notAlarm: true });
    }
    // Compte déjà verrouillé par la centrale (trop d'essais) : surtout ne pas réessayer
    if (t('lockStatus') === 'lock') {
      const s = num(t('unlockTime')) || 0;
      this.pauseAfterRefusal(Math.max(AUTH_PAUSE_MS, s * 1000));
      throw Object.assign(new Error(`Compte « ${username} » verrouillé par la centrale après trop d'essais${s ? ` : déverrouillage dans ${Math.ceil(s / 60)} min` : ''}. Patientez avant de réessayer.`), { notAuthorized: true, locked: true });
    }
    const pw = encodePassword(cap, username, password);
    const body = `<SessionLogin><sessionID>${xesc(cap.sessionID)}</sessionID><userName>${xesc(username)}</userName><password>${pw}</password>` +
      `${cap.sessionIDVersion ? `<sessionIDVersion>${xesc(cap.sessionIDVersion)}</sessionIDVersion>` : ''}</SessionLogin>`;
    const r = await this.raw('POST', `/ISAPI/Security/sessionLogin?timeStamp=${Math.floor(Date.now() / 1000)}`, { body, auth: false });
    if (r.status === 401 || r.status === 403) {
      this.pauseAfterRefusal();
      const left = num(text(r.text, 'retryLoginTime'));
      const locked = text(r.text, 'lockStatus') === 'lock';
      throw Object.assign(new Error(`Identifiant ou mot de passe refusé par la centrale${locked ? ' : compte verrouillé' : left !== null ? ` (encore ${left} essai${left > 1 ? 's' : ''} avant verrouillage du compte)` : ''}`),
        { notAuthorized: true, locked });
    }
    if (r.status !== 200) throw isapiError(r, 'la connexion');
    const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [];
    const sid = text(r.text, 'sessionID') || cap.sessionID;
    this.cookie = (sc[0] && sc[0].split(';')[0]) || `WebSession=${sid}`;
  }

  ensureLogin() {
    if (!this.loginPromise) this.loginPromise = this.login().finally(() => { this.loginPromise = null; });
    return this.loginPromise;
  }

  // Requête authentifiée ; session expirée (401) : une seule reconnexion
  async call(method, path, opts = {}) {
    if (this.paused) throw this.pausedError();
    if (!this.cookie) await this.ensureLogin();
    let r = await this.raw(method, path, opts);
    if (r.status === 401) {
      this.cookie = null;
      await this.ensureLogin();
      r = await this.raw(method, path, opts);
      if (r.status === 401) {
        this.pauseAfterRefusal();
        throw Object.assign(new Error(`Le compte « ${this.cfg.username} » n'a pas accès à cette fonction de la centrale (droits insuffisants)`), { notAuthorized: true });
      }
    }
    return r;
  }

  async getJson(path, what) {
    const r = await this.call('GET', `${path}${path.includes('?') ? '&' : '?'}format=json`);
    if (r.status === 404) throw Object.assign(new Error("Cet appareil Hikvision n'est pas une centrale d'alarme (pas d'API SecurityCP)"), { notAlarm: true });
    if (r.status !== 200) throw isapiError(r, what);
    try { return JSON.parse(r.text); } catch { throw new Error(`Réponse illisible de la centrale (${what})`); }
  }

  async control(path, what, json) {
    const r = await this.call('PUT', `${path}${path.includes('?') ? '&' : '?'}format=json`, json ? { json } : {});
    const st = isapiStatus(r.text);
    if (r.status !== 200 || (st.statusCode && st.statusCode !== 1)) throw isapiError(r, what);
    return st;
  }

  async deviceInfo() {
    const r = await this.call('GET', '/ISAPI/System/deviceInfo');
    if (r.status !== 200) return {};
    const t = (n) => text(r.text, n);
    return { deviceName: t('deviceName'), model: t('model'), serial: t('serialNumber'), firmware: [t('firmwareVersion'), t('firmwareReleasedDate')].filter(Boolean).join(' '), mac: t('macAddress') };
  }

  // Partitions et zones
  async status() {
    const [s, z] = await Promise.all([this.getJson('/ISAPI/SecurityCP/status/subSystems', 'la lecture des partitions'), this.getJson('/ISAPI/SecurityCP/status/zones', 'la lecture des zones')]);
    const subsystems = list(s.SubSysList, 'SubSys').filter((x) => x.enabled !== false).map((x) => ({
      id: num(x.id), name: x.name || `Partition ${x.id}`, arming: x.arming || 'disarm', alarm: x.alarm === true
    }));
    const zones = list(z.ZoneList, 'Zone').map((x) => ({
      id: num(x.id), name: x.name || `Zone ${x.id}`, status: x.status || null,
      open: x.magnetOpenStatus === true || (x.MagnetShockCurrentStatus && x.MagnetShockCurrentStatus.magnetOpenStatus === true) || false,
      tamper: x.tamperEvident === true, bypassed: x.bypassed === true, armed: x.armed === true, alarm: x.alarm === true,
      subsystem: num(x.subSystemNo), linked: Array.isArray(x.linkageSubSystem) ? x.linkageSubSystem.map(Number) : [],
      stayAway: x.stayAway === true, detectorType: x.detectorType || null, zoneType: x.zoneType || null,
      wireless: x.zoneAttrib === 'wireless', battery: num(x.chargeValue), charge: x.charge || null,
      temperature: num(x.temperature), model: x.model || null
    }));
    return { subsystems, zones };
  }

  // Périphériques : sirènes, claviers, répéteurs, modules… (listes « XxxList » de exDevStatus)
  async devices() {
    const j = await this.getJson('/ISAPI/SecurityCP/status/exDevStatus', 'la lecture des périphériques');
    const root = j.ExDevStatus || j;
    const out = [];
    for (const [key, arr] of Object.entries(root)) {
      if (!key.endsWith('List')) continue;
      const kind = key.slice(0, -4);
      for (const x of list(arr, kind === 'Extension' ? 'ExtensionModule' : kind)) {
        out.push({
          kind: DEVICE_KIND[kind] || DEVICE_KIND[kind === 'Extension' ? 'ExtensionModule' : kind] || kind,
          id: num(x.id), name: x.name || `${DEVICE_KIND[kind] || kind} ${x.id}`, status: x.status || null,
          tamper: x.tamperEvident === true, battery: num(x.chargeValue), charge: x.charge || null, model: x.model || null
        });
      }
    }
    return out;
  }

  // Sorties relais (modules de sortie filaires ou radio) : null si la centrale ne les gère pas
  async outputs() {
    const r = await this.call('GET', '/ISAPI/SecurityCP/status/outputStatus?format=json');
    const st = isapiStatus(r.text);
    if (r.status === 404 || st.subStatusCode === 'notSupport') return null;
    if (r.status !== 200) throw isapiError(r, 'la lecture des sorties');
    let j;
    try { j = JSON.parse(r.text); } catch { throw new Error('Réponse illisible de la centrale (sorties)'); }
    return list(j.OutputList || j.OutputStatusList, 'Output').map((x) => ({
      id: num(x.id), name: x.name || `Sortie ${x.id}`,
      on: /^(open|on|true|active|enable)$/i.test(String(x.status ?? x.switch ?? '')), fault: x.status === 'offline'
    })).filter((x) => x.id !== null);
  }
  output(id, on) {
    return this.control(`/ISAPI/SecurityCP/control/outputs/${Number(id)}`, on ? "l'activation de la sortie" : 'la désactivation de la sortie',
      { OutputsCtrl: { switch: on ? 'open' : 'close' } });
  }

  // sid : numéro de partition, ou 0xffffffff pour toutes
  arm(sid, mode) { return this.control(`/ISAPI/SecurityCP/control/arm/${sid}?ways=${mode === 'stay' ? 'stay' : 'away'}`, "l'armement"); }
  disarm(sid) { return this.control(`/ISAPI/SecurityCP/control/disarm/${sid}`, 'le désarmement'); }
  bypass(zoneId, on) { return this.control(`/ISAPI/SecurityCP/control/${on ? 'bypass' : 'Recoverbypass'}/${zoneId}`, on ? 'le contournement de la zone' : 'le rétablissement de la zone'); }

  async logout() {
    if (!this.cookie) return;
    await this.raw('PUT', '/ISAPI/Security/sessionLogout?format=json').catch(() => {});
    this.cookie = null;
  }

  // Joignable ? (sans identifiants)
  async ping() {
    await this.raw('GET', `/ISAPI/Security/sessionLogin/capabilities?username=${encodeURIComponent(this.cfg.username)}`, { auth: false, timeoutMs: 4000 });
  }
}

// Détection à l'ajout : connexion (un seul essai), modèle, partitions, zones, périphériques
async function probeAlarm({ host, port = null, username = 'admin', password = '', via = '' }) {
  const client = new HikAlarmClient({ host, port, username, password, via });
  try {
    await client.login();
    const info = await client.deviceInfo().catch(() => ({}));
    const st = await client.status();
    if (!st.subsystems.length) throw Object.assign(new Error("La centrale ne déclare aucune partition active : activez-en au moins une dans son interface"), { notAlarm: true });
    const devices = await client.devices().catch(() => []);
    return { manufacturer: 'Hikvision', ...info, subsystems: st.subsystems.map(({ id, name }) => ({ id, name })), zoneCount: st.zones.length, deviceCount: devices.length };
  } finally {
    await client.logout();
  }
}

module.exports = { HikAlarmClient, probeAlarm, encodePassword, ARMING, ZONE_TYPE, detectorLabel, isContact, isapiStatus };
