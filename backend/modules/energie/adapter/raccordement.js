'use strict';
// Raccordement d'un module par Internet (lot 2) : partie commune au back-office (code de raccordement) et à l'outil de
// raccordement du PC portable (tools/raccordement.js).
//
// Code de raccordement : « YAXM1- » + base64url de { u: adresse à écrire dans le module (wss://…/m/<jeton>), f : empreinte
// SHA-256 (base64url) de l'autorité de la passerelle, ou null si son certificat est reconnu partout, n : nom de
// l'équipement }. Comme la clé de rattachement d'un site (lib/rattachement.js) : l'outil télécharge l'autorité, vérifie
// l'empreinte, puis vérifie le certificat de la passerelle avec elle (nom compris, comme le fera le module), avant
// d'écrire quoi que ce soit dans le module.
//
// Écritures dans le module (réseau local, mot de passe du module) : mot de passe s'il n'en a pas (Shelly.SetAuth),
// autorité (Shelly.PutUserCA), adresse (Ws.SetConfig), redémarrage (Shelly.Reboot). Toutes les vérifications passent
// avant la première écriture, et l'ancien réglage Ws est gardé sur le PC (store) pour être rétabli.
const https = require('https');
const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { ShellyClient } = require('./shelly');
const { MODELS } = require('../../recherche/adapter/decouverte-appareils');

const PREFIX = 'YAXM1-';
const URL_RE = /^wss:\/\/([^/\s?#@]+)\/m\/([A-Za-z0-9_-]{32})$/;
const FP_RE = /^[A-Za-z0-9_-]{43}$/;
const MAX_CA = 4096; // une autorité, en PEM (celle de la passerelle fait moins de 1 Ko)

const fail = (message, extra) => Object.assign(new Error(message), { status: 400 }, extra);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toPem = (der) => `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
const ha1 = (id, password) => crypto.createHash('sha256').update(`admin:${id}:${password}`).digest('hex');
const hostOf = (url) => { try { return new URL(url).host.toLowerCase(); } catch { return String(url || '').slice(0, 80); } };
const isLoopback = (h) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(h) || /\.localhost$/i.test(h);

// ---------- Code de raccordement ----------
function makeCode({ url, fp = null, name = '' }) {
  const o = { u: url, f: fp || null };
  if (name) o.n = String(name).slice(0, 60);
  return PREFIX + Buffer.from(JSON.stringify(o)).toString('base64url');
}
// → { url, origin, host (nom:port), hostname, token, fp, name } ; loopback : codes « localhost » permis (essais seulement)
function readCode(s, { loopback = false } = {}) {
  const raw = String(s || '').replace(/\s+/g, '');
  const bad = () => fail('Code de raccordement invalide : copiez-le en entier depuis l’espace client (il commence par YAXM1-)');
  if (!raw.startsWith(PREFIX) || raw.length > 800) throw bad();
  let o;
  try { o = JSON.parse(Buffer.from(raw.slice(PREFIX.length), 'base64url').toString('utf8')); } catch { throw bad(); }
  if (!o || typeof o !== 'object' || typeof o.u !== 'string' || !URL_RE.test(o.u) || (o.f !== null && !FP_RE.test(o.f || ''))) throw bad();
  const u = new URL(o.u);
  if (u.username || u.password) throw bad();
  if (!loopback && isLoopback(u.hostname)) {
    throw fail("Ce code désigne le PC de la plateforme lui-même (« localhost ») : un module ne peut pas le joindre. Ouvrez l’espace client par l'adresse ou le nom de la plateforme, puis créez une nouvelle adresse de raccordement (Modifier).");
  }
  return { url: o.u, origin: `https://${u.host}`, host: u.host.toLowerCase(), hostname: u.hostname.replace(/^\[|\]$/g, ''),
    token: URL_RE.exec(o.u)[2], fp: o.f, name: typeof o.n === 'string' ? o.n.slice(0, 60) : '' };
}

// ---------- Plateforme : joignable, et bien celle du code ----------
function netMessage(e) {
  const c = e.code || '';
  if (c === 'ECONNREFUSED') return 'La plateforme refuse la connexion : adresse ou port faux, ou plateforme arrêtée';
  if (c === 'ENOTFOUND' || c === 'EAI_AGAIN') return "Nom de la plateforme introuvable depuis ce réseau : vérifiez qu'il a accès à Internet";
  if (c === 'ETIMEDOUT' || c === 'ECONNRESET' || c === 'EHOSTUNREACH' || c === 'ENETUNREACH') return 'La plateforme ne répond pas : vérifiez Internet sur ce réseau, ou que la plateforme est en service';
  if (/ALTNAME/.test(c)) return "Le certificat de la plateforme ne porte pas le nom de cette adresse : le module le refuserait. Ouvrez l’espace client par l'adresse couverte par le certificat (Administration → Passerelles et intégrations → Accès à distance et HTTPS), puis créez une nouvelle adresse de raccordement.";
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|SIGNATURE/.test(c)) return "Certificat de la plateforme non reconnu : ce n'est pas la plateforme qui a donné ce code, ou la connexion est détournée. Rien n'a été écrit dans le module.";
  if (c === 'EPROTO' || /wrong version number|packet length/i.test(e.message || '')) return 'Cette adresse ne répond pas en HTTPS : le code doit venir de l’espace client ouvert en HTTPS';
  return e.message || 'Erreur réseau';
}
// ca : false = certificat non vérifié (lecture de l'autorité, vérifiée ensuite par son empreinte) ; PEM = cette autorité
// seule, nom vérifié ; null = autorités du système, nom vérifié
function httpsGet(origin, path, { ca = null, timeout = 10000, max = 2e4 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(path, origin);
    const opt = { method: 'GET', hostname: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || 443, path: u.pathname, agent: false,
      headers: { Accept: '*/*', 'User-Agent': 'Yaxaanaal-raccordement' } };
    if (ca === false) opt.rejectUnauthorized = false;
    else if (ca) opt.ca = ca;
    const req = https.request(opt, (res) => {
      const chunks = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > max) req.destroy(new Error('Réponse trop longue')); else chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    });
    req.setTimeout(timeout, () => req.destroy(Object.assign(new Error('délai dépassé'), { code: 'ETIMEDOUT' })));
    req.on('error', (e) => reject(Object.assign(new Error(netMessage(e)), { status: 502, code: e.code })));
    req.end();
  });
}
// → { pem (autorité à déposer, ou null), sslCa ('user_ca.pem' | 'ca.pem') }
async function checkPlatform(code) {
  if (code.fp) {
    const r = await httpsGet(code.origin, '/certificat/yaxaanaal-autorite.crt', { ca: false });
    if (r.status !== 200 || !r.body.length) throw fail("La plateforme n'a pas fourni son autorité de certification : vérifiez le code", { status: 502 });
    const fp = crypto.createHash('sha256').update(r.body).digest('base64url');
    if (fp !== code.fp) throw fail("L'autorité présentée ne correspond pas au code de raccordement : ce n'est pas la plateforme qui a donné ce code, ou la connexion est détournée. Rien n'a été écrit dans le module.", { status: 502 });
    try { new crypto.X509Certificate(r.body); } catch { throw fail('Autorité de la plateforme illisible', { status: 502 }); }
    const pem = toPem(r.body);
    if (pem.length > MAX_CA) throw fail('Autorité de la plateforme trop longue pour le module', { status: 502 });
    // Le certificat du serveur doit être signé par cette autorité et porter le nom de l'adresse, comme le vérifiera le module
    const v = await httpsGet(code.origin, '/certificat/info.json', { ca: pem });
    if (v.status !== 200) throw fail(`Réponse inattendue de la plateforme (code ${v.status})`, { status: 502 });
    return { pem, sslCa: 'user_ca.pem' };
  }
  const v = await httpsGet(code.origin, '/certificat/info.json', { ca: null });
  if (v.status !== 200) throw fail(`Réponse inattendue de la plateforme (code ${v.status})`, { status: 502 });
  return { pem: null, sslCa: 'ca.pem' };
}

// ---------- Module du réseau local ----------
// Identification sans mot de passe (/shelly), comme la recherche des modules
// Adresse sur un réseau local (privé ou lien local ; 127.0.0.1 en mode essai seulement)
function localIp(ip, loopback) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (loopback && a === 127);
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return localIp(v.slice(7), loopback);
  return /^fe[89ab]/.test(v) || /^f[cd]/.test(v) || (loopback && v === '::1');
}
// Le mot de passe et l'adresse de raccordement passent en HTTP simple : jamais vers une adresse hors du réseau local.
// Un nom est résolu une fois, puis l'adresse trouvée sert pour toute l'opération.
async function moduleAddress(a, loopback) {
  const m = a.match(/^\[([^\]]+)\](?::(\d+))?$/) || (a.split(':').length > 2 ? [a, a, ''] : a.match(/^([^:]+)(?::(\d+))?$/));
  if (!m) throw fail('Adresse du module invalide (exemple : 192.168.1.42)');
  let ip = m[1];
  if (!net.isIP(ip)) {
    try { ip = (await dns.lookup(ip)).address; } catch { throw fail(`Nom introuvable : ${m[1]}. Saisissez l'adresse IP du module.`, { status: 502 }); }
  }
  if (!localIp(ip, loopback)) throw fail(`L'adresse ${a} n'est pas sur un réseau local : le mot de passe et l'adresse de raccordement y passeraient en clair. Branchez ce PC au réseau du site et saisissez l'adresse locale du module.`);
  return (net.isIPv6(ip) ? `[${ip}]` : ip) + (m[2] ? `:${m[2]}` : '');
}
// o : { loopback, timeoutMs }
async function readModule(address, o = {}) {
  const raw = String(address || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!/^[A-Za-z0-9.\-[\]:]{1,80}$/.test(raw)) throw fail('Adresse du module invalide (exemple : 192.168.1.42)');
  const a = await moduleAddress(raw, Boolean(o.loopback));
  let j;
  try {
    const r = await fetch(`http://${a}/shelly`, { signal: AbortSignal.timeout(o.timeoutMs || 4000) });
    j = await r.json();
  } catch {
    throw fail(`Aucun module ne répond à l'adresse ${a} : vérifiez l'adresse, et que ce PC est sur le même réseau que le module`, { status: 502 });
  }
  if (!j || typeof j !== 'object' || (!j.gen && !j.type)) throw fail(`L'appareil à l'adresse ${a} n'est pas un module pris en charge`, { status: 502 });
  const gen = Number(j.gen) || 1;
  const [label, relays] = gen >= 2 ? MODELS[j.app] || [String(j.app || 'Module'), null] : [String(j.type || 'Module'), null];
  return { address: a, id: String(j.id || ''), mac: String(j.mac || '').toUpperCase(), gen, label, relays,
    authEnabled: Boolean(gen >= 2 ? j.auth_en : j.auth), supported: gen >= 2 && Boolean(j.id) };
}
function moduleClient(address, password) {
  return new ShellyClient({ host: address, password, timeoutMs: 6000, needPassword: 'Ce module a un mot de passe : saisissez-le' });
}
// Mot de passe refusé : un seul essai par demande, jamais de nouvel essai automatique
function authFail(e) {
  if (e.auth) return fail("Mot de passe du module refusé. Vérifiez-le avant de réessayer : l'outil ne fait qu'un essai par demande.", { status: 403 });
  return Object.assign(e, { status: e.status || 502 });
}

// Le défi d'authentification du module est son heure : au redémarrage, elle se règle par Internet et un mot de passe juste
// peut être refusé (1PM Gen3, 12 déc. 2026). Ces refus sont tolérés seulement ici, après des écritures faites avec ce mot de
// passe, espacés et en nombre limité.
const REFUS_MAX = 6;
async function apresRefus(client, t) {
  t.refus = (t.refus || 0) + 1;
  if (t.refus >= REFUS_MAX) {
    throw fail("Le module a redémarré mais refuse le mot de passe qu'il acceptait juste avant. Attendez une minute, regardez si l'équipement est en ligne dans l’espace client, puis recommencez si besoin.", { status: 403 });
  }
  client.challenge = null;
  await sleep(t.refusMs);
}
// Attente du redémarrage : le module cesse de répondre, ou son temps de marche repart de zéro, puis il répond de nouveau
async function waitRestart(client, before, t) {
  const { restartMs, pollMs } = t;
  const t0 = Date.now(); let down = false;
  while (Date.now() - t0 < restartMs) {
    await sleep(pollMs);
    try {
      const st = await client.callPost('Shelly.GetStatus');
      const up = Number(st?.sys?.uptime);
      if (down || (Number.isFinite(up) && Number.isFinite(before) && up < before)) return;
    } catch (e) { if (e.auth) await apresRefus(client, t); else down = true; }
  }
  throw fail("Le module n'a pas redémarré, ou ne répond plus. Débranchez-le et rebranchez-le, puis vérifiez son état dans l’espace client.", { status: 504 });
}

// Libellés en noms : ils se lisent aussi bien à venir, en cours, faits ou en échec
const STEPS = {
  raccorder: [
    ['plateforme', 'Vérification de la plateforme et de son certificat'],
    ['module', 'Identification du module et de son mot de passe'],
    ['motdepasse', 'Définition du mot de passe du module'],
    ['autorite', "Écriture de l'autorité de la plateforme"],
    ['adresse', "Écriture de l'adresse de raccordement"],
    ['redemarrage', 'Redémarrage du module'],
    ['connexion', 'Connexion du module à la plateforme']
  ],
  retablir: [
    ['module', 'Identification du module et de son mot de passe'],
    ['reglage', "Retour à l'ancien réglage"],
    ['motdepasse', "Retrait du mot de passe défini par l'outil"],
    ['redemarrage', 'Redémarrage du module']
  ]
};
// Un vrai module réessaie sa liaison environ toutes les 55 s, sans allonger l'écart (Mini 1PM Gen3 2.2.1, 11 déc. 2026) :
// 3 min laissent trois essais après le redémarrage.
const TIMING = { restartMs: 90000, connectMs: 180000, pollMs: 2000, refusMs: 5000 };

// o : { address, code, password, newPassword, replace, store, loopback, timing } ; ui : { start, done, skip } (étapes)
// store : { get(id), put(id, rec), drop(id) } ; ancien réglage : { id, mac, label, address, platform, name, ws, passwordAdded,
// startedAt, linkedAt }. Le jeton n'est jamais gardé (seulement le nom de la plateforme).
async function raccorder(o, ui) {
  const t = { ...TIMING, ...(o.timing || {}) };
  const code = readCode(o.code, { loopback: o.loopback });
  ui.start('plateforme');
  const plat = await checkPlatform(code);
  ui.done('plateforme');

  ui.start('module');
  const info = await readModule(o.address, { loopback: o.loopback });
  if (!info.supported) throw fail('Module de première génération : il ne sait pas se raccorder par Internet');
  const setPw = !info.authEnabled;
  if (setPw) {
    const p = String(o.newPassword || '');
    if (p.length < 8 || p.length > 64) throw fail("Ce module n'a pas de mot de passe : définissez-en un, de 8 à 64 caractères (n'importe qui sur le réseau du site pourrait sinon le régler).", { needPassword: true });
    if (o.newPassword2 !== undefined && o.newPassword2 !== p) throw fail('Les deux mots de passe saisis sont différents', { needPassword: true });
  } else if (!o.password) throw fail('Ce module a un mot de passe : saisissez-le', { status: 403 });
  const client = moduleClient(info.address, setPw ? '' : o.password);
  let ws, mqtt = null;
  try { ws = await client.callPost('Ws.GetConfig'); } catch (e) { throw authFail(e); }
  try { mqtt = await client.callPost('Mqtt.GetConfig'); } catch (e) { if (e.auth) throw authFail(e); }
  if (plat.pem && mqtt && mqtt.enable && mqtt.ssl_ca === 'user_ca.pem') {
    throw fail("Ce module se sert déjà de sa propre autorité pour MQTT : la remplacer couperait MQTT. Raccordement arrêté, rien n'a été modifié.");
  }
  const other = ws && ws.enable && ws.server ? hostOf(ws.server) : null;
  if (other && other !== code.host && !o.replace) {
    throw fail(`Ce module envoie déjà ses données à un autre serveur (${other}). Cochez « Remplacer ce réglage » pour continuer : l'ancien réglage sera gardé sur ce PC.`, { needReplace: other, status: 409 });
  }
  ui.done('module');

  // Ancien réglage gardé avant la première écriture. Un nouveau raccordement du même module garde le réglage d'origine.
  const prev = o.store.get(info.id);
  const rec = { id: info.id, mac: info.mac, label: info.label, address: info.address, platform: code.host, name: code.name,
    ws: prev ? prev.ws : { enable: Boolean(ws?.enable), server: ws?.server ?? null, ssl_ca: ws?.ssl_ca ?? null },
    passwordAdded: prev ? prev.passwordAdded : setPw, startedAt: Date.now(), linkedAt: null };
  o.store.put(info.id, rec);

  try {
    if (setPw) {
      ui.start('motdepasse');
      await client.callPost('Shelly.SetAuth', { user: 'admin', realm: info.id, ha1: ha1(info.id, o.newPassword) });
      client.password = o.newPassword; client.challenge = null;
      ui.done('motdepasse');
    } else ui.skip('motdepasse');
    if (plat.pem) {
      ui.start('autorite');
      await client.callPost('Shelly.PutUserCA', { data: plat.pem, append: false });
      ui.done('autorite');
    } else ui.skip('autorite');
    ui.start('adresse');
    await client.callPost('Ws.SetConfig', { config: { enable: true, server: code.url, ssl_ca: plat.sslCa } });
    ui.done('adresse');

    ui.start('redemarrage');
    const st = await client.callPost('Shelly.GetStatus');
    await client.callPost('Shelly.Reboot', {});
    await waitRestart(client, Number(st?.sys?.uptime), t);
    ui.done('redemarrage');
  } catch (e) { throw authFail(e); }

  ui.start('connexion');
  const t0 = Date.now();
  while (Date.now() - t0 < t.connectMs) {
    let s = null;
    try { s = await client.callPost('Ws.GetStatus'); } catch (e) { if (e.auth) await apresRefus(client, t); }
    if (s && s.connected === true) {
      rec.linkedAt = Date.now(); o.store.put(info.id, rec);
      ui.done('connexion');
      return { id: info.id, label: info.label, address: info.address, name: code.name };
    }
    await sleep(t.pollMs);
  }
  throw fail("Le module a redémarré mais ne se connecte pas à la plateforme. Causes possibles : pas d'accès à Internet sur ce réseau, adresse remplacée entre-temps dans l’espace client (créez un nouveau code), heure du module pas encore à jour. L'ancien réglage reste gardé sur ce PC.", { status: 504 });
}

// Ws.GetConfig rend server: null quand rien n'est réglé, mais Ws.SetConfig refuse null (« Invalid argument 'server': string
// is expected! », Mini 1PM Gen3 2.2.1, 11 déc. 2026) : chaîne vide à la place, que ce module accepte et rend null ; si un
// module la refusait, l'adresse écrite par l'outil resterait, liaison désactivée.
async function restoreWs(client, ws) {
  const base = { enable: ws.enable === true, ssl_ca: ws.ssl_ca ?? 'ca.pem' };
  if (typeof ws.server === 'string') return client.callPost('Ws.SetConfig', { config: { ...base, server: ws.server } });
  try { return await client.callPost('Ws.SetConfig', { config: { ...base, server: '' } }); } catch (e) {
    if (e.auth || !/server/i.test(e.message || '')) throw e;
  }
  return client.callPost('Ws.SetConfig', { config: base });
}

// Rétablit le réglage Ws gardé, retire le mot de passe si l'outil l'avait défini (sinon un logiciel qui lisait le module
// sans mot de passe ne le joindrait plus), redémarre, oublie le réglage gardé. L'autorité reste dans le module : rien ne
// dit qu'il n'en avait pas une avant.
async function retablir(o, ui) {
  const t = { ...TIMING, ...(o.timing || {}) };
  ui.start('module');
  const info = await readModule(o.address, { loopback: o.loopback });
  const rec = info.id ? o.store.get(info.id) : null;
  if (!rec) throw fail("Aucun réglage gardé sur ce PC pour ce module : il n'a pas été raccordé avec cet outil, ou son réglage a déjà été rétabli.", { status: 404 });
  if (info.authEnabled && !o.password) throw fail('Ce module a un mot de passe : saisissez-le', { status: 403 });
  const client = moduleClient(info.address, info.authEnabled ? o.password : '');
  try { await client.callPost('Ws.GetConfig'); } catch (e) { throw authFail(e); }
  ui.done('module');
  try {
    ui.start('reglage');
    await restoreWs(client, rec.ws);
    ui.done('reglage');
    if (rec.passwordAdded && info.authEnabled) {
      ui.start('motdepasse');
      await client.callPost('Shelly.SetAuth', { user: 'admin', realm: info.id, ha1: null });
      client.password = ''; client.challenge = null;
      ui.done('motdepasse');
    } else ui.skip('motdepasse');
    ui.start('redemarrage');
    const st = await client.callPost('Shelly.GetStatus');
    await client.callPost('Shelly.Reboot', {});
    await waitRestart(client, Number(st?.sys?.uptime), t);
    ui.done('redemarrage');
  } catch (e) { throw authFail(e); }
  o.store.drop(info.id);
  return { id: info.id, label: info.label, address: info.address };
}

module.exports = { makeCode, readCode, checkPlatform, readModule, raccorder, retablir, STEPS, PREFIX, ha1, hostOf, isLoopback, localIp, netMessage };
