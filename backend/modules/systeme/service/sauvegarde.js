// Sauvegarde et restauration chiffrées de la passerelle, sans dépendance.
//
// Une seule « phrase de sauvegarde », jamais gardée par la passerelle :
// - la passerelle garde une clé publique X25519 (config.backup.key.publicKey) : elle chiffre seule, sans la phrase, les
//   sauvegardes manuelles et automatiques ;
// - la clé privée est scellée par la phrase (scrypt N=2^17 → AES-256-GCM) et recopiée dans chaque fichier : une sauvegarde
//   se restaure avec le seul fichier et la phrase, même sur un PC neuf. Phrase perdue : sauvegardes illisibles.
//
// Fichier .yaxsave : « YAXSAVE1 » · longueur de l'en-tête (4 octets) · en-tête JSON (sans nom ni donnée du site) · contenu
// chiffré (AES-256-GCM, clé = HKDF-SHA256 de l'échange X25519 avec une clé éphémère) · étiquette GCM (16 octets).
// L'en-tête entier est authentifié (AAD). Contenu : archive JSON compressée (gzip) { format, v, createdAt, reason, by, site,
// host, files: [{ path, data (base64) }] } : config.json et tout le dossier des données, sauf ce qui se refait seul.
'use strict';
const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const { writeAtomic } = require('../../../core/repository/fichiers');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { promisify } = require('util');

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const MAGIC = Buffer.from('YAXSAVE1');
const FORMAT = 'yaxaanaal-sauvegarde';
const SCRYPT = { N: 131072, r: 8, p: 1 }, MAXMEM = 256 * 1024 * 1024;
const MIN_PHRASE = 12;
const DAY = 86400000;
const AUTO_RE = /^yaxaanaal-auto-[a-z0-9-]+-\d{4}-\d{2}-\d{2}-\d{4}\.yaxsave$/;
const FILE_RE = /^yaxaanaal-[a-z0-9-]+-\d{4}-\d{2}-\d{2}-\d{4}\.yaxsave$/;
const httpError = (status, message) => Object.assign(new Error(message), { status });
const b64 = (b) => Buffer.from(b).toString('base64');
const unb64 = (s) => Buffer.from(String(s || ''), 'base64');
const pad = (n) => String(n).padStart(2, '0');
const stamp = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`; };
const slug = (s) => String(s || 'site').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'site';
const frDate = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const size = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024)).toLocaleString('fr-FR')} ko` : `${(n / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`);

// ---------- Phrase et clé ----------
function checkPhrase(phrase) {
  const p = String(phrase ?? '');
  if (p.normalize('NFC').length < MIN_PHRASE) throw httpError(400, `Phrase trop courte : ${MIN_PHRASE} caractères au moins (par exemple trois ou quatre mots)`);
  if (p.length > 200) throw httpError(400, 'Phrase trop longue (200 caractères au plus)');
  return p;
}
function scryptKey(phrase, salt, { N, r, p }) {
  return new Promise((ok, ko) => crypto.scrypt(String(phrase).normalize('NFC'), salt, 32, { N, r, p, maxmem: MAXMEM }, (e, k) => (e ? ko(e) : ok(k))));
}
const keyIdOf = (pubDer) => { const h = crypto.createHash('sha256').update(pubDer).digest('hex').slice(0, 8).toUpperCase(); return `${h.slice(0, 4)}-${h.slice(4)}`; };

// Nouvelle clé : paire X25519, clé privée scellée par la phrase (la clé publique est authentifiée avec elle)
async function makeKey(phrase) {
  checkPhrase(phrase);
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }), priv = privateKey.export({ type: 'pkcs8', format: 'der' });
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', await scryptKey(phrase, salt, SCRYPT), iv);
  c.setAAD(pub);
  const data = Buffer.concat([c.update(priv), c.final()]);
  return { keyId: keyIdOf(pub), publicKey: b64(pub), sealed: { kdf: 'scrypt', ...SCRYPT, salt: b64(salt), iv: b64(iv), tag: b64(c.getAuthTag()), data: b64(data) } };
}
// Clé privée retrouvée avec la phrase (403 si la phrase est fausse)
async function unseal(key, phrase) {
  const s = key?.sealed;
  const okParams = s && s.kdf === 'scrypt' && [16384, 32768, 65536, 131072].includes(s.N) && s.r >= 1 && s.r <= 8 && s.p >= 1 && s.p <= 2;
  if (!okParams) throw httpError(400, 'Clé de la sauvegarde illisible');
  const k = await scryptKey(phrase, unb64(s.salt), s);
  const d = crypto.createDecipheriv('aes-256-gcm', k, unb64(s.iv));
  d.setAAD(unb64(key.publicKey));
  d.setAuthTag(unb64(s.tag));
  try { return crypto.createPrivateKey({ key: Buffer.concat([d.update(unb64(s.data)), d.final()]), format: 'der', type: 'pkcs8' }); }
  catch { throw httpError(403, 'Phrase de sauvegarde incorrecte'); }
}
const aesKey = (shared, iv) => Buffer.from(crypto.hkdfSync('sha256', shared, iv, Buffer.from('yaxaanaal-sauvegarde-v1'), 32));

// ---------- Fichier chiffré ----------
async function seal(archive, key) {
  const plain = await gzip(Buffer.from(JSON.stringify(archive)), { level: 6 });
  const eph = crypto.generateKeyPairSync('x25519');
  const shared = crypto.diffieHellman({ privateKey: eph.privateKey, publicKey: crypto.createPublicKey({ key: unb64(key.publicKey), format: 'der', type: 'spki' }) });
  const iv = crypto.randomBytes(12);
  const header = Buffer.from(JSON.stringify({ format: FORMAT, v: 1, alg: 'X25519-HKDF-SHA256-AES-256-GCM', createdAt: archive.createdAt, reason: archive.reason,
    keyId: key.keyId, key: { publicKey: key.publicKey, sealed: key.sealed }, eph: b64(eph.publicKey.export({ type: 'spki', format: 'der' })), iv: b64(iv) }));
  const len = Buffer.alloc(4); len.writeUInt32BE(header.length);
  const aad = Buffer.concat([MAGIC, len, header]);
  const c = crypto.createCipheriv('aes-256-gcm', aesKey(shared, iv), iv);
  c.setAAD(aad);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([aad, body, c.getAuthTag()]);
}
function readHeader(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 40 || !buf.subarray(0, 8).equals(MAGIC)) throw httpError(400, "Ce fichier n'est pas une sauvegarde Yaxaanaal");
  const n = buf.readUInt32BE(8);
  if (n > 65536 || 12 + n + 16 > buf.length) throw httpError(400, 'Sauvegarde tronquée ou abîmée');
  let header;
  try { header = JSON.parse(buf.subarray(12, 12 + n).toString('utf8')); } catch { throw httpError(400, 'Sauvegarde abîmée (en-tête illisible)'); }
  if (header.format !== FORMAT) throw httpError(400, "Ce fichier n'est pas une sauvegarde Yaxaanaal");
  if (header.v !== 1) throw httpError(400, 'Sauvegarde faite par une version plus récente de Yaxaanaal : mettez la passerelle à jour');
  return { header, aad: buf.subarray(0, 12 + n), body: buf.subarray(12 + n, buf.length - 16), tag: buf.subarray(buf.length - 16) };
}
// Ouverture : phrase → clé privée → clé du contenu → archive vérifiée
async function open(buf, phrase) {
  const { header, aad, body, tag } = readHeader(buf);
  if (!header.key?.publicKey || header.keyId !== keyIdOf(unb64(header.key.publicKey))) throw httpError(400, 'Sauvegarde abîmée (clé)');
  const priv = await unseal(header.key, phrase);
  let plain;
  try {
    const shared = crypto.diffieHellman({ privateKey: priv, publicKey: crypto.createPublicKey({ key: unb64(header.eph), format: 'der', type: 'spki' }) });
    const iv = unb64(header.iv), d = crypto.createDecipheriv('aes-256-gcm', aesKey(shared, iv), iv);
    d.setAAD(aad); d.setAuthTag(tag);
    plain = Buffer.concat([d.update(body), d.final()]);
  } catch { throw httpError(400, 'Sauvegarde abîmée ou modifiée : elle ne peut pas être restaurée'); }
  let archive;
  try { archive = JSON.parse((await gunzip(plain)).toString('utf8')); } catch { throw httpError(400, 'Sauvegarde abîmée (contenu illisible)'); }
  checkArchive(archive);
  return { header, archive };
}

// ---------- Contenu ----------
// Chemins permis : config.json et data/… (lettres, chiffres, . _ - @ espace), jamais « .. » ni chemin absolu
function checkPath(p) {
  if (p === 'config.json') return true;
  return typeof p === 'string' && p.length < 300 && /^data\/[A-Za-z0-9._@ -][A-Za-z0-9._@ \/-]*$/.test(p) && !p.split('/').some((s) => s === '..' || s === '.' || s === '') ;
}
function checkArchive(a) {
  if (!a || a.format !== FORMAT || a.v !== 1 || !Array.isArray(a.files)) throw httpError(400, 'Sauvegarde abîmée (contenu inattendu)');
  const seen = new Set();
  for (const f of a.files) {
    if (!checkPath(f.path) || seen.has(f.path) || typeof f.data !== 'string') throw httpError(400, `Sauvegarde refusée : chemin interdit (${String(f.path).slice(0, 60)})`);
    seen.add(f.path);
  }
  const cfg = fileOf(a, 'config.json');
  let c; try { c = JSON.parse(cfg.toString('utf8')); } catch { c = null; }
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw httpError(400, 'Sauvegarde sans configuration lisible');
  return a;
}
const fileOf = (a, p) => { const f = a.files.find((x) => x.path === p); return f ? unb64(f.data) : null; };
const jsonOf = (a, p) => { try { return JSON.parse(fileOf(a, p)?.toString('utf8') ?? 'null'); } catch { return null; } };
// Résumé affiché avant de restaurer : chiffres seulement (aucun nom de personne)
function summarize(a, header = null) {
  const c = jsonOf(a, 'config.json') || {}, people = jsonOf(a, 'data/acces/utilisateurs.json'), accounts = jsonOf(a, 'data/comptes.json');
  const n = (x) => (Array.isArray(x) ? x.length : 0);
  return {
    createdAt: a.createdAt, reason: a.reason || 'manuelle', keyId: header?.keyId || null, site: c.siteName || 'Site principal',
    devices: n(c.devices), cameras: n(c.cameras), alarms: n(c.alarms), terminals: n(c.accessTerminals), scenarios: n(c.scenarios),
    recipients: n(c.notifications?.recipients), accounts: n(accounts?.accounts), people: n(people),
    https: a.files.some((f) => f.path === 'data/tls/ca.key' || f.path === 'data/tls/custom.key'),
    files: a.files.length, bytes: a.files.reduce((s, f) => s + Math.floor(f.data.length * 3 / 4), 0)
  };
}
// Ce qui ne se sauvegarde pas : refait au démarrage (go2rtc, certificat du serveur), code de mise en service (propre au boîtier),
// état des sauvegardes, temporaires, images de détection, plans 3D et photos des pièces (volumineux, et rien de l'intérieur d'un lieu
// ne part par Telegram ou e-mail avec une sauvegarde automatique),
// copies d'avant une restauration
const PENDING = 'restauration-en-attente.gz';
const skipData = (rel) => rel === 'go2rtc.json' || rel === 'mise-en-service.json' || rel === 'sauvegarde.json' || rel === 'restauration.json' || rel === '.gitkeep' || rel === 'stockage.id' || rel === PENDING
  || /^detections\/images(\/|$)/.test(rel) || /^intrusions\/images(\/|$)/.test(rel) || /^jumeaux(\/|$)/.test(rel) || /^tls\/server\./.test(rel) || /\.tmp$/.test(rel) || /\.yaxsave$/.test(rel) || /^avant-restauration-/.test(rel) || /^restauration-echec-/.test(rel);
function collect(configPath, dataDir) {
  const files = [{ path: 'config.json', data: depot.lire(configPath) }];
  const walk = (dir, rel) => {
    let names = [];
    try { names = fs.readdirSync(dir).sort(); } catch { return; }
    for (const name of names) {
      const r = rel ? `${rel}/${name}` : name, full = path.join(dir, name);
      if (skipData(r)) continue;
      let st; try { st = fs.lstatSync(full); } catch { continue; }
      if (st.isSymbolicLink() || (st.isFile() && depot.gere(full))) continue;
      if (st.isDirectory()) walk(full, r);
      else if (st.isFile() && checkPath(`data/${r}`)) files.push({ path: `data/${r}`, data: fs.readFileSync(full) });
    }
  };
  walk(dataDir, '');
  files.push(...depot.instantane().filter((x) => !skipData(x.path.slice(5)) && checkPath(x.path)));
  return files;
}

// ---------- Restauration ----------
// Les données actuelles sont déplacées dans data/avant-restauration-<date>/ (rien n'est effacé) ; la configuration restaurée
// garde le port et le dossier des données de cette passerelle-ci. En cas d'échec, tout est remis comme avant.
// Plans 3D et photos : hors du fichier de sauvegarde, donc laissés en place par une restauration (leurs fiches, elles, sont restaurées)
const kept = (name) => name === 'stockage.id' || name === 'jumeaux' || name.startsWith('avant-restauration-') || name.startsWith('restauration-echec-') || name === PENDING;
// Nom libre dans un dossier : base, puis base-2, base-3…
function freeName(dir, base, ext = '') {
  let name = `${base}${ext}`;
  for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `${base}-${i}${ext}`;
  return name;
}
function move(from, to) {
  try { fs.renameSync(from, to); return; } catch { /* Windows : fichier ouvert */ }
  fs.cpSync(from, to, { recursive: true });
  fs.rmSync(from, { recursive: true, force: true });
}
function applyRestore(archive, { configPath, dataDir, by = '', at = Date.now() }) {
  checkArchive(archive);
  const raw = (() => { try { return fs.readFileSync(configPath); } catch { return null; } })();
  const current = (() => { try { return JSON.parse(raw); } catch { return {}; } })();
  const cfg = JSON.parse(fileOf(archive, 'config.json').toString('utf8'));
  for (const k of ['port', 'dataDir']) { if (k in current) cfg[k] = current[k]; else delete cfg[k]; }
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const safetyName = freeName(dataDir, `avant-restauration-${stamp(at)}`), safety = path.join(dataDir, safetyName);
  fs.mkdirSync(safety, { mode: 0o700 });
  const moved = [];
  try {
    for (const name of fs.readdirSync(dataDir)) if (!kept(name)) { move(path.join(dataDir, name), path.join(safety, name)); moved.push(name); }
    if (raw) writeAtomic(path.join(safety, 'config.json'), raw, { mode: 0o600 });
    const root = path.resolve(dataDir) + path.sep;
    for (const f of archive.files) {
      if (f.path === 'config.json') continue;
      const dest = path.resolve(dataDir, f.path.slice(5));
      if (!dest.startsWith(root) || kept(path.relative(dataDir, dest).split(path.sep)[0])) throw httpError(400, 'Chemin interdit');
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
      writeAtomic(dest, unb64(f.data), { mode: 0o600 });
    }
    writeAtomic(path.join(dataDir, 'restauration.json'), JSON.stringify({ at, from: archive.createdAt, site: archive.site || '', by, safety: safetyName }), { mode: 0o600 });
    writeAtomic(configPath, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  } catch (e) {
    // retour à l'état d'avant : fichiers restaurés retirés, données et configuration remises
    for (const name of fs.readdirSync(dataDir)) if (!kept(name)) { try { fs.rmSync(path.join(dataDir, name), { recursive: true, force: true }); } catch { /* suivant */ } }
    for (const name of moved) { try { move(path.join(safety, name), path.join(dataDir, name)); } catch { /* reste dans la copie */ } }
    if (raw) { try { writeAtomic(configPath, raw, { mode: 0o600 }); } catch { /* inchangé */ } }
    try { fs.rmSync(path.join(safety, 'config.json'), { force: true }); fs.rmdirSync(safety); } catch { /* copie gardée */ }
    throw e;
  }
  return { safety: safetyName };
}
// Dépose l'archive vérifiée : elle sera posée au prochain démarrage (applyPending), avant toute lecture des données
function stageRestore(archive, { dataDir, by = '' }) {
  checkArchive(archive);
  const file = path.join(dataDir, PENDING);
  writeAtomic(file, zlib.gzipSync(Buffer.from(JSON.stringify({ by, at: Date.now(), archive }))), { mode: 0o600 });
}
// Au démarrage de server.js, avant de lire config.json et les données : pose une restauration en attente.
// Échec : rien n'est changé, l'archive est mise de côté (restauration-echec-<date>.gz) pour ne pas recommencer à chaque démarrage.
function applyPending({ configPath, dataDir }) {
  const file = path.join(dataDir, PENDING);
  if (!fs.existsSync(file)) return null;
  try {
    const p = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
    const r = applyRestore(p.archive, { configPath, dataDir, by: p.by || '', at: Date.now() });
    fs.unlinkSync(file);
    return { ok: true, ...r };
  } catch (e) {
    const aside = freeName(dataDir, `restauration-echec-${stamp(Date.now())}`, '.gz');
    try { fs.renameSync(file, path.join(dataDir, aside)); } catch { try { fs.unlinkSync(file); } catch { /* lecture seule */ } }
    try { writeAtomic(path.join(dataDir, 'restauration.json'), JSON.stringify({ at: Date.now(), error: e.message, aside }), { mode: 0o600 }); } catch { /* lecture seule */ }
    return { ok: false, error: e.message };
  }
}

// ---------- Gestion dans la passerelle ----------
class BackupManager {
  constructor({ config, save, configPath, dataDir, logEvent = () => {}, notifier = null }) {
    Object.assign(this, { config, saveConfig: save, configPath, dataDir, logEvent, notifier });
    this.stateFile = path.join(dataDir, 'sauvegarde.json');
    try { this.state = JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); } catch { this.state = {}; }
    this.running = null;
    this.staged = new Map(); // jeton → { archive, header, owner, until }
    this.fails = []; // phrases refusées (5 en 15 min → pause de 5 min)
    this.lockedUntil = 0;
  }
  saveState() {
    try { writeAtomic(this.stateFile, JSON.stringify(this.state, null, 2), { mode: 0o600 }); }
    catch (e) { console.error(`Sauvegarde : état non enregistré (${e.message})`); }
  }
  get key() { return this.config.backup?.key || null; }
  site() { return this.config.siteName || 'Site principal'; }
  defaultDir() { return path.join(path.dirname(path.resolve(this.configPath)), 'sauvegardes'); }
  auto() {
    const a = this.config.backup?.auto || {};
    return { enabled: a.enabled === true, frequency: a.frequency === 'daily' ? 'daily' : 'weekly', hour: Number.isInteger(a.hour) && a.hour >= 0 && a.hour <= 23 ? a.hour : 3,
      keep: Number.isInteger(a.keep) && a.keep >= 1 && a.keep <= 60 ? a.keep : 8, dir: typeof a.dir === 'string' ? a.dir : '' };
  }
  dir() { return this.auto().dir || this.defaultDir(); }

  // Phrase : nouvelle clé (les sauvegardes déjà faites gardent l'ancienne phrase)
  async setPhrase(phrase, by) {
    const had = this.key;
    const key = { ...(await makeKey(phrase)), createdAt: Date.now() };
    this.config.backup = { ...(this.config.backup || {}), key };
    this.saveConfig();
    this.logEvent('sauvegarde', 'site', had ? 'Nouvelle phrase de sauvegarde' : 'Phrase de sauvegarde choisie', `clé n° ${key.keyId}${had ? ` (remplace la clé n° ${had.keyId})` : ''}`, by);
    return key;
  }
  async checkPhrase(phrase) {
    if (!this.key) throw httpError(409, "Aucune phrase de sauvegarde n'a encore été choisie");
    await this.guard(() => unseal(this.key, phrase));
    return true;
  }
  // Limite les essais de phrase (une phrase se devine hors ligne sur un fichier volé, mais pas ici)
  async guard(fn) {
    const now = Date.now();
    if (this.lockedUntil > now) throw httpError(423, `Trop de phrases refusées : nouvel essai possible dans ${Math.ceil((this.lockedUntil - now) / 60000)} min`);
    try { return await fn(); }
    catch (e) {
      if (e.status === 403) {
        this.fails = this.fails.filter((t) => now - t < 15 * 60000).concat(now);
        if (this.fails.length >= 5) { this.lockedUntil = now + 5 * 60000; this.fails = []; this.logEvent('sauvegarde', 'admin', 'Phrase de sauvegarde refusée 5 fois', 'essais suspendus 5 min'); }
      }
      throw e;
    }
  }

  // Sauvegarde (en mémoire) : { name, buffer, summary }
  async create({ reason = 'manuelle', by = '' } = {}) {
    if (!this.key) throw httpError(409, "Choisissez d'abord la phrase de sauvegarde");
    const createdAt = Date.now();
    const files = collect(this.configPath, this.dataDir).map((f) => ({ path: f.path, data: b64(f.data) }));
    const archive = { format: FORMAT, v: 1, createdAt, reason, by, site: this.site(), host: os.hostname(), node: process.version, files };
    const buffer = await seal(archive, this.key);
    const name = `yaxaanaal-${reason === 'auto' ? 'auto-' : ''}${slug(this.site())}-${stamp(createdAt)}.yaxsave`;
    return { name, buffer, summary: summarize(archive, { keyId: this.key.keyId }) };
  }
  async download(by) {
    const b = await this.create({ reason: 'manuelle', by });
    this.state.lastManual = { at: Date.now(), size: b.buffer.length, keyId: this.key.keyId };
    this.saveState();
    this.logEvent('sauvegarde', 'site', 'Sauvegarde téléchargée', `${size(b.buffer.length)} · clé n° ${this.key.keyId}`, by);
    return b;
  }

  // ---------- Sauvegardes automatiques ----------
  checkAuto(b) {
    const cur = this.auto(), out = { ...cur };
    if ('enabled' in b) out.enabled = Boolean(b.enabled);
    if ('frequency' in b) { if (!['daily', 'weekly'].includes(b.frequency)) throw httpError(400, 'Fréquence inconnue (chaque jour ou chaque semaine)'); out.frequency = b.frequency; }
    if ('hour' in b) { const h = Number(b.hour); if (!Number.isInteger(h) || h < 0 || h > 23) throw httpError(400, 'Heure invalide (0 à 23)'); out.hour = h; }
    if ('keep' in b) { const k = Number(b.keep); if (!Number.isInteger(k) || k < 1 || k > 60) throw httpError(400, 'Nombre de sauvegardes à garder invalide (1 à 60)'); out.keep = k; }
    if ('dir' in b) {
      const d = String(b.dir || '').trim();
      if (d && !path.isAbsolute(d)) throw httpError(400, 'Dossier : chemin complet attendu (ex. /media/cle-usb/yaxaanaal ou D:\\Sauvegardes)');
      const abs = d ? path.resolve(d) : '';
      const data = path.resolve(this.dataDir);
      if (abs && (abs === data || abs.startsWith(data + path.sep))) throw httpError(400, 'Dossier refusé : il doit être en dehors du dossier des données');
      out.dir = abs;
    }
    if (out.enabled && !this.key) throw httpError(409, "Choisissez d'abord la phrase de sauvegarde");
    if (out.enabled) this.checkDir(out.dir || this.defaultDir());
    return out;
  }
  checkDir(dir) {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const t = path.join(dir, `.essai-${process.pid}`);
      fs.writeFileSync(t, 'ok'); fs.unlinkSync(t);
    } catch (e) { throw httpError(400, `Dossier des sauvegardes inaccessible (${e.code || e.message}) : vérifiez qu'il existe et que la passerelle peut y écrire`); }
  }
  setAuto(b, by) {
    const next = this.checkAuto(b), before = this.auto();
    if (JSON.stringify(next) === JSON.stringify(before)) return this.auto();
    this.config.backup = { ...(this.config.backup || {}), auto: next };
    this.saveConfig();
    this.logEvent('sauvegarde', 'site', next.enabled ? 'Sauvegardes automatiques réglées' : 'Sauvegardes automatiques arrêtées',
      next.enabled ? `${this.describe(next)} · ${next.keep} gardées · ${next.dir || this.defaultDir()}` : '', by);
    return this.auto();
  }
  describe(a = this.auto()) { return `${a.frequency === 'daily' ? 'chaque jour' : 'chaque lundi'} à ${pad(a.hour)} h`; }
  // Dernier créneau prévu à `now` ou avant (le lundi pour une sauvegarde par semaine), et le suivant
  slot(now = Date.now(), next = false) {
    const a = this.auto(), d = new Date(now);
    d.setHours(a.hour, 0, 0, 0);
    if (a.frequency === 'weekly') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // lundi de la semaine
    let t = d.getTime();
    const step = a.frequency === 'weekly' ? 7 : 1;
    if (t > now) { const p = new Date(t); p.setDate(p.getDate() - step); t = p.getTime(); }
    if (!next) return t;
    const n = new Date(t); n.setDate(n.getDate() + step); return n.getTime();
  }
  // Toutes les 5 min : le créneau passé est fait une seule fois (rattrapé au démarrage si la passerelle était arrêtée)
  tick(now = Date.now()) {
    const a = this.auto();
    if (!a.enabled || !this.key || this.running) return null;
    const slot = this.slot(now);
    if (slot <= (this.state.lastSlot || 0)) return null;
    this.state.lastSlot = slot; this.saveState(); // une seule tentative par créneau, même en échec
    return this.runAuto('');
  }
  runAuto(by = '') {
    if (this.running) return this.running;
    this.running = (async () => {
      const at = Date.now(), dir = this.dir();
      try {
        this.checkDir(dir);
        const b = await this.create({ reason: 'auto', by });
        const file = path.join(dir, b.name);
        writeAtomic(file, b.buffer, { mode: 0o600 });
        const removed = this.rotate(dir);
        const sent = await this.send(b).catch((e) => ({ error: e.message }));
        this.state.lastAuto = { at, ok: true, file: b.name, size: b.buffer.length, keyId: this.key.keyId, sent };
        this.state.lastOk = at;
        this.saveState();
        this.logEvent('sauvegarde', 'site', 'Sauvegarde automatique faite', [size(b.buffer.length), removed ? `${removed} ancienne${removed > 1 ? 's' : ''} retirée${removed > 1 ? 's' : ''}` : '',
          sent?.recipients ? `envoyée à ${sent.sent} destinataire${sent.sent > 1 ? 's' : ''} sur ${sent.recipients}` : ''].filter(Boolean).join(' · '), by);
        return this.state.lastAuto;
      } catch (e) {
        this.state.lastAuto = { at, ok: false, error: e.message };
        this.saveState();
        this.logEvent('sauvegarde', 'admin', 'Sauvegarde automatique impossible', e.message, by);
        throw e;
      } finally { this.running = null; }
    })();
    return this.running;
  }
  // Garde les N dernières sauvegardes automatiques du dossier (les autres fichiers ne sont jamais touchés)
  rotate(dir) {
    const keep = this.auto().keep;
    const list = this.files(dir).filter((f) => f.auto);
    let n = 0;
    for (const f of list.slice(keep)) { try { fs.unlinkSync(path.join(dir, f.name)); n++; } catch { /* déjà retiré */ } }
    return n;
  }
  files(dir = this.dir()) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return []; }
    return names.filter((n) => FILE_RE.test(n)).map((n) => {
      try { const st = fs.statSync(path.join(dir, n)); return { name: n, size: st.size, at: st.mtimeMs, auto: AUTO_RE.test(n) }; } catch { return null; }
    }).filter(Boolean).sort((a, b) => b.at - a.at);
  }
  readFile(name) {
    if (!FILE_RE.test(String(name))) throw httpError(404, 'Sauvegarde inconnue');
    try { return fs.readFileSync(path.join(this.dir(), name)); } catch { throw httpError(404, 'Sauvegarde inconnue'); }
  }
  // Envoi aux destinataires qui ont coché « Sauvegardes » (Telegram, e-mail) : message sans nom ni adresse IP
  async send(b) {
    if (!this.notifier) return null;
    const site = this.site(), when = frDate(b.summary.createdAt);
    const text = `Sauvegarde chiffrée de la passerelle du ${when} (${size(b.buffer.length)}, clé n° ${this.key.keyId}). Elle ne s'ouvre qu'avec la phrase de sauvegarde. Gardez ce fichier : il sert à remplacer le PC de la passerelle sans tout ressaisir.`;
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    return this.notifier.sendBackup({
      subject: `[Yaxaanaal] Sauvegarde chiffrée · ${site}`, text: `${text}\n\n${site}`, html: `<b>Sauvegarde chiffrée</b>\n${esc(text)}\n\n<i>${esc(site)}</i>`,
      file: { name: b.name, type: 'application/octet-stream', buffer: b.buffer }
    });
  }
  // Alertes (À traiter, envoi des alertes) : échec, ou plus de sauvegarde réussie depuis deux créneaux
  alerts(now = Date.now()) {
    const a = this.auto();
    if (!a.enabled || !this.key) return [];
    const last = this.state.lastAuto;
    if (last && !last.ok) return [{ level: 'warning', deviceId: 'sauvegarde', title: 'Sauvegarde automatique en échec', text: `${last.error} (${frDate(last.at)}). Vérifiez le dossier des sauvegardes (Sauvegarde).`, action: null }];
    const period = (a.frequency === 'weekly' ? 7 : 1) * DAY, since = this.state.lastOk || 0;
    if (since && now - since > 2 * period + 3600000) {
      return [{ level: 'warning', deviceId: 'sauvegarde', title: 'Aucune sauvegarde récente', text: `Dernière sauvegarde réussie le ${frDate(since)}.`, action: null }];
    }
    return [];
  }

  // ---------- Restauration ----------
  // 1. Vérifier : le fichier est ouvert avec la phrase, gardé 10 min en mémoire sous un jeton (lié à la session)
  async inspect(buf, phrase, owner) {
    if (this.inspecting) throw httpError(409, 'Une vérification est déjà en cours');
    this.inspecting = true;
    try {
      const { header, archive } = await this.guard(() => open(buf, phrase));
      for (const [t, s] of this.staged) if (s.until < Date.now() || s.owner === owner) this.staged.delete(t);
      const token = crypto.randomBytes(18).toString('base64url');
      this.staged.set(token, { archive, header, owner, until: Date.now() + 10 * 60000 });
      return { token, summary: summarize(archive, header) };
    } finally { this.inspecting = false; }
  }
  // 2. Restaurer (synchrone) : à appeler juste avant l'arrêt de la passerelle
  take(token, owner) {
    const s = this.staged.get(String(token || ''));
    if (!s || s.owner !== owner || s.until < Date.now()) throw httpError(410, 'Vérification expirée : choisissez de nouveau le fichier');
    return s;
  }
  restore(token, owner, by) {
    const s = this.take(token, owner);
    stageRestore(s.archive, { dataDir: this.dataDir, by });
    this.staged.clear();
    this.logEvent('sauvegarde', 'site', 'Restauration lancée', `sauvegarde du ${frDate(s.archive.createdAt)} · la passerelle redémarre`, by);
    return { summary: summarize(s.archive, s.header) };
  }
  // Après le redémarrage : la restauration est inscrite au journal (fichier témoin laissé par applyRestore)
  afterRestart() {
    const f = path.join(this.dataDir, 'restauration.json');
    let m; try { m = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
    try { fs.unlinkSync(f); } catch { /* lecture seule */ }
    this.state.restored = m; this.saveState();
    if (m.error) this.logEvent('sauvegarde', 'admin', 'Restauration impossible : rien n\'a été changé', m.error, '');
    else this.logEvent('sauvegarde', 'site', 'Sauvegarde restaurée', `sauvegarde du ${frDate(m.from)} · données précédentes gardées dans ${m.safety}`, m.by || '');
    return m;
  }
  publicView() {
    const a = this.auto();
    return {
      key: this.key ? { keyId: this.key.keyId, createdAt: this.key.createdAt || null } : null,
      auto: { ...a, describe: this.describe(a), effectiveDir: this.dir(), defaultDir: this.defaultDir(), next: a.enabled && this.key ? this.slot(Date.now(), true) : null },
      lastManual: this.state.lastManual || null, lastAuto: this.state.lastAuto || null, lastOk: this.state.lastOk || null, restored: this.state.restored || null,
      running: Boolean(this.running), files: a.enabled || this.files().length ? this.files().slice(0, 30) : [],
      recipients: this.notifier ? this.notifier.backupRecipients().length : 0
    };
  }
}

module.exports = { BackupManager, makeKey, unseal, seal, open, readHeader, collect, applyRestore, stageRestore, applyPending, summarize, checkPhrase, checkPath,
  frDate, size, FILE_RE, AUTO_RE, MIN_PHRASE, PENDING };
