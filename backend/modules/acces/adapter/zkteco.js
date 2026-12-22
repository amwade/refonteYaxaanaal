// Terminaux ZKTeco (SpeedFace, ProFace, iFace, MB, K40… et marques blanches) par le protocole PUSH / ADMS.
// C'est le terminal qui appelle la passerelle (menu Communication → Serveur cloud / ADMS : adresse de la passerelle,
// port 3000) : /iclock/cdata (journal, données), /iclock/getrequest (commandes en attente), /iclock/devicecmd (résultats).
// Références : bibliothèques libres s0x90/zkteco-adms (testée sur SpeedFace-V5L) et jesmar81/adms. Les commandes
// d'envoi d'empreinte (FINGERTMP), de photo de visage (BIOPHOTO), d'enrôlement à distance (ENROLL_FP / ENROLL_BIO)
// et d'ouverture de porte (CONTROL DEVICE) suivent le protocole PUSH mais restent à vérifier sur chaque modèle.
// Sécurité : un terminal n'est accepté que s'il a été ajouté sur la plateforme ET depuis l'adresse IP enregistrée.
'use strict';

const VERIFY = { 0: 'pin', 1: 'finger', 2: 'card', 3: 'pin', 4: 'card', 5: 'multi', 6: 'multi', 7: 'multi', 8: 'multi', 9: null, 15: 'face', 25: 'palm' };
const RETURN = { '-1': 'donnée absente ou commande non prise en charge', '-2': 'échec de la commande sur le terminal',
  '-1002': 'commande mal formée', '-1004': 'fonction non prise en charge par ce modèle' };
const DELAY_S = 5; // le terminal demande ses commandes toutes les 5 s
const SN_RE = /^[A-Za-z0-9_-]{1,64}$/;
const clean = (s) => String(s ?? '').replace(/[\t\r\n]/g, ' ');
const fields = (s) => Object.fromEntries(String(s).split('\t').filter((x) => x.includes('=')).map((x) => [x.slice(0, x.indexOf('=')).trim(), x.slice(x.indexOf('=') + 1)]));
function localTs(s) {
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  return /^\d{9,10}$/.test(s) ? Number(s) * 1000 : null;
}

class ZkHub {
  // isKnown(sn) → configuration du terminal ou null ; onEvent(cfg, ev) ; onData(cfg, item) ; onSeen(cfg)
  constructor({ isKnown, onEvent, onData, onSeen }) {
    Object.assign(this, { isKnown, onEvent, onData, onSeen });
    this.devices = new Map(); // sn → { queue, inflight, lastSeen, ip, info }
    this.detected = new Map(); // terminaux qui appellent la passerelle sans être ajoutés (ou depuis une autre adresse)
    this.nextId = 1;
  }

  state(sn) {
    if (!this.devices.has(sn)) this.devices.set(sn, { queue: [], inflight: new Map(), lastSeen: 0, ip: null, info: {} });
    return this.devices.get(sn);
  }
  isOnline(sn) { return Date.now() - (this.devices.get(sn)?.lastSeen || 0) < (DELAY_S * 3 + 30) * 1000; }
  lastSeen(sn) { return this.devices.get(sn)?.lastSeen || null; }
  forget(sn) {
    const st = this.devices.get(sn);
    if (st) for (const c of [...st.queue, ...st.inflight.values()]) { clearTimeout(c.timer); c.reject(new Error('terminal retiré de la plateforme')); }
    this.devices.delete(sn);
    this.detected.delete(sn);
  }

  // Commande mise en file : résolue quand le terminal confirme son exécution (Return=0)
  send(sn, cmd, { timeoutMs = 120000, okCodes = ['0'] } = {}) {
    const st = this.state(sn);
    return new Promise((resolve, reject) => {
      const c = { id: this.nextId++, cmd, resolve, reject, okCodes };
      c.timer = setTimeout(() => {
        st.queue = st.queue.filter((x) => x !== c);
        st.inflight.delete(c.id);
        reject(Object.assign(new Error("le terminal n'a pas confirmé la commande : est-il en ligne et relié à la passerelle ?"), { network: true }));
      }, timeoutMs);
      st.queue.push(c);
    });
  }

  // Requêtes HTTP du terminal (body : texte brut). Renvoie [code HTTP, texte].
  handle(method, url, body, ip) {
    const sn = url.searchParams.get('SN') || url.searchParams.get('sn') || '';
    const route = url.pathname.replace(/^\/iclock\/?/, '').replace(/\.aspx$/, '');
    if (route === 'ping') return [200, 'OK'];
    if (!SN_RE.test(sn)) return [400, 'SN manquant'];
    const cfg = this.isKnown(sn);
    if (!cfg || (cfg.host && cfg.host !== ip)) {
      const d = this.detected.get(sn) || { sn, firstSeen: Date.now() };
      Object.assign(d, { ip, lastSeen: Date.now(), conflict: !!cfg, pushver: url.searchParams.get('pushver') || d.pushver || '' });
      if (route === 'getrequest' && url.searchParams.get('INFO')) d.info = url.searchParams.get('INFO');
      this.detected.set(sn, d);
      return [403, 'Terminal non autorisé sur la plateforme Yaxaanaal'];
    }
    this.detected.delete(sn);
    const st = this.state(sn);
    st.lastSeen = Date.now(); st.ip = ip;
    this.onSeen(cfg, url);

    if (route === 'cdata' && method === 'GET') return [200, this.options(sn)];
    if (route === 'cdata' && method === 'POST') return [200, this.upload(cfg, url.searchParams.get('table') || '', body)];
    if (route === 'getrequest') return [200, this.drain(st)];
    if (route === 'devicecmd') { this.results(st, body); return [200, 'OK']; }
    if (route === 'registry' || route === 'push' || route === 'fdata' || route === 'querydata') return [200, 'OK'];
    return [404, 'Route inconnue'];
  }

  options(sn) {
    const tz = -new Date().getTimezoneOffset() / 60;
    return [`GET OPTION FROM: ${sn}`, 'ATTLOGStamp=None', 'OPERLOGStamp=9999', 'ATTPHOTOStamp=None', 'ErrorDelay=30', `Delay=${DELAY_S}`,
      'TransTimes=00:00;14:05', 'TransInterval=1', 'TransFlag=TransData AttLog OpLog EnrollUser ChgUser EnrollFP ChgFP UserPic FACE BIOPHOTO BIODATA',
      `TimeZone=${tz}`, 'Realtime=1', 'Encrypt=None', 'ServerVer=2.4.1', 'PushProtVer=2.4.1'].join('\n') + '\n';
  }

  drain(st) {
    if (!st.queue.length) return 'OK';
    const batch = st.queue.splice(0, 30);
    for (const c of batch) st.inflight.set(c.id, c);
    return batch.map((c) => `C:${c.id}:${c.cmd}`).join('\n') + '\n';
  }

  results(st, body) {
    const recs = [];
    for (const pair of String(body).replace(/\r/g, '').replace(/\n/g, '&').split('&')) {
      const i = pair.indexOf('='); if (i < 0) continue;
      const k = pair.slice(0, i).trim().toUpperCase(), v = pair.slice(i + 1).trim();
      if (k === 'ID') recs.push({ id: Number(v) });
      else if (recs.length) recs[recs.length - 1][k] = v;
    }
    for (const r of recs) {
      const c = st.inflight.get(r.id); if (!c) continue;
      st.inflight.delete(r.id); clearTimeout(c.timer);
      if (c.okCodes.includes(r.RETURN ?? '0')) c.resolve(r);
      else c.reject(new Error(`commande refusée par le terminal (${RETURN[r.RETURN] || `code ${r.RETURN}`})`));
    }
  }

  // Données envoyées par le terminal : journal (ATTLOG, rtlog), fiches et modèles (OPERLOG, USERINFO, BIODATA…)
  upload(cfg, table, body) {
    const lines = String(body).split('\n').map((l) => l.replace(/\r$/, '')).filter(Boolean);
    const T = table.toUpperCase();
    let n = 0;
    for (const line of lines) {
      if (T === 'ATTLOG') {
        const [pin, time, , verify] = line.split('\t');
        const ts = localTs(time);
        if (!pin || !ts) continue;
        n++;
        this.onEvent(cfg, { ts, door: 1, userId: pin.trim(), kind: 'access', method: VERIFY[Number(verify)] ?? null, granted: true });
      } else if (T === 'RTLOG') {
        const f = Object.fromEntries(Object.entries(fields(line)).map(([k, v]) => [k.toLowerCase(), v]));
        const ts = localTs(f.time); if (!ts) continue;
        n++;
        const pin = f.pin && f.pin !== '0' ? f.pin : null;
        this.onEvent(cfg, { ts, door: Number(f.eventaddr) || 1, userId: pin, card: f.cardno && f.cardno !== '0' ? f.cardno : '', kind: 'access',
          method: VERIFY[Number(f.verifytype)] ?? null, granted: f.event === '0', reason: f.event === '0' ? '' : `événement n° ${f.event}` });
      } else {
        const m = line.match(/^([A-Z]+)\s+(\S+=.*)$/);
        const type = m ? m[1] : T;
        const f = fields(m ? m[2] : line);
        const pin = f.PIN ?? f.Pin ?? f.pin;
        if (!pin) continue;
        n++;
        if (type === 'USER' || type === 'USERINFO') {
          const card = /^\d+$/.test(f.Card || f.CardNo || '') && !/^0+$/.test(f.Card || f.CardNo) ? (f.Card || f.CardNo) : '';
          this.onData(cfg, { type: 'user', id: pin, name: f.Name || '', card, pin: f.Passwd || f.Password || '' });
        } else if ((type === 'FP' || type === 'FINGERTMP') && f.TMP) {
          this.onData(cfg, { type: 'finger', id: pin, finger: Number(f.FID) || 0, data: Buffer.from(f.TMP, 'base64') });
        } else if (type === 'BIODATA' && (f.Tmp || f.TMP) && f.Type === '1') {
          this.onData(cfg, { type: 'finger', id: pin, finger: Number(f.No) || 0, data: Buffer.from(f.Tmp || f.TMP, 'base64') });
        } else if ((type === 'BIOPHOTO' || type === 'USERPIC') && f.Content) {
          this.onData(cfg, { type: type === 'BIOPHOTO' ? 'face' : 'photo', id: pin, data: Buffer.from(f.Content, 'base64') });
        }
      }
    }
    return T === 'ATTLOG' ? `OK: ${n}` : 'OK';
  }
}

class ZkAccess {
  constructor(cfg, hub) { this.cfg = cfg; this.hub = hub; }
  get sn() { return this.cfg.serial; }
  get paused() { return false; }
  get pausedUntil() { return 0; }
  get online() { return this.hub.isOnline(this.sn); }

  static info(det) {
    const parts = String(det?.info || '').split(',');
    return { manufacturer: 'ZKTeco', model: '', serial: det.sn, firmware: parts[0] || '', mac: '', deviceName: '', doors: 1,
      capabilities: { face: true, finger: true, card: true, pin: true, captureFace: true, captureFinger: true, importUsers: true } };
  }

  async ping() { if (!this.online) throw Object.assign(new Error("le terminal n'appelle plus la passerelle"), { network: true }); }

  async upsertUser(p) {
    const id = clean(p.id), q = [];
    q.push([`DATA UPDATE USERINFO PIN=${id}\tName=${clean(p.name).slice(0, 24)}\tPrivilege=0\tCard=${clean(p.card)}${p.pin ? `\tPassword=${clean(p.pin)}` : ''}`]);
    q.push([`DATA DELETE FINGERTMP PIN=${id}`, true]);
    for (const f of p.fingers || []) {
      const b64 = f.data.toString('base64');
      q.push([`DATA UPDATE FINGERTMP PIN=${id}\tFID=${f.finger}\tSize=${b64.length}\tValid=1\tTMP=${b64}`]);
    }
    if (p.face) {
      const b64 = p.face.toString('base64');
      q.push([`DATA UPDATE BIOPHOTO PIN=${id}\tType=9\tSize=${b64.length}\tContent=${b64}\tFormat=0\tUrl=\tPostBackTmpFlag=0`]);
    } else q.push([`DATA DELETE BIOPHOTO PIN=${id}`, true]);
    // Une suppression sans donnée répond -1 : ce n'est pas une erreur
    await Promise.all(q.map(([cmd, del]) => this.hub.send(this.sn, cmd, del ? { okCodes: ['0', '-1', '-1004'] } : {})));
  }
  deleteUser(id) { return this.hub.send(this.sn, `DATA DELETE USERINFO PIN=${clean(id)}`, { okCodes: ['0', '-1'] }); }
  openDoor() { return this.hub.send(this.sn, 'CONTROL DEVICE 1 1', { timeoutMs: 30000 }); }
  // Porte maintenue ouverte : CONTROL DEVICE AABBCCDDEE (01 sortie · porte · 01 serrure · durée ff = toujours ouverte, 00 = refermée · 00),
  // d'après le protocole PUSH ; à vérifier sur chaque modèle
  holdDoor(door = 1, on) {
    const d = String(Number(door) || 1).padStart(2, '0');
    return this.hub.send(this.sn, `CONTROL DEVICE 01${d}01${on ? 'ff' : '00'}00`, { timeoutMs: 30000 });
  }
  // Enrôlement sur le terminal : la personne pose le doigt (ou se place devant), le modèle remonte ensuite à la passerelle
  captureFinger(finger, id) { return this.hub.send(this.sn, `ENROLL_FP PIN=${clean(id)}\tFID=${finger}\tRETRY=3\tOVERWRITE=1`, { timeoutMs: 60000 }); }
  captureFace(id) { return this.hub.send(this.sn, `ENROLL_BIO TYPE=9\tPIN=${clean(id)}\tRETRY=3\tOVERWRITE=1`, { timeoutMs: 60000 }); }
  async pollEvents() { return []; } // le terminal envoie lui-même son journal
  async requestImport() {
    await Promise.all(['DATA QUERY USERINFO', 'DATA QUERY FINGERTMP', 'DATA QUERY BIOPHOTO'].map((c) => this.hub.send(this.sn, c, { okCodes: ['0', '-1', '-1004'] })));
  }
}

module.exports = { ZkHub, ZkAccess };
