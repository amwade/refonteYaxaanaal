// Recherche des modules, des centrales d'alarme et des terminaux d'accès du réseau, sans aucun identifiant
// (aucun mot de passe n'est envoyé, rien n'est modifié sur les appareils) :
// - modules Wi-Fi (Gen2 et plus) : mDNS « _shelly._tcp.local » (224.0.0.251:5353), puis adresse par adresse : port 80 ouvert,
//   puis GET /shelly, que le module sert sans mot de passe (modèle, génération, MAC, mot de passe activé ou non).
//   Le réseau de la passerelle est parcouru (1 024 adresses au plus autour d'elle), ainsi que les autres réseaux indiqués ;
//   le multicast ne traverse ni les routeurs ni beaucoup de Wi-Fi d'entreprise, d'où l'analyse des adresses ;
// - centrales et terminaux : Hikvision SADP et Dahua DHDiscover (multicast), classés d'après le modèle annoncé ; sur les
//   autres réseaux indiqués, adresse par adresse (page d'accueil, nom du défi ISAPI, port 4370 des terminaux ZKTeco).
'use strict';
const os = require('os');
const { outsideLanHint } = require('../../../core/reseau');
const D = require('./decouverte-cameras');

const LISTEN_MS = 3500;
const MAX_LOCAL = 1024; // adresses du réseau de la passerelle parcourues automatiquement (un /22 autour d'elle au plus)
const MDNS_GROUP = '224.0.0.251';
const SERVICE = '_shelly._tcp.local';

// ---------- mDNS (RFC 6762) ----------
function dnsName(name) {
  return Buffer.concat([...name.split('.').map((l) => { const b = Buffer.from(l); return Buffer.concat([Buffer.from([b.length]), b]); }), Buffer.from([0])]);
}
function mdnsQuery(name) {
  const h = Buffer.alloc(12);
  h.writeUInt16BE(Math.floor(Math.random() * 65535) + 1, 0); // requête « ancienne » (port source ≠ 5353) : réponse en unicast
  h.writeUInt16BE(1, 4);
  const q = Buffer.alloc(4); q.writeUInt16BE(12, 0); q.writeUInt16BE(1, 2); // PTR, IN
  return Buffer.concat([h, dnsName(name), q]);
}
// Nom DNS avec compression (pointeurs 0xC0)
function readName(buf, off) {
  const labels = [];
  let next = -1;
  for (let guard = 0; guard < 64; guard++) {
    const len = buf[off];
    if (len === undefined) throw new Error('nom tronqué');
    if (len === 0) { off += 1; break; }
    if ((len & 0xc0) === 0xc0) { if (next < 0) next = off + 2; off = buf.readUInt16BE(off) & 0x3fff; continue; }
    labels.push(buf.toString('utf8', off + 1, off + 1 + len));
    off += 1 + len;
  }
  return [labels.join('.'), next < 0 ? off : next];
}
function parseMdns(buf) {
  if (buf.length < 12 || !(buf[2] & 0x80)) return []; // réponses seulement
  const qd = buf.readUInt16BE(4), total = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10);
  let off = 12;
  for (let i = 0; i < qd; i++) off = readName(buf, off)[1] + 4;
  const recs = [];
  for (let i = 0; i < total && off < buf.length; i++) {
    const [name, o] = readName(buf, off);
    const type = buf.readUInt16BE(o), len = buf.readUInt16BE(o + 8), d = o + 10;
    const r = { name: name.toLowerCase(), type };
    if (type === 12) r.ptr = readName(buf, d)[0].toLowerCase();
    else if (type === 33) { r.port = buf.readUInt16BE(d + 4); r.target = readName(buf, d + 6)[0].toLowerCase(); }
    else if (type === 1 && len === 4) r.a = [...buf.subarray(d, d + 4)].join('.');
    else if (type === 16) {
      r.txt = {};
      for (let p = d; p < d + len;) { const l = buf[p], s = buf.toString('utf8', p + 1, p + 1 + l), k = s.indexOf('='); if (k > 0) r.txt[s.slice(0, k)] = s.slice(k + 1); p += 1 + l; }
    }
    recs.push(r);
    off = d + len;
  }
  return recs;
}
async function mdnsModules(ifs, listenMs) {
  const found = new Map();
  const onMsg = (m, r) => {
    let recs; try { recs = parseMdns(m); } catch { return; }
    for (const p of recs.filter((x) => x.type === 12 && x.name === SERVICE)) {
      const srv = recs.find((x) => x.type === 33 && x.name === p.ptr);
      const a = srv && recs.find((x) => x.type === 1 && x.name === srv.target);
      const ip = a?.a || r.address, port = srv?.port || 80;
      found.set(`${ip}:${port}`, { ip, port, txt: recs.find((x) => x.type === 16 && x.name === p.ptr)?.txt || {} });
    }
  };
  const sockets = [];
  // Réponses en multicast (la plupart des appareils) sur le port 5353 partagé avec le service du système
  const shared = await D.bindSocket({ port: 5353 }, onMsg);
  if (shared) { sockets.push(shared); for (const i of ifs) { try { shared.addMembership(MDNS_GROUP, i.address); } catch {} } }
  const sends = [];
  for (const i of ifs) {
    const s = await D.bindSocket({ address: i.address, port: 0 }, onMsg); // réponses en unicast
    if (!s) continue;
    sockets.push(s);
    try { s.setMulticastInterface(i.address); s.setMulticastTTL(255); } catch {}
    sends.push(() => { try { s.send(mdnsQuery(SERVICE), 5353, MDNS_GROUP); } catch {} });
  }
  const timers = [0, 800, 1800].map((t) => setTimeout(() => sends.forEach((f) => f()), t));
  await new Promise((r) => setTimeout(r, listenMs));
  timers.forEach(clearTimeout);
  sockets.forEach((s) => { try { s.close(); } catch {} });
  return [...found.values()];
}

// ---------- Plages à parcourir ----------
// Réseau de chaque interface ; s'il dépasse 1 024 adresses, le /22 qui contient l'adresse de la passerelle
function localRanges() {
  const out = [];
  for (const i of Object.values(os.networkInterfaces()).flat()) {
    if (!i || i.family !== 'IPv4' || i.internal || i.address.startsWith('169.254.')) continue;
    const a = D.toInt(i.address), m = D.toInt(i.netmask);
    let first = ((a & m) >>> 0) + 1, last = (((a & m) | (~m >>> 0)) >>> 0) - 1;
    const partial = last - first + 1 > MAX_LOCAL;
    if (partial) {
      const m22 = (~0 << 10) >>> 0;
      first = Math.max(first, ((a & m22) >>> 0) + 1); last = Math.min(last, (((a & m22) | (~m22 >>> 0)) >>> 0) - 1);
    }
    // Adresse publique (serveur loué, PC branché directement sur Internet) : jamais analysée, ce seraient les voisins chez
    // l'hébergeur ou des inconnus
    if (last >= first && D.inPrivate(first, last)) out.push({ text: `${D.fromInt(first)} à ${D.fromInt(last)}`, first, last, count: last - first + 1, local: true, partial });
  }
  return out.slice(0, 3);
}
const ipsOf = (ranges) => {
  const seen = new Set(), ips = [];
  for (const r of ranges) for (let n = r.first; n <= r.last; n++) if (!seen.has(n)) { seen.add(n); ips.push(D.fromInt(n)); }
  return ips;
};

// ---------- Modules ----------
// Libellés sans marque : nom du produit, nombre de relais (0 = mesure seule)
const MODELS = {
  S1PMG3: ['1PM Gen3', 1], S2PMG3: ['2PM Gen3', 2], S1G3: ['1 Gen3', 1], MiniPMG3: ['PM Mini Gen3', 0], Mini1PMG3: ['Mini 1PM Gen3', 1],
  Mini1G3: ['Mini 1 Gen3', 1], S1PMG4: ['1PM Gen4', 1], S1G4: ['1 Gen4', 1], S2PMG4: ['2PM Gen4', 2], Mini1PMG4: ['Mini 1PM Gen4', 1],
  Plus1PM: ['Plus 1PM', 1], Plus2PM: ['Plus 2PM', 2], Plus1: ['Plus 1', 1], Plus1PMMini: ['Plus 1PM Mini', 1], PlusPMMini: ['Plus PM Mini', 0],
  PlusPlugS: ['Plus Plug S', 1], PlugSG3: ['Plug S Gen3', 1], Pro1PM: ['Pro 1PM', 1], Pro2PM: ['Pro 2PM', 2], Pro4PM: ['Pro 4PM', 4],
  // Variateurs : codes repris de la documentation du fabricant, pas vérifiés sur un module
  Dimmer0110VPMG3: ['Dimmer 0/1-10V PM Gen3', null], Plus10V: ['Plus 0-10V Dimmer', null],
  Pro1: ['Pro 1', 1], Pro2: ['Pro 2', 2], Pro3EM: ['Pro 3EM', 0], ProEM: ['Pro EM', 0], Pro3: ['Pro 3', 3]
};
const macText = (m) => { const h = String(m || '').replace(/[^0-9a-f]/gi, '').toLowerCase(); return h.length === 12 ? h.match(/../g).join(':') : ''; };
async function moduleInfo(ip, port) {
  const r = await D.httpPeek(ip, port, '/shelly', { timeoutMs: 2500 });
  if (!r || r.status !== 200) return null;
  let j; try { j = JSON.parse(Buffer.from(r.body, 'latin1').toString('utf8')); } catch { return null; }
  if (!j || typeof j !== 'object') return null;
  if (Number(j.gen) >= 2) {
    const [label, relays] = MODELS[j.app] || [String(j.app || j.model || 'Module'), null];
    return { gen: Number(j.gen), label, relays, mac: macText(j.mac), firmware: String(j.ver || ''), authEnabled: Boolean(j.auth_en),
      deviceName: typeof j.name === 'string' && !/shelly/i.test(j.name) ? j.name.slice(0, 60) : '' };
  }
  if (j.type && j.mac) return { gen: 1, label: String(j.type), relays: null, mac: macText(j.mac), firmware: String(j.fw || ''), authEnabled: Boolean(j.auth), deviceName: '' };
  return null;
}

// isKnown(adresse, mac) → { id, name, moved? } · sweepOptions.webPort : 80 ; autre valeur réservée aux essais avec le simulateur (non exposée par l'API)
// only(ip) : adresses à interroger (outil de raccordement en mode essai : simulateurs de ce PC seulement)
async function discoverModules({ isKnown = () => null, sweep = [], local = true, listenMs = LISTEN_MS, sweepOptions = {}, only = null } = {}) {
  const t0 = Date.now(), ifs = D.interfaces(), webPort = sweepOptions.webPort || 80;
  const cand = new Map();
  const add = (ip, port, via) => { if (only && !only(ip)) return; const k = `${ip}:${port}`; const c = cand.get(k) || { ip, port, via: [] }; if (!c.via.includes(via)) c.via.push(via); cand.set(k, c); };
  const mdns = mdnsModules(ifs, listenMs).then((l) => l.forEach((x) => add(x.ip, x.port, 'mDNS'))).catch(() => {});
  const ranges = [...(local ? localRanges() : []), ...sweep];
  const ips = ipsOf(ranges);
  await D.pool(ips, 128, async (ip) => { if ((await D.tcpState(ip, webPort, 700)) === 'open') add(ip, webPort, 'analyse des adresses'); });
  await mdns;
  const items = [];
  await D.pool([...cand.values()], 16, async (c) => {
    const info = await moduleInfo(c.ip, c.port);
    if (!info) return;
    const address = c.port === 80 ? c.ip : `${c.ip}:${c.port}`, hint = outsideLanHint(c.ip), known = isKnown(address, info.mac);
    items.push({ ip: c.ip, address, ...info, supported: info.gen >= 2, meterOnly: info.relays === 0, via: c.via, onLan: !hint, hint,
      known: known ? { id: known.id, name: known.name, moved: known.moved || null } : null });
  });
  items.sort((a, b) => D.toInt(a.ip) - D.toInt(b.ip) || a.address.localeCompare(b.address));
  return result(t0, ifs, ranges, ips.length, items, 0);
}

// ---------- Centrales d'alarme et terminaux d'accès ----------
// Classement d'après le modèle annoncé (sans connexion) : alarm, access, other, unknown (modèle inconnu)
function classify(brand, model) {
  const m = String(model || '').toUpperCase().replace(/^(DHI|DH)-/, '');
  if (brand === 'ZKTeco') return 'access';
  if (brand === 'Hikvision') {
    if (/^DS-P(WA|HA)|AX ?PRO/.test(m)) return 'alarm';
    if (/^DS-K(1T|1A|1F|2|5)/.test(m)) return 'access';
    return m ? 'other' : 'unknown';
  }
  if (brand === 'Dahua') return /^AS[IACR]/.test(m) ? 'access' : m ? 'other' : 'unknown';
  return 'other';
}
async function multicastSecurity(ifs, listenMs, add) {
  const sockets = [];
  const handler = (m) => { try { add(D.parseSadp(m.toString())); } catch {} try { add(D.parseDahua(m)); } catch {} };
  for (const [p, group] of [[37020, '239.255.255.250'], [37810, '239.255.255.251']]) {
    const s = await D.bindSocket({ port: p }, handler);
    if (!s) continue;
    sockets.push(s);
    for (const i of ifs) { try { s.addMembership(group, i.address); } catch {} }
  }
  const sends = [];
  for (const i of ifs) {
    const s = await D.bindSocket({ address: i.address, port: 0 }, handler);
    if (!s) continue;
    sockets.push(s);
    try { s.setMulticastInterface(i.address); s.setMulticastTTL(1); s.setBroadcast(true); } catch {}
    sends.push(() => {
      try { s.send(D.sadpProbe(), 37020, '239.255.255.250'); } catch {}
      for (const uni of [0, 1]) { try { s.send(D.dahuaProbe(uni), 37810, '239.255.255.251'); s.send(D.dahuaProbe(uni), 37810, i.broadcast); } catch {} }
    });
  }
  const timers = [0, 900, 1800].map((t) => setTimeout(() => sends.forEach((f) => f()), t));
  await new Promise((r) => setTimeout(r, listenMs));
  timers.forEach(clearTimeout);
  sockets.forEach((s) => { try { s.close(); } catch {} });
}
// Adresse par adresse (autres réseaux indiqués) : ce que l'appareil dit sans identifiants
async function sweepSecurity(ips, add, { webPort = 80, zkPort = 4370 } = {}) {
  await D.pool(ips, 64, async (ip) => {
    const [web, zk] = await Promise.all([D.tcpState(ip, webPort, 800), D.tcpState(ip, zkPort, 800)]);
    if (zk === 'open') add({ ip, via: 'analyse des adresses', brand: 'ZKTeco', model: '', zk: true });
    if (web !== 'open') return;
    const [root, isapi] = await Promise.all([D.httpPeek(ip, webPort, '/'), D.httpPeek(ip, webPort, '/ISAPI/System/deviceInfo')]);
    const realm = isapi && isapi.status === 401 ? ((String(isapi.headers['www-authenticate'] || '').match(/realm="([^"]*)"/i) || [])[1] || '') : '';
    let brand = '';
    if (/^DS-/i.test(realm) || (root && /\/doc\/index\.html|\/doc\/page\/login\.asp/i.test(root.body))) brand = 'Hikvision';
    else if (root && /RPC2_Login|\/RPC2|WEB SERVICE/i.test(root.body)) brand = 'Dahua';
    if (brand) add({ ip, via: 'analyse des adresses', brand, model: /^DS-/i.test(realm) ? realm : '', httpPort: webPort });
  });
}
async function discoverSecurity(kind, { isKnown = () => null, sweep = [], listenMs = LISTEN_MS, sweepOptions = {} } = {}) {
  const t0 = Date.now(), ifs = D.interfaces();
  const found = new Map();
  // Clé adresse + port web : deux appareils derrière la même adresse (redirection de ports, simulateurs) restent distincts
  const add = (c) => {
    if (!c || !c.ip || c.ip === '0.0.0.0') return;
    const key = `${c.ip}:${c.httpPort || 80}`;
    const prev = found.get(key) || { ip: c.ip, via: [] };
    if (!prev.via.includes(c.via)) prev.via.push(c.via);
    for (const [k, v] of Object.entries(c)) if (k !== 'via' && v !== '' && v !== null && v !== undefined && (prev[k] === undefined || prev[k] === '')) prev[k] = v;
    if (c.model && c.via !== 'analyse des adresses') prev.model = c.model; // le modèle annoncé par le fabricant l'emporte
    found.set(key, prev);
  };
  const ips = ipsOf(sweep);
  await Promise.all([multicastSecurity(ifs, listenMs, add), sweepSecurity(ips, add, sweepOptions)]);
  await Promise.all([...found.values()].filter((c) => outsideLanHint(c.ip)).map(async (c) => { c.reachable = await D.reachable(c.ip, [c.httpPort || 80]); }));
  const items = [];
  let ignored = 0;
  for (const c of found.values()) {
    const k = classify(c.brand, c.model);
    // Modèle inconnu sans connexion (analyse des adresses) : proposé seulement pour une marque que ce type d'appareil peut avoir
    const maybe = k === 'unknown' && (kind === 'alarm' ? c.brand === 'Hikvision' : ['Hikvision', 'Dahua'].includes(c.brand));
    if (k !== kind && !maybe) { ignored++; continue; }
    const p = c.httpPort && c.httpPort !== 80 ? c.httpPort : null;
    const address = p ? `${c.ip}:${p}` : c.ip, hint = c.reachable ? '' : outsideLanHint(c.ip), known = isKnown(c.ip, p, { mac: c.mac, serial: c.serial });
    items.push({
      ip: c.ip, address, brand: c.brand || '', brandId: c.zk ? 'zkteco' : String(c.brand || '').toLowerCase(), model: c.model || '',
      sure: k === kind, mac: macText(c.mac), serial: c.serial || '', firmware: c.firmware || '', activated: c.activated ?? null,
      via: c.via, onLan: !hint, hint, known: known ? { id: known.id, name: known.name, moved: known.moved || null } : null, zk: Boolean(c.zk)
    });
  }
  items.sort((a, b) => (b.sure - a.sure) || D.toInt(a.ip) - D.toInt(b.ip));
  return result(t0, ifs, sweep, ips.length, items, ignored);
}

function result(t0, ifs, ranges, scanned, items, ignored) {
  return {
    at: Date.now(), durationMs: Date.now() - t0, networks: ifs.map((i) => i.range),
    swept: ranges.map((r) => ({ text: r.text, count: r.count, local: Boolean(r.local), partial: Boolean(r.partial) })), scanned, items, ignored
  };
}

module.exports = { discoverModules, discoverSecurity, classify, parseMdns, mdnsQuery, dnsName, localRanges, MODELS };
