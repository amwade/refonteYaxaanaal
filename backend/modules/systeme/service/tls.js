// HTTPS de la passerelle, sans dépendance : autorité de certification locale et certificat du serveur (ECDSA P-256),
// écrits en DER à la main (X.509 v3) et signés par node:crypto.
// - data/tls/ca.key (0600) + ca.crt : autorité « Yaxaanaal », 10 ans, à installer une fois sur chaque téléphone ou PC ;
//   elle est gardée tant que le dossier existe (les appareils qui l'ont installée restent reconnus).
// - data/tls/server.key (0600) + server.crt : certificat du serveur, 397 jours, noms et adresses de la passerelle
//   (localhost, nom du PC, nom.local, adresses IPv4 du réseau local, 127.0.0.1, ::1). Refait d'office quand une adresse
//   change ou 30 jours avant la fin.
//   config.https.addresses : adresses et noms en plus (adresse publique d'un serveur loué que l'hébergeur ne met pas sur la
//   carte réseau), passés par `extra`.
// - data/tls/custom.crt + custom.key : certificat fourni par l'utilisateur (nom de domaine, autre autorité) ; utilisé à la
//   place des précédents s'il est lisible et valide.
'use strict';
const fs = require('fs');
const { writeAtomic } = require('../../../core/repository/fichiers');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const net = require('net');

const DAY = 86400000;
const CA_DAYS = 3650, SERVER_DAYS = 397, RENEW_DAYS = 30;

// ---------- DER ----------
function len(n) {
  if (n < 0x80) return Buffer.from([n]);
  const b = []; for (let v = n; v > 0; v >>= 8) b.unshift(v & 0xff);
  return Buffer.from([0x80 | b.length, ...b]);
}
const tlv = (tag, ...body) => { const c = Buffer.concat(body.map((x) => (Buffer.isBuffer(x) ? x : Buffer.from(x)))); return Buffer.concat([Buffer.from([tag]), len(c.length), c]); };
const seq = (...x) => tlv(0x30, ...x);
const set = (...x) => tlv(0x31, ...x);
const ctx = (n, ...x) => tlv(0xa0 + n, ...x); // [n] EXPLICIT (construit)
const bool = (v) => tlv(0x01, [v ? 0xff : 0]);
const octets = (b) => tlv(0x04, b);
const utf8 = (s) => tlv(0x0c, Buffer.from(String(s), 'utf8'));
const bits = (b, unused = 0) => tlv(0x03, Buffer.concat([Buffer.from([unused]), b]));
function int(v) {
  let b = Buffer.isBuffer(v) ? v : Buffer.from([v]); // entiers courts (version, longueur de chaîne) ou numéro de série
  while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return tlv(0x02, b);
}
function oid(s) {
  const p = s.split('.').map(Number), out = [40 * p[0] + p[1]];
  for (const v of p.slice(2)) { const b = [v & 0x7f]; for (let x = v >>> 7; x > 0; x >>>= 7) b.unshift(0x80 | (x & 0x7f)); out.push(...b); }
  return tlv(0x06, out);
}
function time(ts) {
  const d = new Date(ts), y = d.getUTCFullYear(), p = (n) => String(n).padStart(2, '0');
  const t = `${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
  return y < 2050 ? tlv(0x17, Buffer.from(`${p(y % 100)}${t}`)) : tlv(0x18, Buffer.from(`${y}${t}`));
}
const OID = { cn: '2.5.4.3', o: '2.5.4.10', ou: '2.5.4.11', ecdsaSha256: '1.2.840.10045.4.3.2', basic: '2.5.29.19', keyUsage: '2.5.29.15',
  extKeyUsage: '2.5.29.37', san: '2.5.29.17', ski: '2.5.29.14', aki: '2.5.29.35', serverAuth: '1.3.6.1.5.5.7.3.1' };
const name = (fields) => Buffer.isBuffer(fields) ? fields : seq(...fields.map(([k, v]) => set(seq(oid(OID[k]), utf8(v)))));
const ext = (id, critical, value) => seq(oid(OID[id]), ...(critical ? [bool(true)] : []), octets(value));
const ALG = seq(oid(OID.ecdsaSha256));
const spki = (pub) => pub.export({ type: 'spki', format: 'der' });
const keyId = (pub) => crypto.createHash('sha1').update(spki(pub).subarray(-65)).digest(); // point public non compressé

// Certificat X.509 v3 signé par « signer » (clé privée de l'autorité, ou la sienne pour l'autorité elle-même)
function certificate({ subject, issuer, pub, signer, issuerPub, from, to, ca, names = [], ips = [] }) {
  const serial = crypto.randomBytes(16); serial[0] &= 0x7f; serial[0] |= 0x10;
  const exts = ca
    ? [ext('basic', true, seq(bool(true), int(0))), ext('keyUsage', true, bits(Buffer.from([0x06]), 1)), ext('ski', false, octets(keyId(pub)))]
    : [ext('basic', true, seq()), ext('keyUsage', true, bits(Buffer.from([0x80]), 7)), ext('extKeyUsage', false, seq(oid(OID.serverAuth))),
      ext('san', false, seq(...names.map((n) => tlv(0x82, Buffer.from(n, 'ascii'))), ...ips.map(ipBytes).filter(Boolean).map((b) => tlv(0x87, b)))),
      ext('ski', false, octets(keyId(pub))), ext('aki', false, seq(tlv(0x80, keyId(issuerPub))))];
  const tbs = seq(ctx(0, int(2)), int(serial), ALG, name(issuer), seq(time(from), time(to)), name(subject), spki(pub), ctx(3, seq(...exts)));
  const sig = crypto.sign('sha256', tbs, signer); // DER (r, s)
  const der = seq(tbs, ALG, bits(sig));
  return `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
}
// Nom du titulaire d'un certificat, tel quel (DER) : devient l'émetteur des certificats qu'il signe
function subjectDer(pem) {
  const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64');
  const read = (o) => { let l = der[o + 1], h = 2; if (l & 0x80) { const n = l & 0x7f; l = 0; for (let i = 0; i < n; i++) l = l * 256 + der[o + 2 + i]; h += n; } return { o, h, end: o + h + l }; };
  const tbs = read(read(0).o + read(0).h);
  const kids = []; for (let o = tbs.o + tbs.h; o < tbs.end && kids.length < 6; o = read(o).end) kids.push(read(o));
  const subj = der[kids[0].o] === 0xa0 ? kids[5] : kids[4];
  return der.subarray(subj.o, subj.end);
}
function ipBytes(ip) {
  if (net.isIPv4(ip)) return Buffer.from(ip.split('.').map(Number));
  if (!net.isIPv6(ip)) return null;
  const [head, tail = ''] = ip.split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const all = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return Buffer.from(all.map((x) => x.padStart(4, '0')).join(''), 'hex');
}

// ---------- Noms et adresses de la passerelle ----------
function hostNames() {
  let host = os.hostname().replace(/\.local$/i, '').toLowerCase().replace(/[^a-z0-9.-]/g, '-').replace(/^-+|-+$/g, '');
  if (net.isIP(host) || !/[a-z]/.test(host)) host = ''; // nom du PC remplacé par une adresse (DHCP) : déjà dans les adresses
  return [...new Set(['localhost', ...(host ? [host, `${host}.local`] : [])])];
}
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) {
    if (a.internal || a.family !== 'IPv4' && a.family !== 4) continue;
    if (/^169\.254\./.test(a.address)) continue; // lien local sans DHCP
    out.push(a.address);
  }
  return [...new Set(out)].sort();
}

const fingerprint = (x509) => x509.fingerprint256; // « AA:BB:… »
const write = (file, data, secret) => writeAtomic(file, data, { mode: secret ? 0o600 : 0o644 });

class TlsManager {
  constructor({ dataDir, logEvent = () => {}, extra = () => [] }) {
    this.dir = path.join(dataDir, 'tls');
    this.extra = extra;
    this.logEvent = logEvent;
    this.listeners = new Set();
  }
  file(n) { return path.join(this.dir, n); }
  onChange(fn) { this.listeners.add(fn); }

  // Certificat fourni par l'utilisateur, s'il est présent et valide
  custom() {
    const c = this.file('custom.crt'), k = this.file('custom.key');
    if (!fs.existsSync(c) || !fs.existsSync(k)) return null;
    try {
      const cert = fs.readFileSync(c, 'utf8'), key = fs.readFileSync(k, 'utf8');
      const x = new crypto.X509Certificate(cert);
      if (!x.checkPrivateKey(crypto.createPrivateKey(key))) throw new Error('la clé ne correspond pas au certificat');
      if (Date.parse(x.validTo) < Date.now()) throw new Error(`certificat expiré le ${new Date(x.validTo).toLocaleDateString('fr-FR')}`);
      return { cert, key, x };
    } catch (e) {
      if (this.customError !== e.message) { this.customError = e.message; console.warn(`HTTPS : certificat fourni ignoré (${e.message})`); }
      return null;
    }
  }

  loadCa() {
    try {
      const key = crypto.createPrivateKey(fs.readFileSync(this.file('ca.key'), 'utf8'));
      const pem = fs.readFileSync(this.file('ca.crt'), 'utf8'), x = new crypto.X509Certificate(pem);
      if (Date.parse(x.validTo) - Date.now() > 400 * DAY && x.checkPrivateKey(key)) return { key, pem, x };
    } catch { /* absente ou illisible : nouvelle autorité */ }
    return null;
  }
  makeCa() {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const host = hostNames()[1] || 'passerelle', now = Date.now();
    const subject = [['o', 'Yaxaanaal'], ['ou', 'Passerelle locale'], ['cn', `Yaxaanaal - autorité locale (${host})`]];
    const pem = certificate({ subject, issuer: subject, pub: publicKey, signer: privateKey, from: now - DAY, to: now + CA_DAYS * DAY, ca: true });
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    write(this.file('ca.key'), privateKey.export({ type: 'pkcs8', format: 'pem' }), true);
    write(this.file('ca.crt'), pem);
    this.logEvent('site', 'site', 'Autorité de certification locale créée', 'à installer sur les téléphones et les PC (page /certificat)');
    return { key: privateKey, pem, x: new crypto.X509Certificate(pem) };
  }

  // Certificat du serveur à jour (refait si les adresses ont changé ou s'il expire dans moins de 30 jours)
  ensure() {
    const own = this.custom();
    if (own) {
      const changed = this.state && this.state.cert !== own.cert;
      this.state = { mode: 'custom', cert: own.cert, key: own.key, x: own.x };
      if (changed) for (const fn of this.listeners) fn(this.state);
      return this.state;
    }
    let ca = this.loadCa();
    const add = (this.extra() || []).map((a) => String(a).trim().replace(/^\[|\]$/g, '')).filter((a) => a && /^[A-Za-z0-9.:-]+$/.test(a));
    const names = [...new Set([...hostNames(), ...add.filter((a) => !net.isIP(a)).map((a) => a.toLowerCase())])];
    const ips = [...new Set([...lanAddresses(), ...add.filter((a) => net.isIP(a)), '127.0.0.1', '::1'])];
    let info = null;
    try { info = JSON.parse(fs.readFileSync(this.file('server.json'), 'utf8')); } catch { /* aucun */ }
    let cert = null, key = null, x = null;
    try {
      cert = fs.readFileSync(this.file('server.crt'), 'utf8'); key = fs.readFileSync(this.file('server.key'), 'utf8');
      x = new crypto.X509Certificate(cert);
    } catch { cert = null; }
    const same = info && JSON.stringify(info.names) === JSON.stringify(names) && JSON.stringify(info.ips) === JSON.stringify(ips);
    const fresh = x && Date.parse(x.validTo) - Date.now() > RENEW_DAYS * DAY;
    const signed = x && ca && x.verify(ca.x.publicKey);
    if (!(cert && same && fresh && signed)) {
      if (!ca) ca = this.makeCa();
      const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const now = Date.now();
      cert = certificate({ subject: [['o', 'Yaxaanaal'], ['cn', names[1] || 'localhost']], issuer: subjectDer(ca.pem),
        pub: publicKey, signer: ca.key, issuerPub: ca.x.publicKey, from: now - DAY, to: now + SERVER_DAYS * DAY, names, ips });
      key = privateKey.export({ type: 'pkcs8', format: 'pem' });
      write(this.file('server.key'), key, true);
      write(this.file('server.crt'), cert);
      write(this.file('server.json'), JSON.stringify({ names, ips, at: now }, null, 2));
      x = new crypto.X509Certificate(cert);
      if (info) this.logEvent('site', 'site', 'Certificat HTTPS de la passerelle renouvelé', `${same ? 'échéance proche' : 'adresses modifiées'} · valable jusqu'au ${new Date(x.validTo).toLocaleDateString('fr-FR')}`);
    }
    const changed = this.state && this.state.cert !== cert;
    this.state = { mode: 'local', cert, key, x, ca, names, ips };
    if (changed) for (const fn of this.listeners) fn(this.state);
    return this.state;
  }
  // Nouvelle vérification (adresses, échéance) ; appelée toutes les 10 min par le serveur
  refresh() { const before = this.state?.cert; this.ensure(); return before !== this.state.cert; }

  caPem() { return this.state?.mode === 'local' ? this.state.ca.pem : null; }
  caDer() { const p = this.caPem(); return p ? Buffer.from(p.replace(/-----[^-]+-----|\s/g, ''), 'base64') : null; }
  publicView(port, force) {
    const s = this.state;
    if (!s) return { enabled: false, port, force };
    const x = s.x;
    return {
      enabled: true, port, force, mode: s.mode, validTo: Date.parse(x.validTo), subject: x.subject.replace(/\n/g, ', '),
      names: (x.subjectAltName || '').split(', ').map((v) => v.replace(/^(DNS|IP Address):/, '')),
      ca: s.mode === 'local' ? { name: s.ca.x.subject.split('\n').find((l) => l.startsWith('CN='))?.slice(3), validTo: Date.parse(s.ca.x.validTo), fingerprint: fingerprint(s.ca.x) } : null,
      addresses: s.mode === 'local' ? [...s.ips.filter((ip) => net.isIPv4(ip) && ip !== '127.0.0.1'), ...s.names.filter((n) => n.includes('.'))].map((h) => `https://${h}${port === 443 ? '' : `:${port}`}`) : []
    };
  }
}

module.exports = { TlsManager, hostNames, lanAddresses, ipBytes, subjectDer };
