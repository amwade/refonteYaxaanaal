// Recherche des caméras du réseau local, sans aucun identifiant (aucun mot de passe n'est envoyé) :
// - ONVIF WS-Discovery (multicast 239.255.255.250:3702, réponses en unicast) : la plupart des caméras ;
// - Hikvision SADP (239.255.255.250:37020) : trouve aussi les caméras sans ONVIF, non activées ou d'un autre réseau IP ;
// - Dahua DHDiscover (239.255.255.251:37810 et diffusion) ;
// - XMeye (diffusion UDP 34569) : caméras « génériques » à puce Xiongmai.
// SADP, DHDiscover et XMeye répondent en multicast ou en diffusion : ils trouvent une caméra branchée sur le même switch
// même si son adresse IP appartient à un autre réseau (elle est alors signalée « hors du réseau de la passerelle »).
// Le multicast ne traverse pas les routeurs : pour un autre VLAN (ex. 10.10.10.0/24 routé), `sweepNetworks()` interroge les
// adresses une à une (ports TCP 554 et 80, puis 8000, 37777, 34567 ; sonde ONVIF en unicast), toujours sans identifiants.
'use strict';
const dgram = require('dgram');
const net = require('net');
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const { outsideLanHint } = require('../../../core/reseau');

const LISTEN_MS = 4000;
const toInt = (ip) => ip.split('.').reduce((a, b) => ((a << 8) | Number(b)) >>> 0, 0);
const fromInt = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
const isIPv4 = (s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(String(s || ''));
const tag = (s, k) => ((s.match(new RegExp(`<(?:[\\w-]+:)?${k}>([^<]*)</(?:[\\w-]+:)?${k}>`)) || [])[1] || '').trim();
const port = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 65536 ? n : null; };

// Interfaces IPv4 de la passerelle (adresses auto-attribuées 169.254.x.x comprises : câble sans serveur DHCP)
function interfaces() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => {
      const a = toInt(i.address), m = toInt(i.netmask);
      return { address: i.address, broadcast: fromInt(((a & m) | (~m >>> 0)) >>> 0), range: `${fromInt((a & m) >>> 0)} à ${fromInt(((a & m) | (~m >>> 0)) >>> 0)}` };
    });
}

// ---------- Messages de recherche ----------
const onvifProbe = (type) => `<?xml version="1.0" encoding="UTF-8"?>
<e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope" xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:dn="http://www.onvif.org/ver10/network/wsdl" xmlns:tds="http://www.onvif.org/ver10/device/wsdl">
<e:Header><w:MessageID>uuid:${crypto.randomUUID()}</w:MessageID><w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To><w:Action e:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action></e:Header>
<e:Body><d:Probe><d:Types>${type}</d:Types></d:Probe></e:Body></e:Envelope>`;
const sadpProbe = () => `<?xml version="1.0" encoding="utf-8"?><Probe><Uuid>${crypto.randomUUID().toUpperCase()}</Uuid><Types>inquiry</Types></Probe>`;
function dahuaProbe(uni) {
  const body = Buffer.from(JSON.stringify({ method: 'DHDiscover.search', params: { mac: '', uni } }));
  const h = Buffer.alloc(32);
  h.writeUInt32LE(0x20, 0); h.write('DHIP', 4, 'ascii');
  h.writeUInt32LE(body.length, 16); h.writeUInt32LE(body.length, 24);
  return Buffer.concat([h, body]);
}
// En-tête XMeye de 20 octets : 0xFF, version 0, session 0, séquence 0, message 1530 (0x05FA, recherche), longueur 0
const XM_PROBE = Buffer.from('ff00000000000000000000000000fa0500000000', 'hex');

// ---------- Lecture des réponses ----------
function parseOnvif(text, from) {
  if (!/ProbeMatch/.test(text)) return null;
  const types = tag(text, 'Types');
  const scopes = tag(text, 'Scopes');
  if (!/NetworkVideoTransmitter/.test(types) && !scopes.includes('onvif://www.onvif.org')) return null;
  const scope = (k) => { const m = scopes.match(new RegExp(`onvif://www\\.onvif\\.org/${k}/(\\S+)`, 'i')); try { return m ? decodeURIComponent(m[1]).replace(/_/g, ' ').trim() : ''; } catch { return m ? m[1] : ''; } };
  // Adresse IPv4 annoncée (de préférence celle qui a répondu) et port du service ONVIF
  const urls = tag(text, 'XAddrs').split(/\s+/).map((u) => { try { return new URL(u); } catch { return null; } }).filter((u) => u && isIPv4(u.hostname));
  const u = urls.find((x) => x.hostname === from) || urls[0];
  const name = scope('name'), hardware = scope('hardware');
  // Beaucoup de caméras mettent « MARQUE MODÈLE » dans le nom : la marque est ce qui reste sans le modèle
  const rest = hardware && name.toUpperCase().includes(hardware.toUpperCase()) ? name.slice(0, name.toUpperCase().indexOf(hardware.toUpperCase())).trim() : '';
  return {
    ip: u ? u.hostname : from, onvifPort: u ? port(u.port) || 80 : null, via: 'ONVIF',
    brand: scope('manufacturer') || scope('mfr') || rest, model: hardware, label: name,
    mac: scope('MAC') || '',
  };
}
function parseSadp(text) {
  if (!text.includes('<ProbeMatch')) return null;
  const ip = tag(text, 'IPv4Address');
  if (!isIPv4(ip)) return null;
  const act = tag(text, 'Activated');
  return {
    ip, via: 'Hikvision', brand: 'Hikvision', model: tag(text, 'DeviceDescription'), mac: tag(text, 'MAC'),
    serial: tag(text, 'DeviceSN'), firmware: tag(text, 'SoftwareVersion'),
    mask: tag(text, 'IPv4SubnetMask'), gateway: tag(text, 'IPv4Gateway'), dhcp: tag(text, 'DHCP') === 'true',
    httpPort: port(tag(text, 'HttpPort')), activated: act ? act === 'true' : null,
  };
}
function parseDahua(buf) {
  const i = buf.indexOf('{');
  if (i < 0) return null;
  let j; try { j = JSON.parse(buf.slice(i).toString().replace(/\0+$/, '')); } catch { return null; }
  const d = j && j.params && j.params.deviceInfo;
  if (!d) return null;
  const v4 = d.IPv4Address || {};
  if (!isIPv4(v4.IPAddr)) return null;
  const vendor = String(d.Vendor || '').trim();
  return {
    ip: v4.IPAddr, via: 'Dahua', brand: vendor && !/^(general|private)$/i.test(vendor) ? vendor : 'Dahua',
    model: d.DeviceType || d.DeviceClass || '', mac: d.Mac || '', serial: d.SerialNo || '', firmware: d.Version || '',
    mask: v4.SubnetMask || '', gateway: v4.DefGateway || '', dhcp: v4.DhcpEnable === true, httpPort: port(d.HttpPort),
  };
}
function parseXmeye(buf) {
  if (buf.length <= 20 || buf[0] !== 0xff) return null;
  let j; try { j = JSON.parse(buf.slice(20).toString().replace(/\0+$/, '')); } catch { return null; }
  const n = j && (j['NetWork.NetCommon'] || j.NetWork_NetCommon);
  if (!n) return null;
  const hex = (h) => { const s = String(h || '').replace(/^0x/i, ''); return /^[0-9a-f]{1,8}$/i.test(s) ? [...Buffer.from(s.padStart(8, '0'), 'hex')].reverse().join('.') : ''; };
  const ip = hex(n.HostIP);
  if (!isIPv4(ip)) return null;
  return {
    ip, via: 'XMeye', brand: 'Caméra générique (XMeye)', model: n.HostName || '', mac: n.MAC || '', serial: n.SN || '',
    mask: hex(n.Submask), gateway: hex(n.GateWay), httpPort: port(n.HttpPort),
  };
}

// ---------- Recherche adresse par adresse (autres réseaux, VLAN routés) ----------
const MAX_SWEEP = 1024; // un /22 au plus par recherche
const PRIVATE_NETS = [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16], ['100.64.0.0', 10], ['127.0.0.0', 8]];
const maskOf = (n) => (n === 0 ? 0 : (~0 << (32 - n)) >>> 0);
const validIp = (s) => isIPv4(s) && s.split('.').every((x) => Number(x) <= 255);
const inPrivate = (a, b) => PRIVATE_NETS.some(([n, bits]) => { const m = maskOf(bits), base = toInt(n); return ((a & m) >>> 0) === base && ((b & m) >>> 0) === base; });
const badRequest = (msg) => Object.assign(new Error(msg), { status: 400 });

// « 10.10.10.0/24 », « 10.10.10.1-254 », « 10.10.10.1-10.10.10.50 », « 10.10.10.11 » (séparés par espace, virgule ou point-virgule)
function parseNetworks(input) {
  const list = [];
  for (const p of String(input || '').split(/[\s,;]+/).filter(Boolean)) {
    let first, last, m;
    if ((m = p.match(/^([\d.]+)\/(\d{1,2})$/)) && validIp(m[1])) {
      const bits = Number(m[2]);
      if (bits < 8 || bits > 32) throw badRequest(`« ${p} » : le masque doit être entre /8 et /32.`);
      const mask = maskOf(bits), base = (toInt(m[1]) & mask) >>> 0;
      first = base; last = (base | (~mask >>> 0)) >>> 0;
      if (bits <= 30) { first += 1; last -= 1; } // sans l'adresse du réseau ni celle de diffusion
    } else if ((m = p.match(/^([\d.]+)-([\d.]+)$/)) && validIp(m[1]) && (validIp(m[2]) || /^\d{1,3}$/.test(m[2]))) {
      first = toInt(m[1]);
      last = m[2].includes('.') ? toInt(m[2]) : (((first & 0xffffff00) >>> 0) | Number(m[2])) >>> 0;
      if (Number(m[2]) > 255 && !m[2].includes('.')) throw badRequest(`« ${p} » : adresse de fin invalide.`);
    } else if (validIp(p)) {
      first = last = toInt(p);
    } else {
      throw badRequest(`« ${p} » n'est pas un réseau reconnu : écrivez par exemple 10.10.10.0/24, 10.10.10.1-254 ou 10.10.10.11.`);
    }
    if (last < first) throw badRequest(`« ${p} » : l'adresse de fin est avant celle de début.`);
    if (!inPrivate(first, last)) throw badRequest(`« ${p} » n'est pas un réseau privé (10.x.x.x, 172.16 à 172.31, 192.168.x.x) : la passerelle n'analyse que des réseaux locaux.`);
    list.push({ text: p, first, last, count: last - first + 1 });
  }
  const total = list.reduce((n, x) => n + x.count, 0);
  if (total > MAX_SWEEP) throw badRequest(`Trop d'adresses à analyser (${total.toLocaleString('fr-FR')}) : ${MAX_SWEEP.toLocaleString('fr-FR')} au plus par recherche, par exemple un /24 (254 adresses).`);
  return list;
}

function tcpState(ip, port, timeoutMs) {
  return new Promise((resolve) => {
    const s = net.connect({ host: ip, port });
    let done = false;
    const end = (st) => { if (done) return; done = true; s.destroy(); resolve(st); };
    s.setTimeout(timeoutMs, () => end('timeout'));
    s.once('connect', () => end('open'));
    s.once('error', (e) => end(e.code === 'ECONNREFUSED' ? 'closed' : 'timeout'));
  });
}
// Requête HTTP sans identifiants (aucun en-tête Authorization), corps limité à 8 Ko
function httpPeek(ip, port, path, { method = 'GET', body = null, headers = {}, timeoutMs = 2500 } = {}) {
  return new Promise((resolve) => {
    const req = http.request({ host: ip, port, path, method, headers: { ...headers, ...(body && { 'Content-Length': Buffer.byteLength(body) }) }, timeout: timeoutMs }, (res) => {
      let data = '';
      res.setEncoding('latin1');
      res.on('data', (c) => { if (data.length < 8192) data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
    req.end(body || undefined);
  });
}
function rtspServer(ip, port = 554, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const s = net.connect({ host: ip, port });
    let buf = '';
    const end = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(timeoutMs, () => end(null));
    s.on('connect', () => s.write(`OPTIONS rtsp://${ip}:${port}/ RTSP/1.0\r\nCSeq: 1\r\nUser-Agent: Yaxaanaal\r\n\r\n`));
    s.on('data', (c) => { buf += c.toString('latin1'); if (buf.includes('\r\n\r\n')) end(/^RTSP\//.test(buf) ? ((buf.match(/^server:\s*(.*)$/im) || [])[1] || '').trim() || 'RTSP' : null); });
    s.on('error', () => end(null));
  });
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k]); } }));
}
const BRANDS = [[/hikvision/i, 'Hikvision'], [/dahua/i, 'Dahua'], [/uniview/i, 'Uniview'], [/\baxis\b/i, 'Axis'], [/hanwha|wisenet/i, 'Hanwha'],
  [/reolink/i, 'Reolink'], [/tp-?link|tapo|vigi/i, 'TP-Link'], [/imou/i, 'Imou'], [/ezviz/i, 'Ezviz'], [/foscam/i, 'Foscam'], [/vivotek/i, 'Vivotek'],
  [/milesight/i, 'Milesight'], [/tiandy/i, 'Tiandy'], [/H264DVR|xmeye|NETSurveillance/i, 'Caméra générique (XMeye)'], [/Rtsp Server\/[23]\.0/i, 'Dahua']];
const GSDT = '<?xml version="1.0" encoding="UTF-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body><GetSystemDateAndTime xmlns="http://www.onvif.org/ver10/device/wsdl"/></s:Body></s:Envelope>';

// Ce que l'appareil dit de lui-même sans identifiants : page d'accueil, défi d'authentification ISAPI, ONVIF, serveur RTSP
async function identify(ip, open, { webPort = 80, rtspPort = 554 } = {}) {
  const info = { ip, via: 'analyse des adresses', brand: '', model: '', reachable: true, httpPort: open.has(webPort) ? webPort : null };
  const texts = [];
  if (open.has(webPort)) {
    const [root, isapi, ov] = await Promise.all([
      httpPeek(ip, webPort, '/'),
      httpPeek(ip, webPort, '/ISAPI/System/deviceInfo'),
      httpPeek(ip, webPort, '/onvif/device_service', { method: 'POST', body: GSDT, headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' } }),
    ]);
    if (root) {
      texts.push(root.headers.server || '', (root.body.match(/<title>([^<]*)/i) || [])[1] || '');
      if (/\/doc\/index\.html|\/doc\/page\/login\.asp/i.test(root.body)) info.brand = 'Hikvision';
      else if (/RPC2_Login|\/RPC2|WEB SERVICE/i.test(root.body)) info.brand = 'Dahua';
    }
    const realm = isapi && isapi.status === 401 && ((String(isapi.headers['www-authenticate'] || '').match(/realm="([^"]*)"/i) || [])[1] || '');
    if (realm) {
      texts.push(realm);
      if (!info.brand && /IP ?Camera|IPC|DVR|NVR|DS-/i.test(realm)) info.brand = 'Hikvision';
      info.model = /IP ?Camera|IPC/i.test(realm) ? 'caméra IP' : /NVR|DVR/i.test(realm) ? 'enregistreur' : '';
    }
    if (ov && ov.status === 200 && /SystemDateAndTime/.test(ov.body)) { info.onvifOk = true; info.onvifPort = webPort; }
  }
  if (open.has(rtspPort)) { const srv = await rtspServer(ip, rtspPort); if (srv && srv !== 'RTSP') texts.push(srv); }
  if (!info.brand && open.has(37777)) info.brand = 'Dahua';
  if (!info.brand && open.has(34567)) info.brand = 'Caméra générique (XMeye)';
  if (!info.brand) { const t = texts.join(' '); const b = BRANDS.find(([re]) => re.test(t)); if (b) info.brand = b[1]; }
  // Firmwares récents : nom du défi aléatoire (ex. « 07a8aaf1… »), le type n'est connu qu'après connexion
  if (!info.model) info.model = info.brand ? 'caméra ou enregistreur' : 'Caméra ou enregistreur (flux RTSP)';
  return info;
}

// Interroge chaque adresse des réseaux donnés ; `add` reçoit chaque appareil vidéo trouvé.
// webPort / rtspPort : 80 et 554 ; autres valeurs réservées aux essais avec le simulateur (non exposées par l'API).
async function sweepNetworks(list, add, { concurrency = 64, timeoutMs = 800, webPort = 80, rtspPort = 554 } = {}) {
  const ips = [];
  const seen = new Set();
  for (const r of list) for (let n = r.first; n <= r.last; n++) if (!seen.has(n)) { seen.add(n); ips.push(fromInt(n)); }
  if (!ips.length) return 0;
  // Sonde ONVIF en unicast vers chaque adresse (les réponses arrivent pendant l'analyse TCP)
  const wsd = await bindSocket({ port: 0 }, (m, r) => { try { add(parseOnvif(m.toString(), r.address)); } catch {} });
  const probe = onvifProbe('dn:NetworkVideoTransmitter');
  if (wsd) ips.forEach((ip, i) => setTimeout(() => { try { wsd.send(probe, 3702, ip); } catch {} }, Math.floor(i / 16) * 20));
  const hosts = new Map(); // ip -> Set des ports ouverts
  await pool(ips, concurrency, async (ip) => {
    const [rtsp, web] = await Promise.all([tcpState(ip, rtspPort, timeoutMs), tcpState(ip, webPort, timeoutMs)]);
    if (rtsp === 'timeout' && web === 'timeout') return;
    const open = new Set();
    if (rtsp === 'open') open.add(rtspPort);
    if (web === 'open') open.add(webPort);
    const more = await Promise.all([8000, 37777, 34567].map((p) => tcpState(ip, p, timeoutMs).then((st) => (st === 'open' ? p : null))));
    more.filter(Boolean).forEach((p) => open.add(p));
    if (open.has(rtspPort) || open.has(37777) || open.has(34567) || (open.has(8000) && open.has(webPort))) hosts.set(ip, open);
  });
  await new Promise((r) => setTimeout(r, 600)); // dernières réponses ONVIF
  if (wsd) { try { wsd.close(); } catch {} }
  await pool([...hosts], 16, async ([ip, open]) => { add({ ...(await identify(ip, open, { webPort, rtspPort })), ...(rtspPort !== 554 && open.has(rtspPort) && { rtspPort }) }); });
  return ips.length;
}

// Appareil d'un autre réseau trouvé par multicast : est-il quand même joignable (VLAN routé) ?
async function reachable(ip, ports) {
  const st = await Promise.all([...new Set(ports)].map((p) => tcpState(ip, p, 1000)));
  return st.some((x) => x !== 'timeout');
}

// ---------- Recherche ----------
function bindSocket(opts, onMessage) {
  return new Promise((resolve) => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    s.on('message', onMessage);
    s.once('error', () => { try { s.close(); } catch {} resolve(null); });
    s.bind(opts, () => { s.removeAllListeners('error'); s.on('error', () => {}); resolve(s); });
  });
}

async function discoverCameras({ listenMs = LISTEN_MS, isKnown = () => null, sweep = [], sweepOptions = {} } = {}) {
  const t0 = Date.now();
  const ifs = interfaces();
  const found = new Map();
  const add = (c) => {
    if (!c || !c.ip || c.ip === '0.0.0.0') return;
    const key = c.ip;
    const prev = found.get(key) || { ip: c.ip, via: [] };
    if (!prev.via.includes(c.via)) prev.via.push(c.via);
    for (const [k, v] of Object.entries(c)) if (k !== 'via' && v !== '' && v !== null && v !== undefined && (prev[k] === undefined || prev[k] === '' || prev[k] === null)) prev[k] = v;
    // Marque : protocole du fabricant, puis ONVIF, puis déduction de l'analyse des adresses
    const rank = (via) => (via === 'ONVIF' ? 2 : via === 'analyse des adresses' ? 1 : 3);
    if (c.brand && rank(c.via) >= (prev.brandRank || 0)) { prev.brand = c.brand; prev.brandRank = rank(c.via); }
    if (c.model && c.via !== 'analyse des adresses' && (prev.modelRank || 0) < 2) { prev.model = c.model; prev.modelRank = 2; }
    found.set(key, prev);
  };
  const sockets = [];
  const handler = (parse) => (msg, r) => { try { add(parse(msg, r.address)); } catch {} };
  const onvif = handler((m, from) => parseOnvif(m.toString(), from));
  const sadp = handler((m) => parseSadp(m.toString()));
  const dahua = handler((m) => parseDahua(m));
  const xm = handler((m) => parseXmeye(m));

  // Écoutes sur les ports fixes (réponses en multicast ou en diffusion)
  for (const [p, group, h] of [[37020, '239.255.255.250', sadp], [37810, '239.255.255.251', dahua], [34569, null, xm]]) {
    const s = await bindSocket({ port: p }, h);
    if (!s) continue;
    sockets.push(s);
    if (group) for (const i of ifs) { try { s.addMembership(group, i.address); } catch {} }
  }
  // Envois, une socket par interface (les réponses unicast reviennent sur elle)
  const sends = [];
  for (const i of ifs) {
    const send = (s, msg, p, to) => { try { s.send(msg, p, to); } catch {} };
    const so = await bindSocket({ address: i.address, port: 0 }, onvif);
    const sh = await bindSocket({ address: i.address, port: 0 }, (m, r) => { sadp(m, r); dahua(m, r); xm(m, r); });
    for (const s of [so, sh]) if (s) { sockets.push(s); try { s.setMulticastInterface(i.address); s.setMulticastTTL(1); s.setBroadcast(true); } catch {} }
    sends.push(() => {
      if (so) { send(so, onvifProbe('dn:NetworkVideoTransmitter'), 3702, '239.255.255.250'); send(so, onvifProbe('tds:Device'), 3702, '239.255.255.250'); }
      if (sh) {
        send(sh, sadpProbe(), 37020, '239.255.255.250');
        for (const uni of [0, 1]) { send(sh, dahuaProbe(uni), 37810, '239.255.255.251'); send(sh, dahuaProbe(uni), 37810, i.broadcast); }
        send(sh, XM_PROBE, 34569, i.broadcast); send(sh, XM_PROBE, 34569, '255.255.255.255');
      }
    });
  }
  const timers = [0, 900, 1800].map((t) => setTimeout(() => sends.forEach((f) => f()), t));
  const swept = sweepNetworks(sweep, add, sweepOptions).catch(() => 0);
  await new Promise((r) => setTimeout(r, listenMs));
  timers.forEach(clearTimeout);
  sockets.forEach((s) => { try { s.close(); } catch {} });
  const scanned = await swept;
  // Trouvé hors des réseaux de la passerelle : joignable malgré tout si un routeur relie les deux réseaux
  await Promise.all([...found.values()].filter((c) => !c.reachable && outsideLanHint(c.ip))
    .map(async (c) => { c.reachable = await reachable(c.ip, [c.httpPort || 80, c.onvifPort || 80, 554]); }));

  const cams = [...found.values()].map((c) => {
    const hint = c.reachable ? '' : outsideLanHint(c.ip);
    const p = c.onvifPort || c.httpPort;
    const address = p && p !== 80 ? `${c.ip}:${p}` : c.ip;
    const known = isKnown(c.ip, p);
    return {
      ip: c.ip, address, brand: c.brand || '', model: c.model || c.label || '', mac: String(c.mac || '').toLowerCase().replace(/-/g, ':'),
      serial: c.serial || '', firmware: c.firmware || '', via: c.via, onvif: c.via.includes('ONVIF') || Boolean(c.onvifOk),
      activated: c.activated ?? null, mask: c.mask || '', gateway: c.gateway || '', dhcp: c.dhcp ?? null,
      webUrl: `http://${c.ip}${c.httpPort && c.httpPort !== 80 ? `:${c.httpPort}` : ''}/`,
      onLan: !hint, hint, known: known ? { id: known.id, name: known.name } : null,
    };
  }).sort((a, b) => toInt(a.ip) - toInt(b.ip));
  return {
    at: Date.now(), durationMs: Date.now() - t0, networks: ifs.map((i) => i.range),
    swept: sweep.map((r) => ({ text: r.text, count: r.count })), scanned, cameras: cams,
  };
}

module.exports = { discoverCameras, parseNetworks, sweepNetworks, MAX_SWEEP, parseOnvif, parseSadp, parseDahua, parseXmeye, XM_PROBE,
  // Briques communes à la recherche des modules, centrales et terminaux (lib/decouverte-appareils.js)
  interfaces, tcpState, httpPeek, pool, bindSocket, reachable, sadpProbe, dahuaProbe, toInt, fromInt, inPrivate };
