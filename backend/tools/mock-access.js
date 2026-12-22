// Simulateur de terminaux de contrôle d'accès (visage, empreinte, badge, code) — pour tester sans matériel.
// Usage :
//   node tools/mock-access.js hikvision [port=8096] [identifiant=admin] [motDePasse=demo1234]   (ISAPI, Digest)
//   node tools/mock-access.js dahua     [port=8097] [identifiant=admin] [motDePasse=demo1234]   (CGI, Digest)
//   node tools/mock-access.js zkteco    [port=8098] [passerelle=http://127.0.0.1:3000] [n° de série=ZK0001]   (PUSH / ADMS)
// Commandes du simulateur (passage d'une personne, badge inconnu, porte forcée, enrôlement…) : http://127.0.0.1:<port>/simulateur
//
// Reproduit le comportement attendu des terminaux d'après la documentation publique (non vérifié sur matériel) :
// Hikvision et Dahua verrouillent le compte 5 min après 5 mots de passe refusés ; le ZKTeco appelle lui-même la passerelle.
'use strict';
const http = require('http');
const crypto = require('crypto');

const mode = ['hikvision', 'dahua', 'zkteco'].includes(process.argv[2]) ? process.argv[2] : 'hikvision';
const port = Number(process.argv[3]) || { hikvision: 8096, dahua: 8097, zkteco: 8098 }[mode];
const USER = mode === 'zkteco' ? null : process.argv[4] || 'admin';
const PASSWORD = mode === 'zkteco' ? null : process.argv[5] ?? 'demo1234';
const GATEWAY = mode === 'zkteco' ? (process.argv[4] || 'http://127.0.0.1:3000').replace(/\/$/, '') : null;
const SN = mode === 'zkteco' ? process.argv[5] || 'ZK0001' : mode === 'dahua' ? '7J0ABC123' : 'FX1234567';
// Photo de test 96 × 96 (JPEG)
const FACE = Buffer.from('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', 'base64');
const template = () => crypto.randomBytes(498);
const isJpeg = (b) => b && b.length > 200 && b[0] === 0xff && b[1] === 0xd8;
const H = (s) => crypto.createHash('md5').update(s).digest('hex');
const pad = (n) => String(n).padStart(2, '0');
const isoOff = (ts) => { const d = new Date(ts), o = -d.getTimezoneOffset(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${o >= 0 ? '+' : '-'}${pad(Math.trunc(Math.abs(o) / 60))}:${pad(Math.abs(o) % 60)}`; };
const local = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

// ---------- Mémoire du terminal ----------
const users = new Map(); // id → { id, name, card, pin, validFrom, validTo, face, fingers: Map(n° → modèle) }
const events = [];       // { serial, ts, major, minor, userId, card, name, method, granted }
let captures = 0, serial = 100, refusedLogins = 0, consecutive = 0, lockedUntil = 0, doorOpens = 0, holdOpen = false;
const user = (id, name, extra = {}) => users.set(id, { id, name, card: '', pin: '', validFrom: null, validTo: null, face: null, fingers: new Map(), ...extra });
if (mode === 'hikvision') { user('2001', 'Fatou Sarr', { face: FACE, fingers: new Map([[0, template()]]) }); user('2002', 'Ibrahima Fall', { card: '0012345678' }); }
if (mode === 'dahua') user('3001', 'Aminata Ba', { card: '77001' });
if (mode === 'zkteco') { user('1001', 'Awa Ndiaye', { card: '556677', fingers: new Map([[1, template()]]) }); user('1002', 'Moussa Diop', { face: FACE }); }

function readBody(req) {
  return new Promise((resolve) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => resolve(Buffer.concat(c))); });
}
const json = (buf) => { try { return JSON.parse(buf.toString('utf8')); } catch { return {}; } };
function send(res, code, body, type = 'application/json', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

// ---------- Authentification Digest (Hikvision, Dahua) ----------
const REALM = mode === 'dahua' ? `Login to ${SN}` : 'DS-K1T341AMF';
const nonces = new Set();
function challenge(res, body = '') {
  const nonce = crypto.randomBytes(16).toString('hex');
  nonces.add(nonce); if (nonces.size > 500) nonces.delete(nonces.values().next().value);
  send(res, 401, body, mode === 'dahua' ? 'text/plain' : 'application/xml', { 'WWW-Authenticate': `Digest realm="${REALM}", qop="auth", nonce="${nonce}", algorithm=MD5` });
}
function auth(req, res) {
  const lockXml = (st, retry, unlock) => `<?xml version="1.0" encoding="UTF-8"?><userCheck version="2.0" xmlns="http://www.isapi.org/ver20/XMLSchema"><statusValue>401</statusValue><statusString>Unauthorized</statusString><lockStatus>${st}</lockStatus><unlockTime>${unlock}</unlockTime><retryLoginTime>${retry}</retryLoginTime></userCheck>`;
  const h = req.headers.authorization || '';
  if (!/^Digest /i.test(h)) { challenge(res); return false; }
  const p = {}; h.slice(7).replace(/(\w+)=("([^"]*)"|[^,\s]+)/g, (_, k, v, q) => { p[k] = q ?? v; });
  if (!nonces.has(p.nonce)) { challenge(res); return false; }
  nonces.delete(p.nonce);
  if (Date.now() < lockedUntil) { refusedLogins++; challenge(res, lockXml('lock', 0, Math.ceil((lockedUntil - Date.now()) / 1000))); return false; }
  const ha1 = H(`${p.username}:${REALM}:${PASSWORD}`), ha2 = H(`${req.method}:${p.uri}`);
  const ok = p.username === USER && p.response === (p.qop ? H(`${ha1}:${p.nonce}:${p.nc}:${p.cnonce}:${p.qop}:${ha2}`) : H(`${ha1}:${p.nonce}:${ha2}`));
  if (ok) { consecutive = 0; return true; }
  refusedLogins++;
  const fails = ++consecutive;
  if (fails >= 5) { lockedUntil = Date.now() + 5 * 60000; consecutive = 0; }
  challenge(res, lockXml(fails >= 5 ? 'lock' : 'unlock', 5 - fails, fails >= 5 ? 300 : 0));
  console.log(`[${mode}] mot de passe refusé (${refusedLogins} au total)`);
  return false;
}

// ---------- Passages simulés ----------
const HIK = { face: [75, 76], finger: [38, 39], card: [1, 9], pin: [101, 102] };
const DAHUA_METHOD = { face: 15, finger: 6, card: 1, pin: 0, remote: 4 };
const ZK_VERIFY = { face: 15, finger: 1, card: 4, pin: 0 };
function passage(method, u) {
  const has = u && (method === 'face' ? !!u.face : method === 'finger' ? u.fingers.size > 0 : method === 'card' ? !!u.card : !!u.pin);
  const ev = { serial: ++serial, ts: Date.now(), major: 5, minor: HIK[method][has ? 0 : 1], userId: has ? u.id : null, name: has ? u.name : '',
    card: method === 'card' ? (has ? u.card : String(crypto.randomInt(1e9, 4e9))) : '', method, granted: !!has };
  if (method === 'card' && !has) ev.minor = 9;
  if (method === 'face' && !has) ev.minor = 80;
  events.push(ev);
  if (mode === 'zkteco' && has) zkPost('ATTLOG', `${u.id}\t${local(ev.ts)}\t0\t${ZK_VERIFY[method]}\t0\t0\t0`);
  return ev;
}
function doorEvent(code) { events.push({ serial: ++serial, ts: Date.now(), major: 5, minor: { forced: 27, held: 28, button: 23 }[code], userId: null, name: '', card: '', method: code === 'button' ? 'button' : null, granted: null }); }

// ---------- Hikvision ISAPI ----------
const NS = 'version="2.0" xmlns="http://www.isapi.org/ver20/XMLSchema"';
const OK = { statusCode: 1, statusString: 'OK', subStatusCode: 'ok' };
const ERR = (sub, code = 4) => ({ statusCode: code, statusString: 'Invalid Operation', subStatusCode: sub });
function multipart(req, buf) {
  const b = (req.headers['content-type'] || '').match(/boundary=("?)([^";]+)\1/)?.[2];
  const parts = {};
  if (!b) return parts;
  for (const chunk of buf.toString('latin1').split(`--${b}`)) {
    const i = chunk.indexOf('\r\n\r\n'); if (i < 0) continue;
    const head = chunk.slice(0, i), name = head.match(/name="([^"]+)"/)?.[1];
    if (name) parts[name] = Buffer.from(chunk.slice(i + 4).replace(/\r\n$/, ''), 'latin1');
  }
  return parts;
}
async function hikvision(req, res, url) {
  const p = url.pathname, m = req.method;
  if (!auth(req, res)) return;
  const body = await readBody(req), j = json(body);
  if (p === '/ISAPI/System/deviceInfo') return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?><DeviceInfo ${NS}><deviceName>Terminal visage</deviceName><model>DS-K1T341AMF</model><serialNumber>DS-K1T341AMF20240101V030800ENFX1234567</serialNumber><macAddress>bc:ba:c2:11:22:33</macAddress><firmwareVersion>V3.8.0</firmwareVersion><firmwareReleasedDate>build 240101</firmwareReleasedDate><deviceType>ACS</deviceType></DeviceInfo>`, 'application/xml');
  if (p === '/ISAPI/AccessControl/UserInfo/capabilities' || p === '/ISAPI/Intelligent/FDLib/capabilities') return send(res, 200, { ok: true });
  if (p === '/ISAPI/AccessControl/RemoteControl/door/capabilities') return send(res, 200, `<RemoteControlDoor ${NS}><doorNo min="1" max="1"/><cmd opt="open,close,alwaysOpen,alwaysClose,resume"/></RemoteControlDoor>`, 'application/xml');
  if (p === '/ISAPI/AccessControl/UserInfo/Count') return send(res, 200, { UserInfoCount: { userNumber: users.size } });
  if (p === '/ISAPI/AccessControl/UserInfo/SetUp' || p === '/ISAPI/AccessControl/UserInfo/Record' || p === '/ISAPI/AccessControl/UserInfo/Modify') {
    const u = j.UserInfo; if (!u?.employeeNo) return send(res, 400, ERR('badParameters', 6));
    if (p.endsWith('Record') && users.has(u.employeeNo)) return send(res, 400, ERR('employeeNoAlreadyExist', 6));
    const old = users.get(u.employeeNo) || { id: u.employeeNo, card: '', face: null, fingers: new Map() };
    users.set(u.employeeNo, { ...old, name: u.name, pin: u.password || '', validFrom: u.Valid?.beginTime?.slice(0, 10), validTo: u.Valid?.endTime?.slice(0, 10) });
    return send(res, 200, OK);
  }
  if (p === '/ISAPI/AccessControl/UserInfo/Delete') { for (const e of j.UserInfoDelCond?.EmployeeNoList || []) users.delete(e.employeeNo); return send(res, 200, OK); }
  if (p === '/ISAPI/AccessControl/UserInfo/Search') {
    const c = j.UserInfoSearchCond || {}, only = (c.EmployeeNoList || []).map((e) => e.employeeNo);
    const all = [...users.values()].filter((u) => !only.length || only.includes(u.id)), pos = c.searchResultPosition || 0, list = all.slice(pos, pos + (c.maxResults || 30));
    return send(res, 200, { UserInfoSearch: { searchID: c.searchID, responseStatusStrg: !list.length ? 'NO MATCH' : pos + list.length < all.length ? 'MORE' : 'OK', numOfMatches: list.length, totalMatches: all.length,
      UserInfo: list.map((u) => ({ employeeNo: u.id, name: u.name, userType: 'normal', Valid: { enable: true, beginTime: `${u.validFrom || '2020-01-01'}T00:00:00`, endTime: `${u.validTo || '2037-12-31'}T23:59:59` },
        numOfCard: u.card ? 1 : 0, numOfFP: u.fingers.size, numOfFace: u.face ? 1 : 0 })) } });
  }
  if (p === '/ISAPI/AccessControl/CardInfo/Delete') { for (const e of j.CardInfoDelCond?.EmployeeNoList || []) { const u = users.get(e.employeeNo); if (u) u.card = ''; } return send(res, 200, OK); }
  if (p === '/ISAPI/AccessControl/CardInfo/Record') { const u = users.get(j.CardInfo?.employeeNo); if (!u) return send(res, 400, ERR('employeeNoNotExist')); u.card = j.CardInfo.cardNo; return send(res, 200, OK); }
  if (p === '/ISAPI/AccessControl/CardInfo/Search') {
    const ids = (j.CardInfoSearchCond?.EmployeeNoList || []).map((e) => e.employeeNo);
    return send(res, 200, { CardInfoSearch: { CardInfo: [...users.values()].filter((u) => ids.includes(u.id) && u.card).map((u) => ({ employeeNo: u.id, cardNo: u.card, cardType: 'normalCard' })) } });
  }
  if (p === '/ISAPI/Intelligent/FDLib/FDSearch/Delete') { for (const f of j.FPID || []) { const u = users.get(f.value); if (u) u.face = null; } return send(res, 200, OK); }
  if (p === '/ISAPI/Intelligent/FDLib/FaceDataRecord' && m === 'POST') {
    const parts = multipart(req, body), rec = json(parts.FaceDataRecord || Buffer.alloc(0)), img = parts.img || parts.FaceImage, u = users.get(rec.FPID);
    if (!u) return send(res, 400, ERR('employeeNoNotExist'));
    if (!isJpeg(img) || img.length > 200 * 1024) return send(res, 400, ERR('badParameters'));
    u.face = img; return send(res, 200, OK);
  }
  if (p === '/ISAPI/Intelligent/FDLib/FDSearch') {
    const u = users.get(j.FPID);
    return send(res, 200, { responseStatusStrg: u?.face ? 'OK' : 'NO MATCH', MatchList: u?.face ? [{ FPID: u.id, faceURL: `http://${req.headers.host}/LOCALS/pic/visage_${u.id}.jpg` }] : [] });
  }
  const pic = p.match(/^\/LOCALS\/pic\/visage_(\d+)\.jpg$/);
  if (pic) { const u = users.get(pic[1]); return u?.face ? send(res, 200, u.face, 'image/jpeg') : send(res, 404, 'absent', 'text/plain'); }
  if (p === '/LOCALS/pic/capture.jpg') return send(res, 200, FACE, 'image/jpeg');
  if (p === '/ISAPI/AccessControl/FingerPrint/Delete') { const u = users.get(j.FingerPrintDelete?.EmployeeNoDetail?.employeeNo); if (u) u.fingers.clear(); return send(res, 200, OK); }
  if (p === '/ISAPI/AccessControl/FingerPrint/SetUp') {
    const c = j.FingerPrintCfg || {}, u = users.get(c.employeeNo);
    if (!u) return send(res, 400, ERR('employeeNoNotExist'));
    // MOCK_FP=refus : le lecteur répond mais ne garde pas l'empreinte et le dit · MOCK_FP=oubli : il répond « OK » sans la garder
    if (process.env.MOCK_FP === 'refus') return send(res, 200, { FingerPrintStatus: { status: 'success', StatusList: [{ id: 1, cardReaderRecvStatus: 3 }] } });
    if (process.env.MOCK_FP === 'oubli') return send(res, 200, OK);
    u.fingers.set((c.fingerPrintID || 1) - 1, Buffer.from(c.fingerData || '', 'base64')); return send(res, 200, OK);
  }
  if (p === '/ISAPI/AccessControl/FingerPrintUpload') {
    const u = users.get(j.FingerPrintCond?.employeeNo), list = u ? [...u.fingers] : [];
    return send(res, 200, { FingerPrintInfo: { searchID: j.FingerPrintCond?.searchID, status: list.length ? 'OK' : 'NoFP',
      FingerPrintList: list.map(([n, d]) => ({ cardReaderNo: 1, fingerPrintID: n + 1, fingerType: 'normalFP', fingerData: d.toString('base64') })) } });
  }
  if (p === '/ISAPI/AccessControl/RemoteControl/door/1' && m === 'PUT') {
    const cmd = (body.toString().match(/<cmd>(\w+)<\/cmd>/) || [])[1];
    if (['alwaysOpen', 'resume', 'close'].includes(cmd)) {
      holdOpen = cmd === 'alwaysOpen';
      console.log(`  porte ${holdOpen ? 'maintenue ouverte' : 'en fonctionnement normal'} (${cmd})`);
      return send(res, 200, `<ResponseStatus ${NS}><statusCode>1</statusCode><statusString>OK</statusString></ResponseStatus>`, 'application/xml');
    }
    if (cmd !== 'open') return send(res, 400, `<ResponseStatus ${NS}><statusCode>4</statusCode><subStatusCode>badParameters</subStatusCode></ResponseStatus>`, 'application/xml');
    doorOpens++; events.push({ serial: ++serial, ts: Date.now(), major: 3, minor: 1024, userId: null, name: '', card: '' });
    return send(res, 200, `<ResponseStatus ${NS}><statusCode>1</statusCode><statusString>OK</statusString></ResponseStatus>`, 'application/xml');
  }
  if (p === '/ISAPI/AccessControl/CaptureFaceData') {
    // MOCK_FACE=strict : micrologiciel qui refuse dataType et répond avant d'avoir la photo
    if (process.env.MOCK_FACE === 'strict') {
      if (/<dataType>/.test(body.toString())) return send(res, 400, `<ResponseStatus ${NS}><statusCode>6</statusCode><subStatusCode>badParameters</subStatusCode><errorMsg>dataType</errorMsg></ResponseStatus>`, 'application/xml');
      if (captures++ % 2 === 0) return send(res, 200, `<CaptureFaceData ${NS}><captureProgress>0</captureProgress></CaptureFaceData>`, 'application/xml');
    }
    await new Promise((r) => setTimeout(r, 800));
    return send(res, 200, `<CaptureFaceData ${NS}><faceDataUrl>http://${req.headers.host}/LOCALS/pic/capture.jpg</faceDataUrl><captureProgress>100</captureProgress></CaptureFaceData>`, 'application/xml');
  }
  if (p === '/ISAPI/AccessControl/CaptureFingerPrint') {
    await new Promise((r) => setTimeout(r, 800));
    const n = Number(body.toString().match(/<fingerNo>(\d+)/)?.[1]) || 1;
    return send(res, 200, `<CaptureFingerPrint ${NS}><fingerData>${template().toString('base64')}</fingerData><fingerNo>${n}</fingerNo><fingerPrintQuality>86</fingerPrintQuality></CaptureFingerPrint>`, 'application/xml');
  }
  if (p === '/ISAPI/AccessControl/AcsEvent' && m === 'POST') {
    const c = j.AcsEventCond || {}, from = Date.parse(c.startTime) || 0, to = Date.parse(c.endTime) || Infinity;
    const all = events.filter((e) => e.ts >= from - 999 && e.ts <= to), pos = c.searchResultPosition || 0, list = all.slice(pos, pos + (c.maxResults || 30));
    return send(res, 200, { AcsEvent: { searchID: c.searchID, responseStatusStrg: !list.length ? 'NO MATCH' : pos + list.length < all.length ? 'MORE' : 'OK', numOfMatches: list.length, totalMatches: all.length,
      InfoList: list.map((e) => ({ major: e.major, minor: e.minor, time: isoOff(e.ts), cardNo: e.card, name: e.name, doorNo: 1, employeeNoString: e.userId || '', serialNo: e.serial,
        currentVerifyMode: { face: 'face', finger: 'fingerPrint', card: 'card', pin: 'employeeNoAndPw' }[e.method] || 'cardOrFaceOrFp' })) } });
  }
  return send(res, 404, ERR('notSupport'));
}

// ---------- Dahua CGI ----------
const recs = [];
function dahuaRec(ev) {
  recs.push({ RecNo: ev.serial, CreateTime: Math.floor(ev.ts / 1000), CreateTimeRealUTC: Math.floor(ev.ts / 1000), UserID: ev.userId || '', CardName: ev.name || '', CardNo: ev.card || '',
    Door: 0, Method: DAHUA_METHOD[ev.method] ?? 1, Status: ev.granted ? 1 : 0, ErrorCode: ev.granted ? 0 : 16 });
}
const kv = (list) => `found=${list.length}\r\n` + list.map((r, i) => Object.entries(r).map(([k, v]) => `records[${i}].${k}=${v}`).join('\r\n')).join('\r\n') + '\r\n';
async function dahua(req, res, url) {
  const p = url.pathname, q = url.searchParams, a = q.get('action');
  if (!auth(req, res)) return;
  const body = await readBody(req), j = json(body);
  const T = (s, code = 200) => send(res, code, s, 'text/plain');
  if (p === '/cgi-bin/magicBox.cgi' && a === 'getSystemInfo') return T(`deviceType=ASI7213Y-V3\r\nprocessor=ST7108\r\nserialNumber=${SN}\r\nupdateSerial=ASI7213Y-V3\r\n`);
  if (p === '/cgi-bin/magicBox.cgi' && a === 'getSoftwareVersion') return T('version=1.000.0000000.7.R,build:2024-03-12\r\n');
  if (p === '/cgi-bin/accessControl.cgi' && a === 'getDoorStatus') return T(`Info.status=${holdOpen ? 'Open' : 'Close'}\r\n`);
  if (p === '/cgi-bin/configManager.cgi' && a === 'setConfig' && q.has('AccessControl[0].State')) {
    holdOpen = q.get('AccessControl[0].State') === 'OpenAlways';
    console.log(`  porte ${holdOpen ? 'maintenue ouverte' : 'en fonctionnement normal'}`);
    return T('OK\r\n');
  }
  if (p === '/cgi-bin/accessControl.cgi' && a === 'openDoor') { doorOpens++; const ev = { serial: ++serial, ts: Date.now(), method: 'remote', granted: true }; events.push(ev); dahuaRec(ev); return T('OK\r\n'); }
  const ids = [...q.keys()].filter((k) => /^UserIDList\[\d+\]$/.test(k)).map((k) => q.get(k));
  if (p === '/cgi-bin/AccessUser.cgi') {
    if (a === 'insertMulti' || a === 'updateMulti') {
      for (const u of j.UserList || []) {
        if (a === 'insertMulti' && users.has(u.UserID)) return T('Error\r\nBad Request!\r\n', 400);
        const old = users.get(u.UserID) || { id: u.UserID, card: '', face: null, fingers: new Map() };
        users.set(u.UserID, { ...old, name: u.UserName, pin: u.Password || '', validFrom: (u.ValidFrom || '').slice(0, 10), validTo: (u.ValidTo || '').slice(0, 10) });
      }
      return T('OK\r\n');
    }
    if (a === 'removeMulti') { ids.forEach((id) => users.delete(id)); return T('OK\r\n'); }
  }
  if (p === '/cgi-bin/AccessCard.cgi') {
    if (a === 'insertMulti') { for (const c of j.CardList || []) { const u = users.get(c.UserID); if (!u) return T('Error\r\nBad Request!\r\n', 400); u.card = c.CardNo; } return T('OK\r\n'); }
    if (a === 'removeMulti') { ids.forEach((id) => { const u = users.get(id); if (u) u.card = ''; }); return T('OK\r\n'); }
  }
  if (p === '/cgi-bin/AccessFace.cgi') {
    if (a === 'insertMulti' || a === 'updateMulti') {
      for (const f of j.FaceList || []) { const u = users.get(f.UserID), img = Buffer.from(f.PhotoData?.[0] || '', 'base64'); if (!u || !isJpeg(img)) return T('Error\r\nBad Request!\r\n', 400); u.face = img; }
      return T('OK\r\n');
    }
    if (a === 'removeMulti') { ids.forEach((id) => { const u = users.get(id); if (u) u.face = null; }); return T('OK\r\n'); }
  }
  if (p === '/cgi-bin/recordFinder.cgi' && q.get('name') === 'AccessControlCardRec') {
    const s = Number(q.get('StartTime')) || 0, e = Number(q.get('EndTime')) || Infinity;
    return T(kv(recs.filter((r) => r.CreateTime >= s && r.CreateTime <= e).slice(0, Number(q.get('count')) || 100)));
  }
  if (p === '/cgi-bin/recordFinder.cgi' && q.get('name') === 'AccessControlCard') {
    return T(kv([...users.values()].map((u, i) => ({ RecNo: i + 1, UserID: u.id, CardName: u.name, CardNo: u.card || `U${u.id}`, CardStatus: 0 }))));
  }
  return T('Error\r\nNot Implemented!\r\n', 404);
}

// ---------- ZKTeco PUSH : le terminal appelle la passerelle ----------
const zk = { connected: false, status: 'démarrage', pending: null, outbox: [] };
async function zkCall(method, path, body) {
  const r = await fetch(GATEWAY + path, { method, body, headers: { 'Content-Type': 'text/plain' }, signal: AbortSignal.timeout(10000) });
  return { status: r.status, text: await r.text() };
}
function zkPost(table, lines) { zk.outbox.push([table, lines]); }
function zkRun(cmd) {
  const m = cmd.match(/^DATA (UPDATE|DELETE|QUERY) (\w+)\s*(.*)$/s);
  const f = m ? Object.fromEntries(m[3].split('\t').filter((x) => x.includes('=')).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)])) : {};
  if (m) {
    const [, op, table] = m, u = users.get(f.PIN);
    if (table === 'USERINFO' && op === 'UPDATE') { users.set(f.PIN, { ...(u || { id: f.PIN, face: null, fingers: new Map(), validFrom: null, validTo: null }), name: f.Name || '', card: f.Card || '', pin: f.Password || f.Passwd || '' }); return 0; }
    if (table === 'USERINFO' && op === 'DELETE') return users.delete(f.PIN) ? 0 : -1;
    if (table === 'FINGERTMP' && op === 'UPDATE') { if (!u) return -1; u.fingers.set(Number(f.FID) || 0, Buffer.from(f.TMP || '', 'base64')); return 0; }
    if (table === 'FINGERTMP' && op === 'DELETE') { if (!u || !u.fingers.size) return -1; u.fingers.clear(); return 0; }
    if (table === 'BIOPHOTO' && op === 'UPDATE') { const img = Buffer.from(f.Content || '', 'base64'); if (!u || !isJpeg(img)) return -2; u.face = img; return 0; }
    if (table === 'BIOPHOTO' && op === 'DELETE') { if (!u?.face) return -1; u.face = null; return 0; }
    if (op === 'QUERY' && table === 'USERINFO') { zkPost('USERINFO', [...users.values()].map((x) => `PIN=${x.id}\tName=${x.name}\tPrivilege=0\tCard=${x.card}\tPassword=${x.pin}`).join('\n')); return 0; }
    if (op === 'QUERY' && table === 'FINGERTMP') { zkPost('FINGERTMP', [...users.values()].flatMap((x) => [...x.fingers].map(([n, d]) => `PIN=${x.id}\tFID=${n}\tSize=${d.toString('base64').length}\tValid=1\tTMP=${d.toString('base64')}`)).join('\n')); return 0; }
    if (op === 'QUERY' && table === 'BIOPHOTO') { zkPost('BIOPHOTO', [...users.values()].filter((x) => x.face).map((x) => `PIN=${x.id}\tFileName=${x.id}.jpg\tType=9\tSize=${x.face.toString('base64').length}\tContent=${x.face.toString('base64')}`).join('\n')); return 0; }
    return -1004;
  }
  const hold = cmd.match(/^CONTROL DEVICE 01\d\d01(ff|00)00$/i);
  if (hold) { holdOpen = hold[1].toLowerCase() === 'ff'; console.log(`  porte ${holdOpen ? 'maintenue ouverte' : 'refermée'}`); return 0; }
  if (/^CONTROL DEVICE /.test(cmd)) { doorOpens++; return 0; }
  const en = cmd.match(/^ENROLL_(FP|BIO)\s+(.*)$/);
  if (en) {
    const g = Object.fromEntries(en[2].split('\t').map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]));
    if (!users.has(g.PIN)) return -1;
    zk.pending = en[1] === 'FP' ? { type: 'finger', pin: g.PIN, fid: Number(g.FID) || 0 } : { type: 'face', pin: g.PIN };
    return 0;
  }
  return -1002;
}
async function zkLoop() {
  try {
    if (!zk.connected) {
      const r = await zkCall('GET', `/iclock/cdata?SN=${SN}&options=all&pushver=2.4.1&language=69`);
      zk.status = r.status === 200 ? 'connecté' : `refusé par la passerelle (${r.status} : ${r.text.trim()})`;
      zk.connected = r.status === 200;
    }
    if (zk.connected) {
      const fp = [...users.values()].reduce((n, u) => n + u.fingers.size, 0);
      const r = await zkCall('GET', `/iclock/getrequest?SN=${SN}&INFO=${encodeURIComponent(`Ver 8.0.4.7-20230615,${users.size},${fp},${events.length},127.0.0.1,10,12,15`)}`);
      if (r.status !== 200) { zk.connected = false; zk.status = `refusé par la passerelle (${r.status})`; }
      else if (r.text.trim() !== 'OK') {
        const results = [];
        for (const line of r.text.split('\n').filter(Boolean)) {
          const mm = line.match(/^C:(\d+):(.*)$/s); if (!mm) continue;
          results.push(`ID=${mm[1]}&Return=${zkRun(mm[2])}&CMD=${mm[2].split(' ')[0]}`);
        }
        await zkCall('POST', `/iclock/devicecmd?SN=${SN}`, results.join('\n') + '\n');
      }
      while (zk.outbox.length) {
        const [table, lines] = zk.outbox[0];
        const rr = await zkCall('POST', `/iclock/cdata?SN=${SN}&table=${table}&Stamp=9999`, lines + '\n');
        if (rr.status !== 200) break;
        zk.outbox.shift();
      }
    }
  } catch (e) { zk.connected = false; zk.status = `passerelle injoignable (${e.cause?.code || e.message})`; }
  setTimeout(zkLoop, 2000);
}
function zkEnrollDone() {
  const p = zk.pending, u = p && users.get(p.pin);
  if (!u) return false;
  if (p.type === 'finger') { const d = template(); u.fingers.set(p.fid, d); zkPost('OPERLOG', `FP PIN=${u.id}\tFID=${p.fid}\tSize=${d.toString('base64').length}\tValid=1\tTMP=${d.toString('base64')}`); }
  else { u.face = FACE; zkPost('OPERLOG', `BIOPHOTO PIN=${u.id}\tFileName=${u.id}.jpg\tType=9\tSize=${FACE.toString('base64').length}\tContent=${FACE.toString('base64')}`); }
  zk.pending = null;
  return true;
}

// ---------- Page et commandes du simulateur (sans authentification : poste de test uniquement) ----------
const PAGE = `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>Simulateur ${mode}</title>
<style>body{font:14px system-ui;background:#0A1220;color:#E7EDF5;margin:24px}table{border-collapse:collapse;margin:12px 0}td,th{border-bottom:1px solid #1A2840;padding:6px 10px;text-align:left}
button{background:#13233A;color:#E7EDF5;border:1px solid #1A2840;border-radius:8px;padding:6px 10px;margin:2px;cursor:pointer}button:hover{border-color:#2BC4E0}.m{color:#8C9CB2}</style>
<h1>Terminal simulé · ${mode} · n° ${SN}</h1><p class="m" id="st"></p><div id="pend"></div><table id="t"></table>
<p><button data-a="unknown-face">Visage inconnu</button><button data-a="unknown-card">Badge inconnu</button><button data-a="forced">Porte forcée</button><button data-a="held">Porte restée ouverte</button><button data-a="button">Bouton de sortie</button></p>
<script>
async function act(a,u){await fetch('/simulateur/action',{method:'POST',body:JSON.stringify({action:a,user:u})});load()}
async function load(){const s=await (await fetch('/simulateur/etat')).json();
document.getElementById('st').textContent=(s.zk?'Passerelle : '+s.zk.status+' · ':'')+s.users.length+' personne(s), '+s.events+' événement(s), porte ouverte à distance '+s.doorOpens+' fois'+(s.holdOpen?' (maintenue ouverte)':'')+', mots de passe refusés : '+s.refusedLogins;
document.getElementById('pend').innerHTML=s.zk&&s.zk.pending?'<p>Enrôlement en attente ('+s.zk.pending.type+', matricule '+s.zk.pending.pin+') <button onclick="act(\\'enroll-done\\')">'+(s.zk.pending.type==='finger'?'Poser le doigt':'Se placer devant')+'</button></p>':'';
document.getElementById('t').innerHTML='<tr><th>Matricule</th><th>Nom</th><th>Badge</th><th>Visage</th><th>Empreintes</th><th>Validité</th><th>Passage</th></tr>'+s.users.map(u=>'<tr><td>'+u.id+'</td><td>'+u.name+'</td><td>'+(u.card||'–')+'</td><td>'+(u.face?'oui':'–')+'</td><td>'+(u.fingers.join(', ')||'–')+'</td><td>'+(u.validFrom||'')+' → '+(u.validTo||'')+'</td><td>'+['face','finger','card','pin'].map(m=>'<button onclick="act(\\''+m+'\\',\\''+u.id+'\\')">'+{face:'Visage',finger:'Empreinte',card:'Badge',pin:'Code'}[m]+'</button>').join('')+'</td></tr>').join('')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)act(b.dataset.a)});load();setInterval(load,2000);
</script></html>`;
async function simulator(req, res, url) {
  if (url.pathname === '/simulateur') return send(res, 200, PAGE, 'text/html; charset=utf-8');
  if (url.pathname === '/simulateur/etat') {
    return send(res, 200, { mode, sn: SN, events: events.length, doorOpens, holdOpen, refusedLogins, locked: Date.now() < lockedUntil,
      users: [...users.values()].map((u) => ({ id: u.id, name: u.name, card: u.card, pin: !!u.pin, face: !!u.face, fingers: [...u.fingers.keys()], validFrom: u.validFrom, validTo: u.validTo })),
      zk: mode === 'zkteco' ? { connected: zk.connected, status: zk.status, pending: zk.pending } : null });
  }
  if (url.pathname === '/simulateur/action' && req.method === 'POST') {
    const { action, user: id } = json(await readBody(req));
    const u = id ? users.get(String(id)) : null;
    let ev = null;
    if (['face', 'finger', 'card', 'pin'].includes(action)) ev = passage(action, u);
    else if (action === 'unknown-face') ev = passage('face', null);
    else if (action === 'unknown-card') ev = passage('card', null);
    else if (['forced', 'held', 'button'].includes(action)) doorEvent(action);
    else if (action === 'enroll-done') return send(res, zkEnrollDone() ? 200 : 409, { ok: true });
    else return send(res, 400, { error: 'action inconnue' });
    if (ev && mode === 'dahua') dahuaRec(ev);
    return send(res, 200, { ok: true, event: ev });
  }
  return null;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/simulateur')) { if ((await simulator(req, res, url)) !== null) return; return send(res, 404, 'Introuvable', 'text/plain'); }
    if (mode === 'hikvision') return await hikvision(req, res, url);
    if (mode === 'dahua') return await dahua(req, res, url);
    send(res, 404, 'Introuvable', 'text/plain');
  } catch (e) { send(res, 500, { error: e.message }); }
}).listen(port, process.env.MOCK_HOST || '0.0.0.0', () => {
  console.log(`Terminal ${mode} simulé (n° ${SN}) sur le port ${port}${mode === 'zkteco' ? ` · appelle ${GATEWAY}` : ` · identifiant ${USER}`}`);
  console.log(`Commandes du simulateur : http://127.0.0.1:${port}/simulateur`);
  if (mode === 'zkteco') zkLoop();
});

// ---------- Recherche Hikvision SADP : répond en unicast aux sondes venant de ce PC, comme un vrai terminal ----------
if (mode === 'hikvision') {
  const dgram = require('dgram'), os = require('os');
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
  // Adresse annoncée : MOCK_IP, sinon MOCK_HOST (127.0.0.1 sur le banc), sinon l'adresse du PC sur le réseau local
  const ip = process.env.MOCK_IP || (/^\d+\.\d+\.\d+\.\d+$/.test(process.env.MOCK_HOST || '') ? process.env.MOCK_HOST : (lan[0] && lan[0].address) || '127.0.0.1');
  // Simulateur : ne répond qu'aux sondes venant de ce PC (pas aux autres logiciels du réseau)
  const fromThisPc = (a) => a === '127.0.0.1' || lan.some((i) => i.address === a);
  const sadp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  sadp.on('error', (e) => console.log(`  SADP indisponible : ${e.message}`));
  sadp.on('message', (msg, r) => {
    const s = msg.toString();
    if (!fromThisPc(r.address) || !/<Probe>/.test(s) || !/inquiry/.test(s)) return;
    const uuid = (s.match(/<Uuid>([^<]*)</) || [])[1] || '';
    sadp.send('<?xml version="1.0" encoding="UTF-8"?><ProbeMatch><Uuid>' + uuid + '</Uuid><Types>inquiry</Types>' +
      `<DeviceDescription>DS-K1T341AMF</DeviceDescription><DeviceSN>${SN}</DeviceSN><CommandPort>8000</CommandPort>` +
      `<HttpPort>${port}</HttpPort><MAC>bc-ba-c2-11-22-33</MAC><IPv4Address>${ip}</IPv4Address><IPv4SubnetMask>255.255.255.0</IPv4SubnetMask>` +
      '<IPv4Gateway>0.0.0.0</IPv4Gateway><DHCP>false</DHCP><SoftwareVersion>V1.2.9</SoftwareVersion><Activated>true</Activated></ProbeMatch>', r.port, r.address);
  });
  sadp.bind(37020, () => { for (const i of lan) { try { sadp.addMembership('239.255.255.250', i.address); } catch {} } });
}

// ---------- Recherche Dahua DHDiscover : répond en unicast aux sondes venant de ce PC, comme un vrai terminal ----------
if (mode === 'dahua') {
  const dgram = require('dgram'), os = require('os');
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
  // Adresse annoncée : MOCK_IP, sinon MOCK_HOST (127.0.0.1 sur le banc), sinon l'adresse du PC sur le réseau local
  const ip = process.env.MOCK_IP || (/^\d+\.\d+\.\d+\.\d+$/.test(process.env.MOCK_HOST || '') ? process.env.MOCK_HOST : (lan[0] && lan[0].address) || '127.0.0.1');
  // Simulateur : ne répond qu'aux sondes venant de ce PC (pas aux autres logiciels du réseau)
  const fromThisPc = (a) => a === '127.0.0.1' || lan.some((i) => i.address === a);
  const dh = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  dh.on('error', (e) => console.log(`  DHDiscover indisponible : ${e.message}`));
  dh.on('message', (msg, r) => {
    if (!fromThisPc(r.address) || !msg.toString().includes('DHDiscover.search')) return;
    const body = Buffer.from(JSON.stringify({ method: 'client.notifyDevInfo', params: { deviceInfo: { DeviceType: 'ASI7213Y-V3', DeviceClass: 'ASI',
      Vendor: 'Dahua', SerialNo: SN, Version: '1.000.0000000.3.R', Mac: 'bc:32:5f:00:00:97', HttpPort: port,
      IPv4Address: { IPAddr: ip, SubnetMask: '255.255.255.0', DefGateway: '0.0.0.0', DhcpEnable: false } } } }));
    const h = Buffer.alloc(32);
    h.writeUInt32LE(0x20, 0); h.write('DHIP', 4, 'ascii'); h.writeUInt32LE(body.length, 16); h.writeUInt32LE(body.length, 24);
    dh.send(Buffer.concat([h, body]), r.port, r.address);
  });
  dh.bind(37810, () => { for (const i of lan) { try { dh.addMembership('239.255.255.251', i.address); } catch {} } });
}
