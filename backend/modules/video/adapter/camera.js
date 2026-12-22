// Caméras IP toutes marques : détection automatique à partir de l'adresse IP, de l'identifiant et du mot de passe.
//
// 1. ONVIF (Profile S), pris en charge par la quasi-totalité des caméras IP (Hikvision, Dahua, Uniview, Axis,
//    Hanwha, Reolink, TP-Link, Imou, Ezviz…) : marque, modèle, firmware, flux RTSP et image fixe (snapshot).
//    Ports essayés : celui indiqué, puis 80, 8000, 8080, 2020, 8899, 5000, 10080, 888.
// 2. Repli RTSP (port 554) si ONVIF est absent ou refusé : essai des chemins connus des grandes marques.
//
// Aucune dépendance : fetch (HTTP/SOAP), net (RTSP), crypto (WS-Security, Digest MD5/SHA-256).
//
// Prudence avec les mots de passe : beaucoup de caméras bloquent le compte après 5 à 7 essais erronés
// (Hikvision : 30 min). La détection s'arrête donc au premier refus de chaque protocole (3 essais refusés
// au plus en tout), et l'aperçu est suspendu 5 min après un refus.

'use strict';
const crypto = require('crypto');
const net = require('net');
const { AsyncLocalStorage } = require('async_hooks');
const { outsideLanHint } = require('../../../core/reseau');

const hash = (algo, s) => crypto.createHash(algo).update(s).digest('hex');
const md5 = (s) => hash('md5', s);
const sha256 = (s) => hash('sha256', s);

const ONVIF_PORTS = [80, 8000, 8080, 2020, 8899, 5000, 10080, 888];
const ONVIF_PATH = '/onvif/device_service';
const RTSP_PORT = 554;
const AUTH_PAUSE_MS = 5 * 60000;

// Chemins RTSP connus (flux principal, flux secondaire) et image fixe HTTP éventuelle, par famille de marques.
const RTSP_CANDIDATES = [
  { brand: 'Hikvision / Ezviz / HiLook', main: '/Streaming/Channels/101', sub: '/Streaming/Channels/102', snapshot: '/ISAPI/Streaming/channels/101/picture', maker: /hikvision|ezviz|hilook/i },
  { brand: 'Dahua / Imou / Amcrest', main: '/cam/realmonitor?channel=1&subtype=0', sub: '/cam/realmonitor?channel=1&subtype=1', snapshot: '/cgi-bin/snapshot.cgi?channel=1', maker: /dahua|imou|amcrest|lorex/i },
  { brand: 'Uniview', main: '/media/video1', sub: '/media/video2', maker: /uniview|unv/i },
  { brand: 'Reolink', main: '/h264Preview_01_main', sub: '/h264Preview_01_sub', maker: /reolink/i },
  { brand: 'Reolink', main: '/Preview_01_main', sub: '/Preview_01_sub', maker: /reolink/i },
  { brand: 'TP-Link Tapo / VIGI', main: '/stream1', sub: '/stream2', maker: /tp-?link|tapo|vigi/i },
  { brand: 'Axis', main: '/axis-media/media.amp', snapshot: '/axis-cgi/jpg/image.cgi', maker: /axis/i },
  { brand: 'Hanwha Wisenet', main: '/profile2/media.smp', sub: '/profile3/media.smp', maker: /hanwha|samsung|wisenet/i },
  { brand: 'Foscam', main: '/videoMain', sub: '/videoSub', maker: /foscam/i },
  { brand: 'Hikvision (ancien firmware)', main: '/h264/ch1/main/av_stream', sub: '/h264/ch1/sub/av_stream', maker: /hikvision/i },
  { brand: 'générique', main: '/live/ch00_0', sub: '/live/ch00_1' },
  { brand: 'générique', main: '/onvif1', sub: '/onvif2' },
  { brand: 'générique', main: '/live' }
];

// ---------- Caméra jointe par un boîtier de site ----------
// route(hôte, port) → { host, port } à joindre à la place (port local relié par le boîtier). Seules les deux connexions
// (HTTP et RTSP) la consultent ; adresses enregistrées, requêtes et authentification restent celles de la caméra.
const route = new AsyncLocalStorage();
const through = (r, fn) => (r ? route.run(r, fn) : fn());

// ---------- Utilitaires ----------
function netReason(e) {
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'délai dépassé';
  const code = e?.cause?.code || e?.cause?.errors?.[0]?.code || e?.code;
  return { ECONNREFUSED: 'connexion refusée', EHOSTUNREACH: 'hôte injoignable', ENETUNREACH: 'réseau injoignable',
    ETIMEDOUT: 'délai dépassé', ECONNRESET: 'connexion interrompue', ENOTFOUND: 'adresse introuvable' }[code] || code || e?.message || 'erreur inconnue';
}
const NET_DOWN = new Set(['ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'ENOTFOUND']);

// « 10.10.130.20 », « 10.10.130.20:8000 », « http://10.10.130.20/ », « rtsp://admin:x@10.10.130.20:554/... »
function parseAddress(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  let scheme = null;
  const m = s.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (m) { scheme = m[1].toLowerCase(); s = s.slice(m[0].length); }
  s = s.split(/[/?#]/)[0].replace(/^[^@]*@/, ''); // identifiants éventuellement collés dans l'adresse : ignorés
  const hp = s.match(/^([a-z0-9.-]+)(?::(\d{1,5}))?$/i);
  if (!hp) return null;
  const port = hp[2] ? Number(hp[2]) : null;
  if (port !== null && (port < 1 || port > 65535)) return null;
  return { host: hp[1], port, scheme };
}

// Remplace l'adresse renvoyée par la caméra (souvent son IP interne) par celle utilisée pour la joindre
function onHost(uri, host) {
  try { const u = new URL(uri); u.hostname = host; return u.toString(); } catch { return uri; }
}

function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

// ---------- XML (lecture tolérante, sans tenir compte des préfixes d'espace de noms) ----------
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const xesc = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
function elements(xml, name) {
  const re = new RegExp(`<(?:[\\w.-]+:)?${name}(\\s[^>]*)?(?:/>|>([\\s\\S]*?)</(?:[\\w.-]+:)?${name}>)`, 'g');
  const out = [];
  let m;
  while ((m = re.exec(xml)) !== null) out.push({ attrs: m[1] || '', body: m[2] || '' });
  return out;
}
function text(xml, name) {
  const e = elements(xml, name)[0];
  return e ? unxml(e.body.replace(/<[^>]+>/g, '').trim()) || null : null;
}
// Durée xs:duration (PT5S, PT1M30S, PT0.5S) → secondes
function isoSeconds(d) {
  const m = String(d || '').match(/^P(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  return m ? Math.round(((Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0)) * 10) / 10 : 0;
}
function attr(attrs, name) {
  const m = attrs.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? unxml(m[1]) : null;
}

// ---------- Authentification HTTP / RTSP (Basic ou Digest MD5 / SHA-256) ----------
function parseChallenge(header) {
  if (!header) return null;
  const starts = [...header.matchAll(/Digest\s/gi)].map((m) => m.index);
  if (starts.length) {
    let part = header.slice(starts[0] + 7, starts[1] ?? undefined);
    const basic = part.search(/,?\s*Basic\s+realm/i);
    if (basic >= 0) part = part.slice(0, basic);
    const p = { scheme: 'Digest' };
    part.replace(/(\w+)\s*=\s*("([^"]*)"|[^,\s]+)/g, (_, k, v, q) => { p[k.toLowerCase()] = q !== undefined ? q : v; });
    return p.nonce ? p : null;
  }
  return /Basic/i.test(header) ? { scheme: 'Basic' } : null;
}

function authHeader(ch, { method, uri, username, password }) {
  if (ch.scheme === 'Basic') return 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
  const algo = (ch.algorithm || 'MD5').toUpperCase();
  const H = algo.startsWith('SHA-256') ? sha256 : md5;
  const cnonce = crypto.randomBytes(8).toString('hex');
  const nc = '00000001';
  let ha1 = H(`${username}:${ch.realm}:${password}`);
  if (algo.endsWith('-SESS')) ha1 = H(`${ha1}:${ch.nonce}:${cnonce}`);
  const ha2 = H(`${method}:${uri}`);
  const qop = ch.qop && ch.qop.split(',').map((s) => s.trim().toLowerCase()).includes('auth') ? 'auth' : null;
  const response = qop ? H(`${ha1}:${ch.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : H(`${ha1}:${ch.nonce}:${ha2}`);
  const q = (s) => String(s ?? '').replace(/(["\\])/g, '\\$1');
  let h = `Digest username="${q(username)}", realm="${q(ch.realm)}", nonce="${q(ch.nonce)}", uri="${uri}", response="${response}"`;
  if (ch.algorithm) h += `, algorithm=${ch.algorithm}`;
  if (ch.opaque !== undefined) h += `, opaque="${q(ch.opaque)}"`;
  if (qop) h += `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"`;
  return h;
}

// Requête HTTP ; sur 401, une seule nouvelle tentative avec les identifiants (jamais de boucle d'essais)
async function httpRequest(url, { method = 'GET', headers = {}, body, creds = null, timeoutMs = 5000 } = {}) {
  const once = async (extra) => {
    try {
      let target = url, close = null;
      const via = route.getStore();
      if (via) {
        const u = new URL(url);
        const t = await via(u.hostname, Number(u.port) || (u.protocol === 'https:' ? 443 : 80));
        u.hostname = t.host; u.port = t.port;
        target = u.toString(); close = { connection: 'close' };
      }
      const res = await fetch(target, { method, headers: { ...headers, ...extra, ...close }, body, signal: AbortSignal.timeout(timeoutMs) });
      return { status: res.status, headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()) };
    } catch (e) {
      throw Object.assign(new Error(netReason(e)), { code: e?.cause?.code || e?.name, network: true });
    }
  };
  let r = await once({});
  if (r.status === 401 && creds) {
    const ch = parseChallenge(r.headers.get('www-authenticate'));
    if (ch) {
      const u = new URL(url);
      r = await once({ Authorization: authHeader(ch, { method, uri: u.pathname + u.search, ...creds }) });
    }
  }
  return r;
}

async function fetchImage(url, creds, timeoutMs = 8000) {
  const r = await httpRequest(url, { creds, timeoutMs });
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Identifiant ou mot de passe refusé par la caméra'), { notAuthorized: true });
  if (r.status !== 200) throw new Error(`La caméra a répondu HTTP ${r.status} pour l'image fixe`);
  const type = imageType(r.buffer);
  if (!type) throw new Error("La caméra n'a pas renvoyé d'image JPEG ou PNG");
  return { type, buffer: r.buffer };
}

// ---------- RTSP (juste ce qu'il faut pour vérifier un flux : OPTIONS et DESCRIBE) ----------
async function rtspConnect({ host, port, timeoutMs = 4000 }) {
  const via = route.getStore();
  const to = via ? await via(host, port).catch((e) => { throw Object.assign(new Error(netReason(e)), { code: e.code }); }) : { host, port };
  return new Promise((resolve, reject) => {
    const sock = net.connect(to);
    const timer = setTimeout(() => { sock.destroy(); reject(Object.assign(new Error('délai dépassé'), { code: 'ETIMEDOUT' })); }, timeoutMs);
    sock.once('connect', () => { clearTimeout(timer); sock.removeAllListeners('error'); sock.on('error', () => {}); resolve(sock); });
    sock.once('error', (e) => { clearTimeout(timer); reject(Object.assign(new Error(netReason(e)), { code: e.code })); });
  });
}
// Une requête et sa réponse sur une connexion déjà ouverte (qui reste ouverte pour la suivante)
function rtspExchange(sock, { method, url, headers = {}, cseq = 1, timeoutMs = 4000 }) {
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    let done = false;
    const finish = (err, val) => {
      if (done) return;
      done = true; clearTimeout(timer);
      sock.off('data', onData); sock.off('error', onError); sock.off('close', onClose);
      if (err) reject(err); else resolve(val);
    };
    const timer = setTimeout(() => finish(Object.assign(new Error('délai dépassé'), { code: 'ETIMEDOUT' })), timeoutMs);
    const onData = (d) => {
      buf = Buffer.concat([buf, d]);
      const s = buf.toString('latin1');
      const end = s.indexOf('\r\n\r\n');
      if (end < 0) return;
      const [statusLine, ...lines] = s.slice(0, end).split('\r\n');
      const m = statusLine.match(/^RTSP\/\d\.\d\s+(\d{3})/);
      if (!m) return finish(new Error('le port ne répond pas en RTSP'));
      const h = {};
      for (const l of lines) {
        const i = l.indexOf(':');
        if (i > 0) { const k = l.slice(0, i).trim().toLowerCase(); const v = l.slice(i + 1).trim(); h[k] = h[k] ? `${h[k]}, ${v}` : v; }
      }
      const len = Number(h['content-length'] || 0);
      if (buf.length < end + 4 + len) return;
      finish(null, { status: Number(m[1]), headers: h, body: buf.subarray(end + 4, end + 4 + len).toString('utf8') });
    };
    let sent = false; // la requête est-elle partie ? (une réponse d'authentification partie a pu être jugée)
    const onError = (e) => finish(Object.assign(new Error(netReason(e)), { code: e.code, sent }));
    const onClose = () => finish(Object.assign(new Error('connexion fermée par la caméra'), { code: 'ECLOSED', sent }));
    sock.on('data', onData); sock.on('error', onError); sock.on('close', onClose);
    if (sock.destroyed || !sock.writable) return onClose();
    sent = true;
    sock.write([`${method} ${url} RTSP/1.0`, `CSeq: ${cseq}`, 'User-Agent: Yaxaanaal',
      ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`), '', ''].join('\r\n'));
  });
}
async function rtspRequest({ host, port, method, url, headers = {}, timeoutMs = 4000 }) {
  const sock = await rtspConnect({ host, port, timeoutMs });
  try { return await rtspExchange(sock, { method, url, headers, timeoutMs }); } finally { sock.destroy(); }
}

function sdpInfo(sdp) {
  const m = sdp.match(/a=rtpmap:\d+\s+([A-Za-z0-9-]+)\/90000/);
  let encoding = m ? m[1].toUpperCase() : null;
  if (encoding === 'HEVC') encoding = 'H265';
  if (encoding === 'MP4V-ES') encoding = 'MPEG4';
  const d = sdp.match(/a=x-dimensions:\s*(\d+)\s*,\s*(\d+)/) || sdp.match(/a=framesize:\d+\s+(\d+)-(\d+)/);
  return { encoding, width: d ? Number(d[1]) : null, height: d ? Number(d[2]) : null };
}

// 'ok' | 'notfound' | 'denied' ; lève une erreur réseau si le port RTSP ne répond pas.
// Le défi Digest est relevé sur la connexion même qui l'a donné, comme le font VLC ou go2rtc : les Hikvision donnent un nonce
// par connexion et refusent une réponse arrivée sur une autre connexion (ce qui ressemblait à un mauvais mot de passe).
async function rtspDescribe({ host, port, path, username, password, timeoutMs = 4000 }) {
  const url = `rtsp://${host}:${port}${path}`;
  const ask = { method: 'DESCRIBE', url, timeoutMs };
  const accept = { Accept: 'application/sdp' };
  const withAuth = (ch) => ({ ...accept, Authorization: authHeader(ch, { method: 'DESCRIBE', uri: url, username, password }) });
  let sock = await rtspConnect({ host, port, timeoutMs });
  try {
    let r = await rtspExchange(sock, { ...ask, headers: accept, cseq: 1 });
    if (r.status === 401) {
      const ch = parseChallenge(r.headers['www-authenticate']);
      if (!ch) return { status: 'denied' };
      try {
        r = await rtspExchange(sock, { ...ask, headers: withAuth(ch), cseq: 2 });
      } catch (e) {
        // Repli seulement si la réponse n'est jamais partie (connexion déjà fermée après le défi) : jamais deux essais jugés
        if (e.sent) e.authSent = true; // identifiants partis : l'appelant n'essaie pas d'autre chemin
        if (e.sent || !['ECLOSED', 'ECONNRESET', 'EPIPE'].includes(e.code)) throw e;
        // La caméra a fermé la connexion après le défi : nouvelle connexion, nouveau défi, réponse sur celle-ci
        sock.destroy();
        sock = await rtspConnect({ host, port, timeoutMs });
        r = await rtspExchange(sock, { ...ask, headers: accept, cseq: 1 });
        if (r.status === 401) {
          const ch2 = parseChallenge(r.headers['www-authenticate']);
          if (!ch2) return { status: 'denied' };
          r = await rtspExchange(sock, { ...ask, headers: withAuth(ch2), cseq: 2 }).catch((e2) => { if (e2.sent) e2.authSent = true; throw e2; });
        }
      }
    }
    if (r.status === 200) return { status: 'ok', url, ...sdpInfo(r.body) };
    if (r.status === 401 || r.status === 403) return { status: 'denied' };
    return { status: 'notfound', code: r.status };
  } finally { sock.destroy(); }
}

// ---------- ONVIF (SOAP 1.2 + WS-Security UsernameToken, HTTP Digest en complément) ----------
const NS = 'xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:tds="http://www.onvif.org/ver10/device/wsdl" ' +
  'xmlns:trt="http://www.onvif.org/ver10/media/wsdl" xmlns:tt="http://www.onvif.org/ver10/schema"';
const WSSE = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd';
const WSU = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd';
const PWD_DIGEST = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest';
const B64 = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary';

class OnvifClient {
  constructor({ host, port, username = '', password = '', timeoutMs = 5000 }) {
    Object.assign(this, { host, port, username, password, timeoutMs });
    this.offset = 0; // écart d'horloge caméra − passerelle (ms) : WS-Security refuse un horodatage trop décalé
  }

  security() {
    const nonce = crypto.randomBytes(16);
    const created = new Date(Date.now() + this.offset).toISOString();
    const digest = crypto.createHash('sha1').update(Buffer.concat([nonce, Buffer.from(created), Buffer.from(this.password)])).digest('base64');
    return `<s:Header><wsse:Security s:mustUnderstand="1" xmlns:wsse="${WSSE}" xmlns:wsu="${WSU}"><wsse:UsernameToken>` +
      `<wsse:Username>${xesc(this.username)}</wsse:Username><wsse:Password Type="${PWD_DIGEST}">${digest}</wsse:Password>` +
      `<wsse:Nonce EncodingType="${B64}">${nonce.toString('base64')}</wsse:Nonce><wsu:Created>${created}</wsu:Created>` +
      '</wsse:UsernameToken></wsse:Security></s:Header>';
  }

  async call(path, body, { auth = true } = {}) {
    const envelope = `<?xml version="1.0" encoding="UTF-8"?><s:Envelope ${NS}>${auth ? this.security() : ''}<s:Body>${body}</s:Body></s:Envelope>`;
    const r = await httpRequest(`http://${this.host}:${this.port}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' }, body: envelope,
      creds: auth ? { username: this.username, password: this.password } : null, timeoutMs: this.timeoutMs
    });
    const xml = r.buffer.toString('utf8');
    const fault = /<(?:[\w.-]+:)?Fault[\s>]/.test(xml);
    const soapDenied = fault && /NotAuthori[sz]ed|Unauthori[sz]ed|not authori[sz]ed|authority/i.test(xml);
    if (r.status === 401 || r.status === 403 || soapDenied) {
      // « onvifLike » : réponse qui ressemble bien à un service ONVIF protégé (et non à un autre serveur qui refuse tout)
      const onvifLike = soapDenied || (r.status === 401 && Boolean(parseChallenge(r.headers.get('www-authenticate'))));
      throw Object.assign(new Error('Identifiant ou mot de passe refusé (ONVIF)'), { notAuthorized: true, onvifLike });
    }
    if (fault) {
      const reason = text(xml, 'Text') || text(xml, 'faultstring');
      throw new Error(`Erreur ONVIF${reason ? ` : ${reason}` : ` (HTTP ${r.status})`}`);
    }
    if (r.status >= 400 || !/Envelope/.test(xml)) throw new Error(`Réponse ONVIF inattendue (HTTP ${r.status})`);
    return xml;
  }

  // Sans authentification (exigé par la norme) : sert à repérer le port ONVIF et à caler l'horloge
  async syncClock() {
    const xml = await this.call(ONVIF_PATH, '<tds:GetSystemDateAndTime/>', { auth: false });
    const utc = elements(xml, 'UTCDateTime')[0];
    if (utc) {
      const n = (k) => Number(text(utc.body, k));
      const t = Date.UTC(n('Year'), n('Month') - 1, n('Day'), n('Hour'), n('Minute'), n('Second'));
      if (Number.isFinite(t)) this.offset = t - Date.now();
    }
  }

  // Sorties relais (« alarm out ») : GetRelayOutputs / SetRelayOutputState du service Device (ONVIF Profile S).
  // La norme ne permet pas de relire l'état d'une sortie : la passerelle garde celui de sa dernière commande.
  async relayOutputs() {
    const xml = await this.call(ONVIF_PATH, '<tds:GetRelayOutputs/>');
    return elements(xml, 'RelayOutputs').map((r) => {
      const props = (elements(r.body, 'Properties')[0] || r).body;
      return { token: attr(r.attrs, 'token'), mode: text(props, 'Mode') === 'Monostable' ? 'Monostable' : 'Bistable',
        delay: isoSeconds(text(props, 'DelayTime')), idle: text(props, 'IdleState') === 'open' ? 'open' : 'closed' };
    }).filter((r) => r.token);
  }
  setRelayState(token, active) {
    return this.call(ONVIF_PATH, `<tds:SetRelayOutputState><tds:RelayOutputToken>${xesc(token)}</tds:RelayOutputToken>` +
      `<tds:LogicalState>${active ? 'active' : 'inactive'}</tds:LogicalState></tds:SetRelayOutputState>`);
  }

  async deviceInformation() {
    const xml = await this.call(ONVIF_PATH, '<tds:GetDeviceInformation/>');
    return { manufacturer: text(xml, 'Manufacturer'), model: text(xml, 'Model'), firmware: text(xml, 'FirmwareVersion'), serial: text(xml, 'SerialNumber') };
  }

  async mediaPath() {
    const pathOf = (x) => { try { const u = new URL(x); return u.pathname + u.search; } catch { return null; } };
    try {
      const xml = await this.call(ONVIF_PATH, '<tds:GetCapabilities><tds:Category>All</tds:Category></tds:GetCapabilities>');
      const media = elements(xml, 'Media')[0];
      const p = media && pathOf(text(media.body, 'XAddr'));
      if (p) return p;
    } catch (e) { if (e.notAuthorized) throw e; }
    try {
      const xml = await this.call(ONVIF_PATH, '<tds:GetServices><tds:IncludeCapability>false</tds:IncludeCapability></tds:GetServices>');
      for (const s of elements(xml, 'Service')) {
        if (/ver10\/media\/wsdl/.test(text(s.body, 'Namespace') || '')) { const p = pathOf(text(s.body, 'XAddr')); if (p) return p; }
      }
    } catch (e) { if (e.notAuthorized) throw e; }
    return '/onvif/Media';
  }

  async profiles(media) {
    const xml = await this.call(media, '<trt:GetProfiles/>');
    const list = elements(xml, 'Profiles').map((p) => {
      const vec = elements(p.body, 'VideoEncoderConfiguration')[0];
      const res = vec && elements(vec.body, 'Resolution')[0];
      return {
        token: attr(p.attrs, 'token'), name: text(p.body, 'Name'), encoding: vec ? text(vec.body, 'Encoding') : null,
        width: res ? Number(text(res.body, 'Width')) || null : null, height: res ? Number(text(res.body, 'Height')) || null : null
      };
    }).filter((p) => p.token);
    const video = list.filter((p) => p.encoding);
    return video.length ? video : list;
  }

  async streamUri(media, token) {
    const xml = await this.call(media, '<trt:GetStreamUri><trt:StreamSetup><tt:Stream>RTP-Unicast</tt:Stream>' +
      `<tt:Transport><tt:Protocol>RTSP</tt:Protocol></tt:Transport></trt:StreamSetup><trt:ProfileToken>${xesc(token)}</trt:ProfileToken></trt:GetStreamUri>`);
    return text(xml, 'Uri');
  }

  async snapshotUri(media, token) {
    const xml = await this.call(media, `<trt:GetSnapshotUri><trt:ProfileToken>${xesc(token)}</trt:ProfileToken></trt:GetSnapshotUri>`);
    return text(xml, 'Uri');
  }
}

const image = require('./image')({ elements, text, attr, xesc });
const commandes = require('./ptz')({ elements, text, attr, xesc });
const { isapiCapable } = require('./ptz');

// ---------- Détection complète ----------
async function probeCamera({ host, username = 'admin', password = '', onvifPort = null, httpPort = null, rtspPort = null, timeoutMs = 4000 }) {
  const creds = { username, password };
  const notes = [];
  const out = {
    method: null, onvifPort: null, httpPort: httpPort || onvifPort || 80, rtspPort: rtspPort || RTSP_PORT,
    manufacturer: null, model: null, firmware: null, serial: null, brandHint: null, streams: [], snapshotUri: null, relays: [], notes
  };

  // 1. Recherche du service ONVIF sur les ports courants (en parallèle, sans identifiants)
  const ports = onvifPort ? [onvifPort, ...ONVIF_PORTS.filter((p) => p !== onvifPort)] : ONVIF_PORTS;
  const scan = await Promise.all(ports.map(async (port) => {
    const c = new OnvifClient({ host, port, timeoutMs: 3000 });
    try { await c.syncClock(); return { port, ok: true, offset: c.offset }; } catch (e) {
      return { port, ok: false, protectedEndpoint: Boolean(e.onvifLike), code: e.code, reason: e.message };
    }
  }));
  const found = scan.find((r) => r.ok) || scan.find((r) => r.protectedEndpoint);
  let onvifDenied = false;

  if (found) {
    const c = new OnvifClient({ host, port: found.port, username, password, timeoutMs: timeoutMs + 2000 });
    c.offset = found.offset || 0;
    try {
      Object.assign(out, await c.deviceInformation()); // premier appel authentifié
      out.method = 'onvif';
      out.onvifPort = found.port;
      const media = await c.mediaPath();
      const profiles = await c.profiles(media);
      for (const p of profiles.slice(0, 3)) {
        const uri = await c.streamUri(media, p.token).catch(() => null);
        if (uri) out.streams.push({ name: p.name || p.token, token: p.token, uri: onHost(uri, host), encoding: p.encoding, width: p.width, height: p.height });
      }
      if (profiles[0]) {
        const snap = await c.snapshotUri(media, profiles[0].token).catch(() => null);
        if (snap) out.snapshotUri = onHost(snap, host);
      }
      if (out.streams[0]) { try { out.rtspPort = Number(new URL(out.streams[0].uri).port) || RTSP_PORT; } catch { /* adresse atypique */ } }
      out.relays = await c.relayOutputs().catch(() => []); // sorties relais : facultatives
    } catch (e) {
      if (e.notAuthorized && !out.method) onvifDenied = true;
      else notes.push(`Informations ONVIF incomplètes : ${e.message}`);
    }
  }

  // 2. Repli RTSP : chemins connus, en commençant par ceux de la marque annoncée par ONVIF
  let rtspDenied = false;
  let rtspError = null;
  let rtspRetried = false;
  if (!out.streams.length) {
    const maker = out.manufacturer || '';
    const order = [...RTSP_CANDIDATES].sort((a, b) => Number(Boolean(b.maker?.test(maker))) - Number(Boolean(a.maker?.test(maker))));
    for (const cand of order) {
      let r = null;
      for (;;) {
        try { r = await rtspDescribe({ host, port: out.rtspPort, path: cand.main, ...creds, timeoutMs }); rtspError = null; break; } catch (e) {
          rtspError = e;
          // Un refus de connexion peut être passager (changement de réseau, limite de connexions de la caméra) : un seul
          // second essai. Sans risque pour le compte : la connexion refusée n'a transmis aucun identifiant.
          if (!rtspRetried && !e.authSent && NET_DOWN.has(e.code)) { rtspRetried = true; await new Promise((ok) => setTimeout(ok, 1500)); continue; }
          break;
        }
      }
      if (!r) {
        // Pas de serveur RTSP, ou connexion coupée après l'envoi des identifiants : inutile d'insister (blocage du compte)
        if (rtspError.authSent || NET_DOWN.has(rtspError.code) || /RTSP/.test(rtspError.message)) break;
        continue;
      }
      if (r.status === 'denied') { rtspDenied = true; break; } // un seul refus : ne pas risquer le blocage du compte
      if (r.status !== 'ok') continue;
      out.method = out.method || 'rtsp';
      out.brandHint = cand.brand;
      out.streams.push({ name: 'Flux principal', uri: r.url, encoding: r.encoding, width: r.width, height: r.height });
      if (cand.sub) {
        const s = await rtspDescribe({ host, port: out.rtspPort, path: cand.sub, ...creds, timeoutMs }).catch(() => null);
        if (s?.status === 'ok') out.streams.push({ name: 'Flux secondaire', uri: s.url, encoding: s.encoding, width: s.width, height: s.height });
      }
      break;
    }
  }

  if (!out.method) {
    if (onvifDenied || rtspDenied) {
      throw Object.assign(new Error('Identifiant ou mot de passe refusé par la caméra. Vérifiez-les avant de réessayer : ' +
        'après plusieurs essais erronés, beaucoup de caméras bloquent le compte (30 min sur Hikvision).'), { notAuthorized: true });
    }
    const down = scan.every((r) => !r.ok && !r.protectedEndpoint && r.code === scan[0].code) && scan[0].code && NET_DOWN.has(scan[0].code);
    if (down && scan[0].code !== 'ECONNREFUSED') throw new Error(`${host} : ${scan[0].reason}. ${(!route.getStore() && outsideLanHint(host)) || `Vérifiez l'adresse IP, et que la caméra est allumée et branchée sur le même réseau que ${route.getStore() ? 'le boîtier de site' : 'la passerelle'}.`}`);
    throw new Error(`Aucune caméra reconnue à ${host} : pas de service ONVIF (ports ${ports.join(', ')}) ` +
      `ni de flux RTSP connu sur le port ${out.rtspPort}${rtspError ? ` (${rtspError.code === 'ECONNREFUSED' ? `le port ${out.rtspPort} a refusé la connexion, deux fois` : rtspError.message})` : ''}. ` +
      'Vérifiez l\'adresse IP, et que ONVIF ou RTSP est activé dans la caméra.');
  }
  if (onvifDenied) {
    notes.push('ONVIF a refusé ces identifiants : la caméra a été ajoutée par son flux RTSP. Sur Hikvision, activez ONVIF ' +
      "et créez un utilisateur ONVIF (Configuration → Réseau → Paramètres avancés → Protocole d'intégration).");
  }

  // 3. Image fixe : celle déclarée en ONVIF, sinon l'adresse habituelle de la marque
  if (out.snapshotUri) {
    try { await fetchImage(out.snapshotUri, creds); } catch (e) { notes.push(`Image fixe déclarée mais inaccessible : ${e.message}`); }
  } else {
    const maker = out.manufacturer || '';
    const paths = [...new Set(RTSP_CANDIDATES.filter((c) => c.snapshot && (c.brand === out.brandHint || c.maker?.test(maker))).map((c) => c.snapshot))];
    for (const p of paths) {
      const url = `http://${host}${out.httpPort !== 80 ? `:${out.httpPort}` : ''}${p}`;
      try { await fetchImage(url, creds); out.snapshotUri = url; break; } catch (e) { if (e.notAuthorized) break; }
    }
  }
  if (!out.snapshotUri) {
    notes.push("La caméra ne fournit pas d'image fixe : pas d'aperçu dans le tableau de bord pour l'instant " +
      '(il faudra un convertisseur vidéo, ffmpeg ou go2rtc). Le flux RTSP est enregistré.');
  }
  if (!out.streams.length) notes.push("Aucun flux RTSP n'a été annoncé par la caméra.");
  return out;
}

// ---------- Client utilisé par la passerelle pour une caméra enregistrée ----------
class CameraClient {
  constructor(cfg, via = null) {
    this.cfg = cfg;
    this.blockedUntil = 0; // aperçu suspendu après un refus du mot de passe
    // Par un boîtier de site : tout ce qui contacte la caméra passe par lui
    if (via) for (const m of ['ping', 'snapshot', 'onvifCall', 'isapi']) this[m] = (...a) => through(via, () => CameraClient.prototype[m].apply(this, a));
  }

  // Joignable ? (sans identifiants : ONVIF GetSystemDateAndTime, sinon RTSP OPTIONS)
  async ping() {
    const { host, onvifPort, rtspPort } = this.cfg;
    try {
      if (onvifPort) {
        await new OnvifClient({ host, port: onvifPort, timeoutMs: 4000 }).call(ONVIF_PATH, '<tds:GetSystemDateAndTime/>', { auth: false })
          .catch((e) => { if (!e.notAuthorized) throw e; });
      } else {
        const port = rtspPort || RTSP_PORT;
        await rtspRequest({ host, port, method: 'OPTIONS', url: `rtsp://${host}:${port}/`, timeoutMs: 4000 });
      }
    } catch (e) { throw new Error(`${host} : ${e.message}`); }
  }

  // Adresse de l'image fixe : celle relevée à l'ajout, sinon celle des Hikvision (ajoutées par leur seul flux RTSP)
  get snapshotUrl() {
    const { snapshotUri, host, httpPort } = this.cfg;
    if (snapshotUri) return snapshotUri;
    return isapiCapable(this.cfg) ? `http://${host}${httpPort && httpPort !== 80 ? `:${httpPort}` : ''}/ISAPI/Streaming/channels/101/picture` : null;
  }

  async snapshot() {
    const adresse = this.snapshotUrl;
    if (!adresse) throw new Error("Cette caméra ne fournit pas d'image fixe");
    if (Date.now() < this.blockedUntil) {
      const at = new Date(this.blockedUntil).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      throw new Error(`Mot de passe refusé : aperçu suspendu jusqu'à ${at} pour ne pas bloquer le compte`);
    }
    try {
      return await fetchImage(adresse, { username: this.cfg.username, password: this.cfg.password });
    } catch (e) {
      if (e.notAuthorized) this.pauseAfterRefusal();
      throw e;
    }
  }

  // Requête ISAPI (Hikvision) avec les identifiants de la caméra ; un refus suspend image, vidéo et commandes 5 min
  async isapi(method, path, body = null, { tolerer = false } = {}) {
    const { host, httpPort, username, password } = this.cfg;
    this.refusSiPause();
    const r = await httpRequest(`http://${host}:${httpPort || 80}${path}`, { method, body: body || undefined,
      headers: body ? { 'Content-Type': 'application/xml' } : {}, creds: { username, password }, timeoutMs: 5000 });
    if (r.status === 401) { this.pauseAfterRefusal(); throw Object.assign(new Error('Identifiant ou mot de passe refusé par la caméra'), { notAuthorized: true }); }
    const out = { status: r.status, body: r.buffer.toString('utf8') };
    if (r.status !== 200 && !tolerer) {
      throw new Error(r.status === 403 ? "La caméra refuse cette commande à ce compte : donnez-lui le droit correspondant dans la caméra"
        : `La caméra a refusé la commande (${text(out.body, 'subStatusCode') || `HTTP ${r.status}`})`);
    }
    return out;
  }

  refusSiPause() {
    if (!this.paused) return;
    const at = new Date(this.blockedUntil).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    throw Object.assign(new Error(`Mot de passe refusé : commandes suspendues jusqu'à ${at} pour ne pas bloquer le compte`), { paused: true });
  }

  // Ce que la caméra permet de commander : { driver, pan, zoom, image }
  async detectControls() {
    const out = { driver: null, pan: false, zoom: false, image: null };
    if (this.cfg.onvifPort) {
      const ptz = await commandes.onvif.detect(this);
      if (ptz) Object.assign(out, ptz, { driver: 'onvif' });
      out.image = 'onvif';
    }
    if (isapiCapable(this.cfg)) {
      if (!out.driver) {
        const ptz = await commandes.isapi.detect(this);
        if (ptz) Object.assign(out, ptz, { driver: 'isapi' });
      }
      out.image ||= 'isapi';
    }
    return out;
  }
  ptz(action, ...args) {
    const pilote = commandes[this.cfg.controls?.driver];
    if (!pilote) throw Object.assign(new Error("Cette caméra n'est pas orientable"), { status: 409 });
    return pilote[action](this, ...args);
  }

  // Sorties relais par ONVIF (identifiants de la caméra ; un refus suspend aussi image et vidéo 5 min)
  async onvifCall(fn, quoi = 'ses sorties relais ne sont pas accessibles') {
    const { host, onvifPort, username, password } = this.cfg;
    if (!onvifPort) throw Object.assign(new Error(`Caméra ajoutée par son flux RTSP, sans ONVIF : ${quoi}`), { sansOnvif: true });
    if (this.paused) {
      const at = new Date(this.blockedUntil).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      throw Object.assign(new Error(`Mot de passe refusé : commandes suspendues jusqu'à ${at} pour ne pas bloquer le compte`), { paused: true });
    }
    if (!this.onvif) {
      this.onvif = new OnvifClient({ host, port: onvifPort, username, password, timeoutMs: 5000 });
      await this.onvif.syncClock().catch(() => {});
    }
    try { return await fn(this.onvif); }
    catch (e) { if (e.notAuthorized) this.pauseAfterRefusal(); throw e; }
  }
  relayOutputs() { return this.onvifCall((c) => c.relayOutputs()); }
  setRelay(token, active) { return this.onvifCall((c) => c.setRelayState(token, active)); }

  // Réglages d'image (ONVIF Imaging) : lecture, puis écriture des seules valeurs changées
  imageCall(fn) {
    return this.onvifCall(async (c) => {
      this.imaging ||= { path: await image.imagingPath(c, ONVIF_PATH), token: await image.videoSource(c) };
      return fn(c, this.imaging.path, this.imaging.token);
    }, "ses réglages d'image ne sont pas accessibles");
  }
  imageSettings() { return this.cfg.onvifPort ? this.imageCall((c, path, token) => image.lire(c, path, token)) : image.isapiLire(this.hikvision()); }
  setImage(valeurs) { return this.cfg.onvifPort ? this.imageCall((c, path, token) => image.ecrire(c, path, token, valeurs)) : image.isapiEcrire(this.hikvision(), valeurs); }
  hikvision() {
    if (!isapiCapable(this.cfg)) throw Object.assign(new Error('Caméra ajoutée par son flux RTSP, sans ONVIF : ses réglages d\'image ne sont pas accessibles'), { sansOnvif: true });
    return this;
  }

  // Après un refus du mot de passe (image fixe ou vidéo) : plus aucun essai pendant 5 min
  pauseAfterRefusal() { this.blockedUntil = Date.now() + AUTH_PAUSE_MS; }
  get paused() { return Date.now() < this.blockedUntil; }
}

module.exports = { probeCamera, CameraClient, isapiCapable, through, parseAddress, imageType, netReason, elements, text, xesc, parseChallenge, authHeader };
