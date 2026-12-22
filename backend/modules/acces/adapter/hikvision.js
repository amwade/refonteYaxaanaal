// Terminaux Hikvision (DS-K1T… « MinMoe » : visage, empreinte, badge, code) en ISAPI, authentification Digest.
// Utilisateurs : /ISAPI/AccessControl/UserInfo · badges : CardInfo · visages : /ISAPI/Intelligent/FDLib ·
// empreintes : FingerPrint · journal : AcsEvent · porte : RemoteControl/door.
// Références : guide communautaire hikvision-best-practices (codes d'événements, corps des requêtes). Les appels
// d'empreinte et de capture du visage suivent la documentation ISAPI « Person-Based Access Control » et sont à
// vérifier sur chaque modèle : la passerelle signale clairement un appel refusé par le terminal.
'use strict';
const { DigestClient } = require('./digest');
const { text } = require('../../video/adapter/camera');

// Événements major 5 : minor → [mode de vérification, accès accordé, précision]
const MINOR = {
  1: ['card', true], 2: ['card', true], 3: ['card', false, 'code du badge erroné'], 4: ['card', false, 'code non saisi à temps'],
  6: ['card', false, 'pas de droit sur cette porte'], 7: ['card', false, 'hors de la plage horaire'], 8: ['card', false, 'badge expiré'],
  9: ['card', false, 'badge inconnu'], 10: ['card', false, 'anti-retour'], 16: ['multi', true],
  38: ['finger', true], 39: ['finger', false, 'empreinte non reconnue'], 40: ['multi', true], 41: ['multi', false],
  49: ['finger', false, 'empreinte inconnue'], 54: ['multi', true], 57: ['multi', true], 60: ['multi', true], 61: ['multi', false],
  75: ['face', true], 76: ['face', false, 'visage non reconnu'], 77: ['face', true], 78: ['face', false],
  80: ['face', false, 'visage non reconnu'], 101: ['pin', true], 102: ['pin', false, 'code erroné'],
  104: ['face', false, 'personne non détectée'], 151: ['pin', false, 'code erroné'], 152: [null, false, 'matricule inconnu'], 153: ['multi', true]
};
const DOOR = { 27: ['forced', 'Porte forcée'], 28: ['held', 'Porte restée ouverte trop longtemps'], 23: ['button', 'Bouton de sortie'] };
const pad = (n) => String(Math.abs(n)).padStart(2, '0');
function isoLocal(ts) {
  const d = new Date(ts), off = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${off >= 0 ? '+' : '-'}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
}
const verifyMethod = (m) => (/face/i.test(m) ? 'face' : /fp|finger/i.test(m) ? 'finger' : /card/i.test(m) ? 'card' : /pw|password|employee/i.test(m) ? 'pin' : null);
const SUB = { employeeNoAlreadyExist: 'matricule déjà présent', notSupport: 'fonction non prise en charge par ce terminal',
  badParameters: 'paramètres refusés', invalidOperation: 'opération refusée', deviceBusy: 'terminal occupé', lowPrivilege: 'droits insuffisants du compte' };
// Résultat d'un envoi d'empreinte (cardReaderRecvStatus) : 1 = gardée par le lecteur ; tout autre code est un refus
const FP_RECV = { 0: 'échec', 2: "module d'empreinte injoignable", 3: 'empreinte de mauvaise qualité : recommencez la lecture', 4: 'mémoire du lecteur pleine',
  5: 'ce doigt est déjà enregistré sur le lecteur', 6: 'numéro de doigt déjà pris', 7: 'numéro de doigt refusé' };
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
// Demande de capture du visage : sa forme varie d'un micrologiciel à l'autre. On passe à la suivante seulement si le lecteur
// refuse la forme elle-même (badParameters…), jamais sur un autre refus.
const faceCond = (ns, fields) => `<CaptureFaceDataCond${ns ? ` ${ns}` : ''}>${fields}</CaptureFaceDataCond>`;
const NO_IR = '<captureInfrared>false</captureInfrared>';
const FACE_CONDS = () => [faceCond(ISAPI_NS, `${NO_IR}<dataType>url</dataType>`), faceCond(ISAPI_NS, `${NO_IR}<dataType>binary</dataType>`),
  faceCond(ISAPI_NS, NO_IR), faceCond('version="2.0" xmlns="http://www.hikvision.com/ver20/XMLSchema"', `${NO_IR}<dataType>url</dataType>`), faceCond('', NO_IR)];
const BAD_FORM = /badParameters|badXmlFormat|badXmlContent|MessageParametersLack|badURLFormat/i;
const ISAPI_NS = 'version="2.0" xmlns="http://www.isapi.org/ver20/XMLSchema"';

// Raison donnée par le terminal quand il refuse (XML ou JSON ISAPI) : indispensable pour dépanner un lecteur réel
function refusal(r) {
  const raw = r.buffer.toString('utf8');
  let j = null;
  try { j = JSON.parse(raw); } catch { /* XML */ }
  const sub = j?.subStatusCode || text(raw, 'subStatusCode'), msg = j?.errorMsg || text(raw, 'errorMsg') || j?.statusString || text(raw, 'statusString');
  const field = j?.errorMsg || text(raw, 'errorMsg'); // souvent le nom du paramètre en cause
  return [SUB[sub] || sub || msg, sub && field && field !== sub ? field : '', `HTTP ${r.status}`].filter(Boolean).join(', ');
}

class HikAccess {
  constructor(cfg) {
    this.cfg = cfg;
    this.http = new DigestClient({ host: cfg.host, port: cfg.port, username: cfg.username, password: cfg.password, via: cfg.via });
    this.since = Date.now() - 120000;
    this.seen = new Set();
  }
  get paused() { return this.http.paused; }
  get pausedUntil() { return this.http.blockedUntil; }

  // JSON ISAPI : refuse les réponses en erreur (statusCode ≠ 1 ou HTTP ≥ 400)
  async json(method, path, body, { timeoutMs } = {}) {
    const r = await this.http.request(method, path, {
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      headers: body === undefined ? {} : { 'Content-Type': typeof body === 'string' ? 'application/xml' : 'application/json' }, timeoutMs
    });
    const raw = r.buffer.toString('utf8');
    let data = null;
    try { data = JSON.parse(raw); } catch { /* réponse XML */ }
    const code = data ? data.statusCode : Number(text(raw, 'statusCode')) || null;
    const sub = data ? data.subStatusCode : text(raw, 'subStatusCode');
    if (r.status === 404 || r.status === 405) throw Object.assign(new Error('fonction non prise en charge par ce terminal'), { unsupported: true });
    if (r.status >= 400 || (code != null && code !== 1)) {
      const msg = SUB[sub] || sub || data?.errorMsg || data?.statusString || text(raw, 'statusString') || `erreur HTTP ${r.status}`;
      throw Object.assign(new Error(msg), { sub, unsupported: sub === 'notSupport' || sub === 'methodNotAllowed' });
    }
    return data ?? raw;
  }

  static async probe(cfg) {
    const t = new HikAccess(cfg);
    const r = await t.http.request('GET', '/ISAPI/System/deviceInfo');
    if (r.status !== 200 || !/<DeviceInfo/i.test(r.buffer.toString('utf8'))) throw Object.assign(new Error("ce n'est pas un appareil Hikvision"), { notThisBrand: true });
    const xml = r.buffer.toString('utf8');
    try { await t.json('GET', '/ISAPI/AccessControl/UserInfo/capabilities?format=json'); }
    catch (e) { if (e.auth) throw e; throw new Error(`Appareil Hikvision ${text(xml, 'model') || ''} : ce n'est pas un terminal de contrôle d'accès`); }
    let face = false, doors = 1;
    try { await t.json('GET', '/ISAPI/Intelligent/FDLib/capabilities?format=json'); face = true; } catch (e) { if (e.auth) throw e; }
    try {
      const caps = await t.json('GET', '/ISAPI/AccessControl/RemoteControl/door/capabilities');
      const m = String(caps).match(/<doorNo[^>]*max="(\d+)"/); if (m) doors = Number(m[1]) || 1;
    } catch (e) { if (e.auth) throw e; }
    return {
      manufacturer: 'Hikvision', model: text(xml, 'model') || '', serial: text(xml, 'serialNumber') || '', mac: text(xml, 'macAddress') || '',
      firmware: [text(xml, 'firmwareVersion'), text(xml, 'firmwareReleasedDate')].filter(Boolean).join(' '), deviceName: text(xml, 'deviceName') || '',
      doors, capabilities: { face, finger: true, card: true, pin: true, captureFace: face, captureFinger: true, importUsers: true }
    };
  }

  async ping() { await this.json('GET', '/ISAPI/AccessControl/UserInfo/Count?format=json'); }

  async upsertUser(p) {
    const valid = { enable: true, beginTime: `${p.validFrom || '2020-01-01'}T00:00:00`, endTime: `${p.validTo || '2037-12-31'}T23:59:59`, timeType: 'local' };
    const info = { employeeNo: p.id, name: p.name.slice(0, 32), userType: 'normal', Valid: valid, doorRight: '1',
      RightPlan: [{ doorNo: 1, planTemplateNo: '1' }], ...(p.pin ? { password: p.pin } : {}) };
    try { await this.json('PUT', '/ISAPI/AccessControl/UserInfo/SetUp?format=json', { UserInfo: info }); }
    catch (e) {
      if (!e.unsupported) throw e;
      try { await this.json('POST', '/ISAPI/AccessControl/UserInfo/Record?format=json', { UserInfo: info }); }
      catch (e2) { if (e2.sub !== 'employeeNoAlreadyExist' && !/exist/i.test(e2.message)) throw e2; await this.json('PUT', '/ISAPI/AccessControl/UserInfo/Modify?format=json', { UserInfo: info }); }
    }
    // Badge : on remplace ceux de la personne
    await this.json('PUT', '/ISAPI/AccessControl/CardInfo/Delete?format=json', { CardInfoDelCond: { EmployeeNoList: [{ employeeNo: p.id }] } }).catch(() => {});
    if (p.card) await this.json('POST', '/ISAPI/AccessControl/CardInfo/Record?format=json', { CardInfo: { employeeNo: p.id, cardNo: p.card, cardType: 'normalCard' } });
    // Visage et empreintes : on n'efface que ce qu'on remplace ou ce qui a été supprimé dans la plateforme. Ce qui a été
    // enregistré directement sur le lecteur reste (l'effacer faisait refuser la personne à la porte).
    if (p.capabilities?.face !== false && (p.face || p.dropFace)) {
      await this.deleteFace(p.id).catch(() => {});
      if (p.face) await this.sendFace(p.id, p.face);
    }
    const fingers = p.fingers || [];
    if (fingers.length || p.dropFingers) {
      await this.deleteFingers(p.id);
      for (const f of fingers) await this.sendFinger(p.id, f);
    }
    await this.checkStored(p);
  }

  async sendFace(id, jpeg) {
    const form = new FormData();
    form.append('FaceDataRecord', JSON.stringify({ faceLibType: 'blackFD', FDID: '1', FPID: id }));
    form.append('img', new Blob([jpeg], { type: 'image/jpeg' }), 'visage.jpg');
    const r = await this.http.request('POST', '/ISAPI/Intelligent/FDLib/FaceDataRecord?format=json', { body: form, timeoutMs: 15000 });
    const d = (() => { try { return JSON.parse(r.buffer.toString('utf8')); } catch { return {}; } })();
    if (r.status >= 400 || (d.statusCode != null && d.statusCode !== 1)) {
      throw new Error(`photo refusée par le terminal (${d.subStatusCode || d.errorMsg || `HTTP ${r.status}`}) : visage de face, net et bien éclairé, JPEG de 200 ko au plus`);
    }
  }

  async deleteFingers(id) {
    try {
      await this.json('PUT', '/ISAPI/AccessControl/FingerPrint/Delete?format=json', { FingerPrintDelete: { mode: 'byEmployeeNo', EmployeeNoDetail: { employeeNo: id } } });
      // L'effacement continue après la réponse : envoyer trop tôt fait refuser la nouvelle empreinte
      for (let i = 0; i < 10; i++) {
        const st = await this.json('GET', '/ISAPI/AccessControl/FingerPrint/DeleteProcess?format=json');
        if (st?.FingerPrintDeleteProcess?.status !== 'processing') break;
        await sleep(500);
      }
    } catch (e) { if (e.auth || e.network) throw e; }
  }

  async sendFinger(id, f) {
    const cfg = { FingerPrintCfg: { employeeNo: id, enableCardReader: [1], fingerPrintID: f.finger + 1, fingerType: 'normalFP', fingerData: f.data.toString('base64') } };
    let rep;
    try { rep = await this.json('POST', '/ISAPI/AccessControl/FingerPrint/SetUp?format=json', cfg); }
    catch (e) {
      if (!e.unsupported) throw e;
      rep = await this.json('POST', '/ISAPI/AccessControl/FingerPrintDownload?format=json', cfg);
    }
    let st = rep?.FingerPrintStatus;
    for (let i = 0; i < 20 && (st ? st.status === 'processing' : rep?.statusCode === undefined); i++) {
      await sleep(500);
      rep = await this.json('GET', '/ISAPI/AccessControl/FingerPrintProgress?format=json');
      st = rep?.FingerPrintStatus;
    }
    const bad = (st?.StatusList || []).find((x) => x.cardReaderRecvStatus !== undefined && x.cardReaderRecvStatus !== 1);
    if (bad || st?.status === 'failed') {
      const code = bad?.cardReaderRecvStatus;
      throw new Error(`empreinte refusée par le terminal (${[FP_RECV[code] || bad?.errorMsg, code === undefined ? '' : `code ${code}`].filter(Boolean).join(', ') || 'sans précision'})`);
    }
  }

  // Le lecteur a-t-il vraiment gardé ce qu'on lui a envoyé ? Sa fiche compte les visages et les empreintes.
  async checkStored(p) {
    const fingers = (p.fingers || []).length;
    if (!p.face && !fingers) return;
    let u;
    try {
      const d = await this.json('POST', '/ISAPI/AccessControl/UserInfo/Search?format=json',
        { UserInfoSearchCond: { searchID: 'yax-check', searchResultPosition: 0, maxResults: 1, EmployeeNoList: [{ employeeNo: p.id }] } });
      u = d?.UserInfoSearch?.UserInfo?.find((x) => String(x.employeeNo) === p.id);
    } catch (e) { if (e.auth || e.network) throw e; }
    if (!u) return; // lecteur sans recherche par matricule : rien à comparer
    if (p.face && p.capabilities?.face !== false && u.numOfFace === 0) throw new Error("le terminal n'a pas gardé la photo du visage : reprenez une photo de face, nette et bien éclairée");
    if (fingers && u.numOfFP !== undefined && u.numOfFP < fingers) throw new Error(`le terminal n'a pas gardé l'empreinte (${u.numOfFP} sur ${fingers}) : supprimez-la et recommencez la lecture`);
  }

  deleteFace(id) {
    return this.json('PUT', '/ISAPI/Intelligent/FDLib/FDSearch/Delete?format=json&FDID=1&faceLibType=blackFD', { FPID: [{ value: id }] });
  }

  async deleteUser(id) {
    await this.deleteFace(id).catch(() => {});
    try { await this.json('PUT', '/ISAPI/AccessControl/UserInfo/Delete?format=json', { UserInfoDelCond: { EmployeeNoList: [{ employeeNo: id }] } }); }
    catch (e) {
      if (!e.unsupported) throw e;
      await this.json('PUT', '/ISAPI/AccessControl/UserInfoDetail/Delete?format=json', { UserInfoDetail: { mode: 'byEmployeeNo', EmployeeNoList: [{ employeeNo: id }] } });
    }
  }

  openDoor(door = 1) {
    return this.json('PUT', `/ISAPI/AccessControl/RemoteControl/door/${Number(door) || 1}`, `<RemoteControlDoor ${ISAPI_NS}><cmd>open</cmd></RemoteControlDoor>`);
  }
  // Porte maintenue ouverte (alwaysOpen), puis retour au fonctionnement normal (resume ; « close » si le firmware l'ignore)
  async holdDoor(door = 1, on) {
    const put = (cmd) => this.json('PUT', `/ISAPI/AccessControl/RemoteControl/door/${Number(door) || 1}`, `<RemoteControlDoor ${ISAPI_NS}><cmd>${cmd}</cmd></RemoteControlDoor>`);
    if (on) return put('alwaysOpen');
    try { return await put('resume'); } catch (e) { if (!e.unsupported && e.sub !== 'badParameters') throw e; return put('close'); }
  }

  // Capture du visage par la caméra du terminal (la personne se place devant)
  async captureFace() {
    const until = Date.now() + 30000, forms = FACE_CONDS();
    let form = this.faceForm || 0, tried = 1; // la forme acceptée est retenue pour la fois suivante
    for (;;) {
      const r = await this.http.request('POST', '/ISAPI/AccessControl/CaptureFaceData',
        { body: forms[form], headers: { 'Content-Type': 'application/xml' }, timeoutMs: 35000 });
      if (r.status === 400 && tried < forms.length && BAD_FORM.test(r.buffer.toString('utf8'))) { form = (form + 1) % forms.length; tried++; continue; }
      if (r.status >= 400) throw new Error(r.status === 404 ? 'capture du visage non prise en charge par ce terminal' : `capture refusée par le terminal (${refusal(r)})`);
      this.faceForm = form;
      if (/image\/jpeg/i.test(r.type)) return r.buffer;
      const raw = r.buffer.toString('latin1');
      const jpg = raw.indexOf('\xff\xd8\xff');
      if (jpg >= 0) return r.buffer.subarray(jpg); // réponse multipart : XML puis image
      const url = text(raw, 'faceDataUrl');
      if (url) {
        const u = new URL(url);
        const img = await this.http.request('GET', u.pathname + u.search, { timeoutMs: 10000 });
        if (img.status !== 200) throw new Error(`photo capturée illisible (HTTP ${img.status})`);
        return img.buffer;
      }
      const progress = text(raw, 'captureProgress');
      const running = progress !== null && progress !== '' && Number(progress) < 100 && text(raw, 'isCurRequestOver') !== 'true';
      if (!running || Date.now() > until) throw new Error('aucun visage capturé : la personne doit se placer face au terminal');
      await sleep(1000);
    }
  }

  // Lecture d'une empreinte sur le capteur du terminal (la personne pose le doigt, environ 10 s)
  async captureFinger(finger) {
    const r = await this.http.request('POST', '/ISAPI/AccessControl/CaptureFingerPrint',
      { body: `<CaptureFingerPrintCond ${ISAPI_NS}><fingerNo>${finger + 1}</fingerNo></CaptureFingerPrintCond>`,
        headers: { 'Content-Type': 'application/xml' }, timeoutMs: 35000 });
    const raw = r.buffer.toString('utf8');
    if (r.status >= 400) throw new Error(r.status === 404 ? 'lecture d\'empreinte non prise en charge par ce terminal' : `lecture refusée par le terminal (${refusal(r)})`);
    const data = text(raw, 'fingerData');
    if (!data) throw new Error(/statusCode/i.test(raw) ? `lecture refusée par le terminal (${refusal(r)})` : "aucune empreinte lue : posez le doigt à plat sur le capteur et recommencez");
    const quality = Number(text(raw, 'fingerPrintQuality')) || null;
    return { data: Buffer.from(data, 'base64'), quality };
  }

  // Journal des passages et des portes depuis le dernier relevé
  async pollEvents() {
    const start = this.since - 60000, end = Date.now() + 60000;
    const out = [];
    for (let page = 0, pos = 0; page < 10; page++) {
      const d = await this.json('POST', '/ISAPI/AccessControl/AcsEvent?format=json', {
        AcsEventCond: { searchID: `yax-${start}`, searchResultPosition: pos, maxResults: 30, major: 0, minor: 0, startTime: isoLocal(start), endTime: isoLocal(end) }
      });
      const list = d?.AcsEvent?.InfoList || [];
      for (const x of list) {
        const key = x.serialNo != null ? `s${x.serialNo}` : `${x.time}|${x.major}|${x.minor}|${x.employeeNoString || x.employeeNo || ''}`;
        if (this.seen.has(key)) continue;
        this.seen.add(key);
        const ev = this.normalize(x);
        if (ev) out.push(ev);
      }
      pos += list.length;
      if (d?.AcsEvent?.responseStatusStrg !== 'MORE' || !list.length) break;
    }
    if (this.seen.size > 2000) this.seen = new Set([...this.seen].slice(-1000));
    const last = out.reduce((m, e) => Math.max(m, e.ts), 0);
    this.since = Math.max(this.since, Math.min(Date.now(), last || Date.now() - 30000));
    return out;
  }

  normalize(x) {
    const ts = Date.parse(x.time) || Date.now();
    const userId = String(x.employeeNoString ?? x.employeeNo ?? '').trim() || null;
    const base = { ts, door: x.doorNo || 1, userId, deviceName: x.name || '', card: x.cardNo || '' };
    if (x.major === 3 && x.minor === 1024) return { ...base, kind: 'remote', code: 'remote', method: 'remote', granted: true };
    if (x.major !== 5) return null;
    if (DOOR[x.minor]) return { ...base, kind: 'door', code: DOOR[x.minor][0], text: DOOR[x.minor][1], method: x.minor === 23 ? 'button' : null };
    const m = MINOR[x.minor];
    if (!m) return null; // ouverture et fermeture normales de la porte, sonnette… : pas utiles au journal
    return { ...base, kind: 'access', method: m[0] || verifyMethod(x.currentVerifyMode || ''), granted: m[1], reason: m[2] || '' };
  }

  // Import : utilisateurs déjà enregistrés dans le terminal
  async listUsers() {
    const out = [];
    for (let pos = 0, page = 0; page < 200; page++) {
      const d = await this.json('POST', '/ISAPI/AccessControl/UserInfo/Search?format=json',
        { UserInfoSearchCond: { searchID: 'yax-import', searchResultPosition: pos, maxResults: 30 } });
      const list = d?.UserInfoSearch?.UserInfo || [];
      for (const u of list) {
        out.push({ id: String(u.employeeNo), name: u.name || '', validFrom: (u.Valid?.beginTime || '').slice(0, 10) || null,
          validTo: (u.Valid?.endTime || '').slice(0, 10) || null, faces: u.numOfFace || 0, fingers: u.numOfFP || 0, cards: u.numOfCard || 0 });
      }
      pos += list.length;
      if (d?.UserInfoSearch?.responseStatusStrg !== 'MORE' || !list.length) break;
    }
    return out;
  }

  async fetchUserData(u) {
    const res = { card: '', face: null, fingers: [] };
    if (u.cards) {
      const c = await this.json('POST', '/ISAPI/AccessControl/CardInfo/Search?format=json',
        { CardInfoSearchCond: { searchID: 'yax-card', searchResultPosition: 0, maxResults: 5, EmployeeNoList: [{ employeeNo: u.id }] } }).catch(() => null);
      res.card = c?.CardInfoSearch?.CardInfo?.[0]?.cardNo || '';
    }
    if (u.faces) {
      const f = await this.json('POST', '/ISAPI/Intelligent/FDLib/FDSearch?format=json',
        { searchResultPosition: 0, maxResults: 1, faceLibType: 'blackFD', FDID: '1', FPID: u.id }).catch(() => null);
      const url = f?.MatchList?.[0]?.faceURL;
      if (url) {
        const p = new URL(url);
        const img = await this.http.request('GET', p.pathname + p.search, { timeoutMs: 10000 }).catch(() => null);
        if (img?.status === 200 && img.buffer[0] === 0xff && img.buffer[1] === 0xd8) res.face = img.buffer;
      }
    }
    if (u.fingers) {
      const fp = await this.json('POST', '/ISAPI/AccessControl/FingerPrintUpload?format=json',
        { FingerPrintCond: { searchID: 'yax-fp', employeeNo: u.id, cardReaderNo: 1 } }).catch(() => null);
      for (const x of fp?.FingerPrintInfo?.FingerPrintList || []) {
        if (x.fingerData) res.fingers.push({ finger: Math.max(0, (Number(x.fingerPrintID) || 1) - 1), data: Buffer.from(x.fingerData, 'base64') });
      }
    }
    return res;
  }
}

module.exports = { HikAccess, isoLocal };
