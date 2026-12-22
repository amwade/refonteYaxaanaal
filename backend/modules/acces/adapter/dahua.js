// Terminaux Dahua (ASI… : visage, empreinte, badge, code) par l'API HTTP CGI, authentification Digest.
// Confirmé par des implémentations publiques : magicBox.cgi (informations), recordFinder.cgi AccessControlCardRec
// (journal, dates en secondes Unix) et recordUpdater.cgi AccessControlCard (fiches à l'ancienne).
// À vérifier sur un vrai terminal (documentation officielle non lisible) : AccessUser.cgi / AccessCard.cgi /
// AccessFace.cgi (insertMulti), accessControl.cgi?action=openDoor et la table des modes d'ouverture (Method).
// Les empreintes se font sur le terminal lui-même (pas d'échange de modèles avec la plateforme pour l'instant).
'use strict';
const { DigestClient } = require('./digest');

// Modes d'ouverture du journal (Method) : valeurs les plus courantes, les autres sont affichées telles quelles
const METHOD = { 0: 'pin', 1: 'card', 4: 'remote', 5: 'button', 6: 'finger', 15: 'face' };
const kv = (s) => Object.fromEntries(String(s).split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
function records(s) {
  const out = [];
  for (const [k, v] of Object.entries(kv(s))) {
    const m = k.match(/^records\[(\d+)\]\.(.+)$/);
    if (m) (out[m[1]] = out[m[1]] || {})[m[2]] = v;
  }
  return out.filter(Boolean);
}
const dt = (d, end) => `${d || (end ? '2037-12-31' : '2020-01-01')} ${end ? '23:59:59' : '00:00:00'}`;

class DahuaAccess {
  constructor(cfg) {
    this.cfg = cfg;
    this.http = new DigestClient({ host: cfg.host, port: cfg.port, username: cfg.username, password: cfg.password, via: cfg.via });
    this.since = Math.floor(Date.now() / 1000) - 120;
    this.lastRec = 0;
  }
  get paused() { return this.http.paused; }
  get pausedUntil() { return this.http.blockedUntil; }

  async cgi(method, path, body) {
    const r = await this.http.request(method, `/cgi-bin/${path}`, body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, timeoutMs: 15000 });
    const raw = r.buffer.toString('utf8');
    if (r.status === 404 || /not ?implement|unsupported/i.test(raw)) throw Object.assign(new Error('fonction non prise en charge par ce terminal'), { unsupported: true });
    if (r.status >= 400 || /^Error/i.test(raw.trim())) throw new Error(`refusé par le terminal (${raw.trim().split(/\r?\n/).pop() || `HTTP ${r.status}`})`);
    return raw;
  }

  static async probe(cfg) {
    const t = new DahuaAccess(cfg);
    const r = await t.http.request('GET', '/cgi-bin/magicBox.cgi?action=getSystemInfo');
    if (r.status !== 200) throw Object.assign(new Error("ce n'est pas un appareil Dahua"), { notThisBrand: true });
    const info = kv(r.buffer.toString('utf8'));
    const soft = kv(await t.cgi('GET', 'magicBox.cgi?action=getSoftwareVersion').catch(() => ''));
    const model = info.deviceType || info.updateSerial || '';
    try { await t.cgi('GET', 'accessControl.cgi?action=getDoorStatus&channel=1'); }
    catch (e) { if (e.auth) throw e; throw new Error(`Appareil Dahua ${model} : ce n'est pas un terminal de contrôle d'accès`); }
    return {
      manufacturer: 'Dahua', model, serial: info.serialNumber || '', mac: '', firmware: soft.version || '', deviceName: '',
      doors: 1, capabilities: { face: true, finger: false, card: true, pin: true, captureFace: false, captureFinger: false, importUsers: true }
    };
  }

  async ping() { await this.cgi('GET', 'accessControl.cgi?action=getDoorStatus&channel=1'); }

  async upsertUser(p) {
    const user = { UserID: p.id, UserName: p.name.slice(0, 32), UserType: 0, Authority: 2, Doors: [0], TimeSections: [255],
      ValidFrom: dt(p.validFrom, false), ValidTo: dt(p.validTo, true), ...(p.pin ? { Password: p.pin } : {}) };
    try {
      await this.cgi('POST', 'AccessUser.cgi?action=insertMulti', { UserList: [user] })
        .catch(async (e) => { if (e.unsupported) throw e; await this.cgi('POST', 'AccessUser.cgi?action=updateMulti', { UserList: [user] }); });
    } catch (e) {
      if (!e.unsupported) throw e;
      return this.upsertLegacy(p); // anciens micrologiciels : une fiche par badge
    }
    await this.cgi('GET', `AccessCard.cgi?action=removeMulti&UserIDList[0]=${encodeURIComponent(p.id)}`).catch(() => {});
    if (p.card) await this.cgi('POST', 'AccessCard.cgi?action=insertMulti', { CardList: [{ UserID: p.id, CardNo: p.card, CardType: 0 }] });
    await this.cgi('GET', `AccessFace.cgi?action=removeMulti&UserIDList[0]=${encodeURIComponent(p.id)}`).catch(() => {});
    if (p.face) {
      await this.cgi('POST', 'AccessFace.cgi?action=insertMulti', { FaceList: [{ UserID: p.id, PhotoData: [p.face.toString('base64')] }] })
        .catch((e) => { throw new Error(`photo refusée par le terminal (${e.message}) : visage de face, net, JPEG de 200 ko au plus`); });
    }
  }

  async upsertLegacy(p) {
    await this.removeLegacy(p.id);
    const q = new URLSearchParams({ action: 'insert', name: 'AccessControlCard', CardName: p.name.slice(0, 32), CardNo: p.card || `U${p.id}`,
      UserID: p.id, CardStatus: '0', CardType: '0', 'Doors[0]': '0', 'TimeSections[0]': '255',
      ValidDateStart: dt(p.validFrom, false).replace(/-/g, '').replace(/:/g, ''), ValidDateEnd: dt(p.validTo, true).replace(/-/g, '').replace(/:/g, '') });
    if (p.pin) q.set('Password', p.pin);
    await this.cgi('GET', `recordUpdater.cgi?${q}`);
  }
  async removeLegacy(id) {
    const found = records(await this.cgi('GET', `recordFinder.cgi?action=find&name=AccessControlCard&condition.UserID=${encodeURIComponent(id)}`).catch(() => ''));
    for (const r of found) if (r.RecNo) await this.cgi('GET', `recordUpdater.cgi?action=remove&name=AccessControlCard&recno=${encodeURIComponent(r.RecNo)}`).catch(() => {});
  }

  async deleteUser(id) {
    const enc = encodeURIComponent(id);
    await this.cgi('GET', `AccessFace.cgi?action=removeMulti&UserIDList[0]=${enc}`).catch(() => {});
    try { await this.cgi('GET', `AccessUser.cgi?action=removeMulti&UserIDList[0]=${enc}`); }
    catch (e) { if (!e.unsupported) throw e; await this.removeLegacy(id); }
  }

  openDoor(door = 1) { return this.cgi('GET', `accessControl.cgi?action=openDoor&channel=${Number(door) || 1}&Type=Remote`); }
  // Porte maintenue ouverte : configuration AccessControl[n].State = OpenAlways, puis Normal (non vérifié sur le matériel)
  holdDoor(door = 1, on) {
    return this.cgi('GET', `configManager.cgi?action=setConfig&AccessControl[${(Number(door) || 1) - 1}].State=${on ? 'OpenAlways' : 'Normal'}`);
  }
  captureFace() { return Promise.reject(new Error('capture du visage depuis la plateforme non prise en charge sur Dahua : importez une photo')); }
  captureFinger() { return Promise.reject(new Error('sur Dahua, enregistrez les empreintes directement sur le terminal')); }

  async pollEvents() {
    const now = Math.floor(Date.now() / 1000);
    const raw = await this.cgi('GET', `recordFinder.cgi?action=find&name=AccessControlCardRec&StartTime=${this.since - 60}&EndTime=${now + 60}&count=100`);
    const out = [];
    for (const r of records(raw)) {
      const rec = Number(r.RecNo) || 0;
      if (rec && rec <= this.lastRec) continue;
      this.lastRec = Math.max(this.lastRec, rec);
      const ts = (Number(r.CreateTimeRealUTC) || Number(r.CreateTime) || now) * 1000;
      const method = METHOD[r.Method] ?? (r.Method != null ? 'multi' : null);
      const granted = r.Status === '1' || r.Status === 'true';
      const base = { ts, door: (Number(r.Door) || 0) + 1, userId: r.UserID || null, deviceName: r.CardName || '', card: r.CardNo || '' };
      out.push(method === 'remote' ? { ...base, kind: 'remote', code: 'remote', method, granted: true }
        : { ...base, kind: 'access', method, granted, reason: granted ? '' : r.ErrorCode && r.ErrorCode !== '0' ? `code d'erreur ${r.ErrorCode}` : '' });
      this.since = Math.max(this.since, Math.floor(ts / 1000));
    }
    return out;
  }

  async listUsers() {
    const raw = await this.cgi('GET', 'recordFinder.cgi?action=find&name=AccessControlCard&count=2000');
    const seen = new Map();
    for (const r of records(raw)) {
      if (!r.UserID || seen.has(r.UserID)) continue;
      const card = r.CardNo && !/^U\d+$/.test(r.CardNo) ? r.CardNo : '';
      seen.set(r.UserID, { id: r.UserID, name: r.CardName || '', card, faces: 0, fingers: 0, cards: card ? 1 : 0 });
    }
    return [...seen.values()];
  }
  async fetchUserData(u) { return { card: u.card || '', face: null, fingers: [] }; }
}

module.exports = { DahuaAccess };
