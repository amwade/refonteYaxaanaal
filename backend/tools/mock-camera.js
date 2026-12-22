// Simulateur de caméra IP (ONVIF Profile S + RTSP avec vidéo H.264 + image fixe) — pour tester sans matériel.
// Usage : node tools/mock-camera.js [portHttp] [portRtsp] [identifiant] [motDePasse] [mode]
//   mode « onvif »  (défaut) : ONVIF avec WS-Security, image fixe en HTTP Digest
//   mode « digest »          : ONVIF protégé par HTTP Digest (comme certains firmwares récents)
//   mode « rtsp »            : pas d'ONVIF, seulement les chemins RTSP Hikvision + image fixe et réglages d'image ISAPI
//   mode « ptz »             : comme « rtsp », avec l'orientation, le zoom et les positions enregistrées (ISAPI)
// MOCK_PTZ=1 : service PTZ aussi en ONVIF. MOCK_IMAGE=<fichier> : cette image (relue à chaque demande) au lieu de la mire.
// GET /sim/ptz : ce que la caméra a reçu (mouvements, positions).
// Exemple : node tools/mock-camera.js 8090 8554 admin demo1234
// Puis : Vidéosurveillance → Ajouter une caméra → adresse 127.0.0.1:8090
// (mode « rtsp » : POST /api/cameras { "host": "127.0.0.1:8090", "rtspPort": 8554, ... })
//
// Pour vérifier la détection, le simulateur :
// - annonce des adresses en 192.168.1.64 (IP interne fictive) que la passerelle doit remplacer ;
// - a une horloge décalée de 2 h, que la passerelle doit compenser pour WS-Security ;
// - compte les essais de mot de passe refusés (affichés dans la console).
// Vidéo : flux principal 640 × 352 et secondaire 320 × 176, 10 images/s, RTP sur la connexion RTSP (TCP entrelacé),
// produits par tools/mire-video.js (H.264 sans compression : prévoir quelques Mbit/s, réservé aux essais).

'use strict';
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const zlib = require('zlib');
const { scene, toYuv, H264Encoder, rtpPackets } = require('./mire-video');

const httpPort = Number(process.argv[2]) || 8090;
const rtspPort = Number(process.argv[3]) || 8554;
const user = process.argv[4] || 'admin';
const password = process.argv[5] ?? 'demo1234';
const mode = process.argv[6] || 'onvif';
const hik = mode === 'rtsp' || mode === 'ptz';
const PTZ_ONVIF = process.env.MOCK_PTZ === '1';
const PTZ = { pan: 0, tilt: 0, zoom: 0, ordres: [], allee: null, presets: new Map([['1', 'Portail']]) };
const ISAPI_IMAGE = {
  color: '<Color version="2.0"><brightnessLevel>50</brightnessLevel><contrastLevel>50</contrastLevel><saturationLevel>50</saturationLevel></Color>',
  sharpness: '<Sharpness version="2.0"><SharpnessLevel>50</SharpnessLevel></Sharpness>',
  IrcutFilter: '<IrcutFilter version="2.0"><IrcutFilterType>auto</IrcutFilterType><nightToDayFilterLevel>4</nightToDayFilterLevel></IrcutFilter>'
};
const ordre = (pan, tilt, zoom) => {
  Object.assign(PTZ, { pan, tilt, zoom });
  PTZ.ordres.push([pan, tilt, zoom]);
  if (PTZ.ordres.length > 200) PTZ.ordres.shift();
  console.log(`  PTZ ${pan} ${tilt} ${zoom}`);
};
const realm = hik ? 'IP Camera(SIM01)' : 'Camera simulee'; // en mode rtsp, comme une Hikvision sans ONVIF
const bindHost = process.env.MOCK_HOST || undefined; // ex. 127.0.0.1 pour n'écouter que sur ce PC
const SKEW_MS = -2 * 3600000; // horloge de la caméra en retard de 2 h
const INTERNAL = '192.168.1.64';
const FPS = 10;
let refused = 0;

const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const refuse = (why) => { refused += 1; console.log(`  essai refusé n° ${refused} (${why})`); };

// ---------- Authentification Digest (HTTP et RTSP) ----------
const nonces = new Set();
function newNonce() { const n = crypto.randomBytes(8).toString('hex'); nonces.add(n); return n; }
// pool : nonces acceptés (en RTSP, ceux de la connexion seulement, comme une Hikvision)
function digestOk(header, method, pool = nonces) {
  if (!header || !header.startsWith('Digest ')) return false;
  const p = {};
  header.replace(/(\w+)=("([^"]*)"|[^,\s]+)/g, (_, k, v, q) => { p[k] = q !== undefined ? q : v; });
  if (!pool.has(p.nonce)) { refuse(`nonce inconnu ${method}`); return false; }
  const ha1 = md5(`${p.username}:${realm}:${password}`);
  const ha2 = md5(`${method}:${p.uri}`);
  const expected = p.qop ? md5(`${ha1}:${p.nonce}:${p.nc}:${p.cnonce}:${p.qop}:${ha2}`) : md5(`${ha1}:${p.nonce}:${ha2}`);
  const ok = p.username === user && p.response === expected;
  if (!ok) refuse(`digest ${method}`);
  return ok;
}
const httpChallenge = () => `Digest realm="${realm}", qop="auth", nonce="${newNonce()}", algorithm=MD5`;

// ---------- WS-Security (UsernameToken PasswordDigest) ----------
function wsseOk(body) {
  const get = (n) => (body.match(new RegExp(`<(?:[\\w-]+:)?${n}[^>]*>([^<]*)</`)) || [])[1];
  const u = get('Username'), digest = get('Password'), nonce = get('Nonce'), created = get('Created');
  if (!u || !digest || !nonce || !created) { refuse('WS-Security absent'); return false; }
  const camNow = Date.now() + SKEW_MS;
  if (Math.abs(Date.parse(created) - camNow) > 5 * 60000) { refuse('horodatage WS-Security hors délai'); return false; }
  const expected = crypto.createHash('sha1').update(Buffer.concat([Buffer.from(nonce, 'base64'), Buffer.from(created), Buffer.from(password)])).digest('base64');
  const ok = u === user && digest === expected;
  if (!ok) refuse('WS-Security');
  return ok;
}

// ---------- Image fixe (PNG généré : mire, barre qui se déplace, heure en 7 segments) ----------
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function frame() {
  const W = 640, H = 360, px = scene(W, H, Date.now() + SKEW_MS);
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let j = 0; j < H; j++) { raw[j * (W * 3 + 1)] = 0; Buffer.from(px.buffer, j * W * 3, W * 3).copy(raw, j * (W * 3 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- ONVIF ----------
const PROFILES = [
  { token: 'Profile_1', name: 'mainStream', path: '/Streaming/Channels/101', w: 640, h: 352 },
  { token: 'Profile_2', name: 'subStream', path: '/Streaming/Channels/102', w: 320, h: 176 }
];
const envelope = (body) => '<?xml version="1.0" encoding="UTF-8"?><env:Envelope xmlns:env="http://www.w3.org/2003/05/soap-envelope" ' +
  'xmlns:tds="http://www.onvif.org/ver10/device/wsdl" xmlns:trt="http://www.onvif.org/ver10/media/wsdl" xmlns:tt="http://www.onvif.org/ver10/schema" ' +
  `xmlns:ter="http://www.onvif.org/ver10/error" xmlns:timg="http://www.onvif.org/ver20/imaging/wsdl"><env:Body>${body}</env:Body></env:Envelope>`;
const fault = (code, text) => envelope(`<env:Fault><env:Code><env:Value>env:Sender</env:Value><env:Subcode><env:Value>${code}</env:Value></env:Subcode></env:Code><env:Reason><env:Text xml:lang="en">${text}</env:Text></env:Reason></env:Fault>`);

// Sorties relais simulées : un contact maintenu (Bistable) et une impulsion de 5 s (Monostable, gâche)
const RELAYS = [{ token: 'AlarmOut_1', mode: 'Bistable', delay: 'PT0S', idle: 'closed', active: false },
  { token: 'AlarmOut_2', mode: 'Monostable', delay: 'PT5S', idle: 'open', active: false, timer: null }];

// Réglages d'image (service Imaging) : gardés tant que le simulateur tourne
const IMAGE = { Brightness: '50', ColorSaturation: '50', Contrast: '50', IrCutFilter: 'AUTO', Sharpness: '7' };

function onvifAnswer(action, body) {
  const camNow = new Date(Date.now() + SKEW_MS);
  switch (action) {
    case 'GetSystemDateAndTime':
      return `<tds:GetSystemDateAndTimeResponse><tds:SystemDateAndTime><tt:DateTimeType>Manual</tt:DateTimeType><tt:UTCDateTime>` +
        `<tt:Time><tt:Hour>${camNow.getUTCHours()}</tt:Hour><tt:Minute>${camNow.getUTCMinutes()}</tt:Minute><tt:Second>${camNow.getUTCSeconds()}</tt:Second></tt:Time>` +
        `<tt:Date><tt:Year>${camNow.getUTCFullYear()}</tt:Year><tt:Month>${camNow.getUTCMonth() + 1}</tt:Month><tt:Day>${camNow.getUTCDate()}</tt:Day></tt:Date>` +
        '</tt:UTCDateTime></tds:SystemDateAndTime></tds:GetSystemDateAndTimeResponse>';
    case 'GetDeviceInformation':
      return '<tds:GetDeviceInformationResponse><tds:Manufacturer>Yaxaanaal</tds:Manufacturer><tds:Model>Caméra simulée CS-1</tds:Model>' +
        '<tds:FirmwareVersion>V1.0.0 build 261207</tds:FirmwareVersion><tds:SerialNumber>SIM-0001</tds:SerialNumber><tds:HardwareId>88</tds:HardwareId></tds:GetDeviceInformationResponse>';
    case 'GetCapabilities':
      return `<tds:GetCapabilitiesResponse><tds:Capabilities><tt:Device><tt:XAddr>http://${INTERNAL}:${httpPort}/onvif/device_service</tt:XAddr></tt:Device>` +
        `<tt:Imaging><tt:XAddr>http://${INTERNAL}:${httpPort}/onvif/Imaging</tt:XAddr></tt:Imaging>` +
        `<tt:Media><tt:XAddr>http://${INTERNAL}:${httpPort}/onvif/Media</tt:XAddr><tt:StreamingCapabilities><tt:RTP_TCP>true</tt:RTP_TCP></tt:StreamingCapabilities></tt:Media>` +
        (PTZ_ONVIF ? `<tt:PTZ><tt:XAddr>http://${INTERNAL}:${httpPort}/onvif/PTZ</tt:XAddr></tt:PTZ>` : '') +
        '</tds:Capabilities></tds:GetCapabilitiesResponse>';
    case 'GetProfiles':
      return '<trt:GetProfilesResponse>' + PROFILES.map((p) => `<trt:Profiles token="${p.token}" fixed="true"><tt:Name>${p.name}</tt:Name>` +
        '<tt:VideoSourceConfiguration token="VSC"><tt:Name>VideoSource</tt:Name><tt:SourceToken>VS_1</tt:SourceToken></tt:VideoSourceConfiguration>' +
        `<tt:VideoEncoderConfiguration token="VEC_${p.token}"><tt:Name>VideoEncoder</tt:Name><tt:Encoding>H264</tt:Encoding>` +
        `<tt:Resolution><tt:Width>${p.w}</tt:Width><tt:Height>${p.h}</tt:Height></tt:Resolution></tt:VideoEncoderConfiguration>` +
        (PTZ_ONVIF ? '<tt:PTZConfiguration token="PTZ_1"><tt:DefaultContinuousPanTiltVelocitySpace>x</tt:DefaultContinuousPanTiltVelocitySpace><tt:DefaultContinuousZoomVelocitySpace>x</tt:DefaultContinuousZoomVelocitySpace></tt:PTZConfiguration>' : '') + '</trt:Profiles>').join('') +
        '</trt:GetProfilesResponse>';
    case 'GetStreamUri': {
      const p = PROFILES.find((x) => body.includes(`>${x.token}<`)) || PROFILES[0];
      return `<trt:GetStreamUriResponse><trt:MediaUri><tt:Uri>rtsp://${INTERNAL}:${rtspPort}${p.path}?transportmode=unicast&amp;profile=${p.token}</tt:Uri>` +
        '<tt:InvalidAfterConnect>false</tt:InvalidAfterConnect></trt:MediaUri></trt:GetStreamUriResponse>';
    }
    case 'GetImagingSettings':
      return `<timg:GetImagingSettingsResponse><timg:ImagingSettings><tt:Brightness>${IMAGE.Brightness}</tt:Brightness>` +
        `<tt:ColorSaturation>${IMAGE.ColorSaturation}</tt:ColorSaturation><tt:Contrast>${IMAGE.Contrast}</tt:Contrast>` +
        `<tt:IrCutFilter>${IMAGE.IrCutFilter}</tt:IrCutFilter><tt:Sharpness>${IMAGE.Sharpness}</tt:Sharpness></timg:ImagingSettings></timg:GetImagingSettingsResponse>`;
    case 'GetOptions':
      return '<timg:GetOptionsResponse><timg:ImagingOptions>' + ['Brightness', 'ColorSaturation', 'Contrast'].map((n) => `<tt:${n}><tt:Min>0</tt:Min><tt:Max>100</tt:Max></tt:${n}>`).join('') +
        '<tt:IrCutFilterModes>ON</tt:IrCutFilterModes><tt:IrCutFilterModes>OFF</tt:IrCutFilterModes><tt:IrCutFilterModes>AUTO</tt:IrCutFilterModes>' +
        '<tt:Sharpness><tt:Min>0</tt:Min><tt:Max>15</tt:Max></tt:Sharpness></timg:ImagingOptions></timg:GetOptionsResponse>';
    case 'SetImagingSettings': {
      for (const k of Object.keys(IMAGE)) {
        const m = body.match(new RegExp(`<tt:${k}>([^<]*)</tt:${k}>`));
        if (m) IMAGE[k] = m[1];
      }
      console.log(`  réglages d'image : ${JSON.stringify(IMAGE)}`);
      return '<timg:SetImagingSettingsResponse/>';
    }
    case 'GetRelayOutputs':
      return '<tds:GetRelayOutputsResponse>' + RELAYS.map((r) => `<tds:RelayOutputs token="${r.token}"><tt:Properties><tt:Mode>${r.mode}</tt:Mode>` +
        `<tt:DelayTime>${r.delay}</tt:DelayTime><tt:IdleState>${r.idle}</tt:IdleState></tt:Properties></tds:RelayOutputs>`).join('') + '</tds:GetRelayOutputsResponse>';
    case 'SetRelayOutputState': {
      const r = RELAYS.find((x) => body.includes(`>${x.token}<`));
      const state = (body.match(/LogicalState>\s*(active|inactive)\s*</) || [])[1];
      if (!r || !state) return null;
      r.active = state === 'active';
      clearTimeout(r.timer);
      if (r.active && r.mode === 'Monostable') r.timer = setTimeout(() => { r.active = false; console.log(`  sortie ${r.token} retombée`); }, 5000);
      console.log(`  sortie ${r.token} ${r.active ? 'active' : 'inactive'}`);
      return '<tds:SetRelayOutputStateResponse/>';
    }
    case 'GetSnapshotUri':
      return `<trt:GetSnapshotUriResponse><trt:MediaUri><tt:Uri>http://${INTERNAL}:${httpPort}/onvif/snapshot?profile=Profile_1</tt:Uri></trt:MediaUri></trt:GetSnapshotUriResponse>`;
    default:
      return PTZ_ONVIF ? ptzOnvif(action, body) : null;
  }
}

function ptzOnvif(action, body) {
  const balise = (n) => (body.match(new RegExp(`<(?:[\\w-]+:)?${n}>([^<]*)<`)) || [])[1];
  if (action === 'ContinuousMove') {
    const n = (t, k) => Number((body.match(new RegExp(`<tt:${t}[^>]*\\b${k}="([^"]*)"`)) || [])[1] || 0);
    ordre(n('PanTilt', 'x'), n('PanTilt', 'y'), n('Zoom', 'x'));
    return '<tptz:ContinuousMoveResponse/>';
  }
  if (action === 'Stop') { ordre(0, 0, 0); return '<tptz:StopResponse/>'; }
  if (action === 'GetPresets') return `<tptz:GetPresetsResponse>${[...PTZ.presets].map(([k, v]) => `<tptz:Preset token="${k}"><tt:Name>${v}</tt:Name></tptz:Preset>`).join('')}</tptz:GetPresetsResponse>`;
  if (action === 'GotoPreset') { PTZ.allee = balise('PresetToken'); return '<tptz:GotoPresetResponse/>'; }
  if (action === 'SetPreset') {
    let k = 1;
    while (PTZ.presets.has(String(k))) k++;
    PTZ.presets.set(String(k), balise('PresetName'));
    return `<tptz:SetPresetResponse><tptz:PresetToken>${k}</tptz:PresetToken></tptz:SetPresetResponse>`;
  }
  if (action === 'RemovePreset') { PTZ.presets.delete(balise('PresetToken')); return '<tptz:RemovePresetResponse/>'; }
  return null;
}

// Hikvision : orientation (mode ptz) et réglages d'image
function isapi(req, res, path, body) {
  const xml = (code, s) => { res.writeHead(code, { 'Content-Type': 'application/xml' }); res.end(`<?xml version="1.0" encoding="UTF-8"?>${s}`); };
  const non = () => xml(403, '<ResponseStatus><statusCode>4</statusCode><subStatusCode>notSupport</subStatusCode></ResponseStatus>');
  const ok = () => xml(200, '<ResponseStatus><statusCode>1</statusCode><subStatusCode>ok</subStatusCode></ResponseStatus>');
  if (!digestOk(req.headers.authorization, req.method)) { res.writeHead(401, { 'WWW-Authenticate': httpChallenge() }); return res.end(); }
  const image = /^\/ISAPI\/Image\/channels\/1\/(color|sharpness|IrcutFilter)$/.exec(path);
  if (image) {
    if (req.method === 'PUT') { ISAPI_IMAGE[image[1]] = body.replace(/^<\?xml[^>]*>/, ''); console.log(`  image ${image[1]} : ${ISAPI_IMAGE[image[1]]}`); return ok(); }
    return xml(200, ISAPI_IMAGE[image[1]]);
  }
  if (mode !== 'ptz') return non();
  const base = '/ISAPI/PTZCtrl/channels/1';
  if (path === `${base}/capabilities`) return xml(200, '<PTZChanelCap><ContinuousPanTiltSpace/><ContinuousZoomSpace/><maxPresetNum>300</maxPresetNum></PTZChanelCap>');
  if (path === `${base}/continuous` && req.method === 'PUT') {
    const n = (k) => Number((body.match(new RegExp(`<${k}>(-?\\d+)</${k}>`)) || [])[1] || 0);
    ordre(n('pan'), n('tilt'), n('zoom'));
    return ok();
  }
  if (path === `${base}/presets`) {
    const un = (id) => `<PTZPreset><enabled>${PTZ.presets.has(String(id))}</enabled><id>${id}</id><presetName>${PTZ.presets.get(String(id)) || `Preset ${id}`}</presetName></PTZPreset>`;
    return xml(200, `<PTZPresetList>${Array.from({ length: 40 }, (_, i) => un(i + 1)).join('')}</PTZPresetList>`);
  }
  const m = new RegExp(`^${base}/presets/(\\d+)(/goto)?$`).exec(path);
  if (!m) return non();
  if (m[2]) { PTZ.allee = m[1]; return ok(); }
  if (req.method === 'DELETE') PTZ.presets.delete(m[1]);
  else PTZ.presets.set(m[1], (body.match(/<presetName>([^<]*)</) || [])[1] || `Position ${m[1]}`);
  return ok();
}

http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const xml = (code, s, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/soap+xml; charset=utf-8', ...extra }); res.end(s); };

    if (!hik && req.method === 'POST' && url.pathname.startsWith('/onvif/')) {
      const action = (body.match(/<(?:[\w-]+:)?Body[^>]*>\s*<(?:[\w-]+:)?(\w+)/) || [])[1];
      if (action !== 'GetSystemDateAndTime') {
        if (mode === 'digest' && !digestOk(req.headers.authorization, 'POST')) return xml(401, '', { 'WWW-Authenticate': httpChallenge() });
        if (mode === 'onvif' && !wsseOk(body)) return xml(400, fault('ter:NotAuthorized', 'Sender not Authorized'));
      }
      const answer = onvifAnswer(action, body);
      console.log(`  ONVIF ${action}`);
      return answer ? xml(200, envelope(answer)) : xml(400, fault('ter:ActionNotSupported', 'Action non prise en charge'));
    }
    // Mode rtsp : page d'accueil et défi d'authentification ISAPI d'une Hikvision (reconnue sans identifiants par la recherche)
    if (url.pathname === '/sim/ptz') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ...PTZ, presets: Object.fromEntries(PTZ.presets) })); }
    if (hik && req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html', Server: 'webserver' });
      return res.end('<!doctype html><html><head></head><body></body><script>document.location.href = "/doc/index.html";</script></html>');
    }
    if (hik && req.method === 'GET' && url.pathname === '/ISAPI/System/deviceInfo') {
      if (!digestOk(req.headers.authorization, 'GET')) { res.writeHead(401, { 'WWW-Authenticate': httpChallenge() }); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      return res.end('<?xml version="1.0" encoding="UTF-8"?><DeviceInfo><deviceName>IP CAMERA</deviceName><model>DS-SIM-01</model><serialNumber>SIM01</serialNumber><firmwareVersion>V5.7.0</firmwareVersion></DeviceInfo>');
    }
    const snapPath = hik ? '/ISAPI/Streaming/channels/101/picture' : '/onvif/snapshot';
    if (req.method === 'GET' && url.pathname === snapPath) {
      if (!digestOk(req.headers.authorization, 'GET')) { res.writeHead(401, { 'WWW-Authenticate': httpChallenge() }); return res.end(); }
      let img = null;
      if (process.env.MOCK_IMAGE) { try { img = require('fs').readFileSync(process.env.MOCK_IMAGE); } catch { /* mire */ } }
      const type = img && img[0] === 0xff ? 'image/jpeg' : 'image/png';
      img ||= frame();
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': img.length });
      return res.end(img);
    }
    if (hik && url.pathname.startsWith('/ISAPI/')) return isapi(req, res, url.pathname, body);
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h1>Page introuvable</h1>');
  });
}).listen(httpPort, bindHost, () => console.log(`Caméra simulée (mode ${mode}) : HTTP/ONVIF sur ${httpPort}, RTSP sur ${rtspPort}, utilisateur « ${user} »`));

// ---------- RTSP : OPTIONS, DESCRIBE, SETUP (TCP entrelacé), PLAY, TEARDOWN ----------
const profileFor = (uri) => {
  const path = String(uri).replace(/^rtsp:\/\/[^/]+/, '').split('?')[0];
  return PROFILES.find((x) => path === x.path || path.startsWith(`${x.path}/`));
};

net.createServer((sock) => {
  let buf = Buffer.alloc(0);
  const connNonces = new Set(); // défi RTSP valable seulement sur cette connexion (comportement Hikvision)
  let session = null; // { id, p, ch, ssrc, seq, ts0, n, enc, timer, key }
  const stop = () => { if (session && session.timer) { clearInterval(session.timer); session.timer = null; console.log(`  RTSP fin du flux ${session.p.path}`); } };
  sock.on('error', stop);
  sock.on('close', stop);

  const sendFrame = () => {
    const S = session;
    if (!S || !S.timer) return;
    if (sock.writableLength > 4e6) { S.key = true; return; } // client trop lent : on saute l'image, image clé ensuite
    const f = toYuv(scene(S.p.w, S.p.h, Date.now() + SKEW_MS), S.p.w, S.p.h);
    const { nals } = S.enc.encode(f, S.key || S.n % FPS === 0);
    S.key = false;
    const r = rtpPackets(nals, { seq: S.seq, ts: S.ts0 + S.n * (90000 / FPS), ssrc: S.ssrc });
    S.seq = r.seq; S.n += 1;
    sock.write(Buffer.concat(r.packets.flatMap((pkt) => {
      const h = Buffer.from([0x24, S.ch, 0, 0]); h.writeUInt16BE(pkt.length, 2);
      return [h, pkt];
    })));
  };

  const handle = (method, uri, h) => {
    const reply = (code, text, headers = {}, body = '') => sock.write([`RTSP/1.0 ${code} ${text}`, `CSeq: ${h.cseq || 1}`, 'Server: Simulateur Yaxaanaal',
      ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`), `Content-Length: ${Buffer.byteLength(body)}`, '', ''].join('\r\n') + body);
    const challenge = () => { const n = crypto.randomBytes(16).toString('hex'); connNonces.add(n); return reply(401, 'Unauthorized', { 'WWW-Authenticate': `Digest realm="${realm}", nonce="${n}", stale="FALSE"` }); };
    const sess = session ? { Session: session.id } : {};

    if (method === 'OPTIONS') return reply(200, 'OK', { Public: 'OPTIONS, DESCRIBE, SETUP, PLAY, TEARDOWN, GET_PARAMETER', ...sess });
    if (method === 'GET_PARAMETER' || method === 'SET_PARAMETER') return reply(200, 'OK', sess);
    if (method === 'TEARDOWN') { stop(); session = null; return reply(200, 'OK'); }
    if (!['DESCRIBE', 'SETUP', 'PLAY'].includes(method)) return reply(405, 'Method Not Allowed');
    if (!h.authorization) return challenge();
    if (!digestOk(h.authorization, method, connNonces)) return challenge();

    const p = profileFor(uri);
    if (method === 'DESCRIBE') {
      console.log(`  RTSP DESCRIBE ${p ? p.path : uri} → ${p ? 200 : 404}`);
      if (!p) return reply(404, 'Not Found');
      const enc = new H264Encoder(p.w, p.h, FPS);
      const sprop = `${enc.sps.toString('base64')},${enc.pps.toString('base64')}`;
      const sdp = `v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\ns=Simulateur\r\nt=0 0\r\nm=video 0 RTP/AVP 96\r\nc=IN IP4 0.0.0.0\r\n` +
        `a=rtpmap:96 H264/90000\r\na=fmtp:96 packetization-mode=1;profile-level-id=${enc.profileLevelId};sprop-parameter-sets=${sprop}\r\n` +
        `a=framerate:${FPS}\r\na=x-dimensions:${p.w},${p.h}\r\na=control:trackID=1\r\n`;
      return reply(200, 'OK', { 'Content-Type': 'application/sdp', 'Content-Base': `${String(uri).split('?')[0]}/` }, sdp);
    }
    if (method === 'SETUP') {
      if (!p) return reply(404, 'Not Found');
      const tr = h.transport || '';
      if (!/RTP\/AVP\/TCP/i.test(tr)) return reply(461, 'Unsupported Transport'); // le simulateur n'envoie que par TCP
      const ch = Number((tr.match(/interleaved=(\d+)/) || [])[1] || 0);
      stop();
      session = { id: crypto.randomBytes(6).toString('hex'), p, ch, ssrc: crypto.randomBytes(4).readUInt32BE(0), seq: crypto.randomInt(65536),
        ts0: crypto.randomBytes(4).readUInt32BE(0), n: 0, enc: null, timer: null, key: true };
      return reply(200, 'OK', { Transport: `RTP/AVP/TCP;unicast;interleaved=${ch}-${ch + 1};ssrc=${session.ssrc.toString(16).padStart(8, '0')}`, Session: `${session.id};timeout=60` });
    }
    // PLAY
    if (!session) return reply(454, 'Session Not Found');
    const S = session;
    const base = String(uri).split('?')[0].replace(/\/$/, '');
    reply(200, 'OK', { Session: S.id, Range: 'npt=0.000-', 'RTP-Info': `url=${base}/trackID=1;seq=${S.seq};rtptime=${S.ts0}` });
    if (!S.timer) {
      console.log(`  RTSP PLAY ${S.p.path} (${S.p.w} × ${S.p.h}, ${FPS} images/s)`);
      S.enc = new H264Encoder(S.p.w, S.p.h, FPS);
      S.timer = setInterval(sendFrame, 1000 / FPS);
      sendFrame();
    }
  };

  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length && buf[0] === 0x24) { // trame entrelacée envoyée par le client (rapports RTCP) : ignorée
        if (buf.length < 4 || buf.length < 4 + buf.readUInt16BE(2)) break;
        buf = buf.subarray(4 + buf.readUInt16BE(2));
        continue;
      }
      const i = buf.indexOf('\r\n\r\n');
      if (i < 0) break;
      const [line, ...hl] = buf.subarray(0, i).toString('latin1').split('\r\n');
      const h = {};
      hl.forEach((l) => { const k = l.indexOf(':'); if (k > 0) h[l.slice(0, k).trim().toLowerCase()] = l.slice(k + 1).trim(); });
      const len = Number(h['content-length']) || 0;
      if (buf.length < i + 4 + len) break;
      buf = buf.subarray(i + 4 + len);
      const [method, uri] = line.split(' ');
      handle(method, uri, h);
    }
  });
}).listen(rtspPort, bindHost);

// ---------- Recherche ONVIF (WS-Discovery) : répond aux sondes de la passerelle, en unicast, comme une vraie caméra ----------
// L'adresse annoncée est celle du PC sur le réseau local (variable MOCK_IP pour en imposer une autre).
if (!hik) {
  const dgram = require('dgram');
  const os = require('os');
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
  const ip = process.env.MOCK_IP || (lan[0] && lan[0].address) || '127.0.0.1';
  const wsd = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  wsd.on('error', (e) => console.log(`  WS-Discovery indisponible : ${e.message}`));
  wsd.on('message', (msg, r) => {
    // Simulateur : ne répond qu'aux sondes venant de ce PC (pas aux autres logiciels du réseau)
    if (!lan.some((i) => i.address === r.address) && r.address !== '127.0.0.1') return;
    const s = msg.toString();
    if (!/<(?:\w+:)?Probe[\s>]/.test(s) || /ProbeMatch/.test(s)) return;
    const types = (s.match(/<(?:\w+:)?Types[^>]*>([^<]*)</) || [])[1] || '';
    if (types && !/NetworkVideoTransmitter|Device/.test(types)) return;
    const relates = (s.match(/<(?:\w+:)?MessageID[^>]*>([^<]*)</) || [])[1] || '';
    const reply = `<?xml version="1.0" encoding="UTF-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://www.w3.org/2003/05/soap-envelope" xmlns:wsa="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:dn="http://www.onvif.org/ver10/network/wsdl" xmlns:tds="http://www.onvif.org/ver10/device/wsdl">` +
      `<SOAP-ENV:Header><wsa:MessageID>uuid:${crypto.randomUUID()}</wsa:MessageID><wsa:RelatesTo>${relates}</wsa:RelatesTo><wsa:To>http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</wsa:To>` +
      '<wsa:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/ProbeMatches</wsa:Action></SOAP-ENV:Header><SOAP-ENV:Body><d:ProbeMatches><d:ProbeMatch>' +
      '<wsa:EndpointReference><wsa:Address>urn:uuid:5f5a69c2-e0ae-504f-829b-00000000cs01</wsa:Address></wsa:EndpointReference><d:Types>dn:NetworkVideoTransmitter tds:Device</d:Types>' +
      '<d:Scopes>onvif://www.onvif.org/type/video_encoder onvif://www.onvif.org/Profile/Streaming onvif://www.onvif.org/name/Yaxaanaal%20CS-1 onvif://www.onvif.org/hardware/CS-1 onvif://www.onvif.org/location/city/Dakar</d:Scopes>' +
      `<d:XAddrs>http://${ip}:${httpPort}/onvif/device_service</d:XAddrs><d:MetadataVersion>1</d:MetadataVersion></d:ProbeMatch></d:ProbeMatches></SOAP-ENV:Body></SOAP-ENV:Envelope>`;
    wsd.send(reply, r.port, r.address);
    console.log(`  WS-Discovery : réponse à ${r.address}`);
  });
  wsd.bind(3702, () => {
    for (const i of lan) { try { wsd.addMembership('239.255.255.250', i.address); } catch {} }
    console.log(`  WS-Discovery : annonce http://${ip}:${httpPort}/onvif/device_service`);
  });
}
