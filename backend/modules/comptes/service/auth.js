// Comptes du back-office et sessions de connexion.
// - Comptes dans data/comptes.json (0600, écriture sûre) : mot de passe haché scrypt (sel propre à chaque compte), jamais renvoyé.
// - Le tout premier compte se crée sur le PC de la passerelle, ou depuis un poste du réseau local avec le code de mise en
//   service (lib/mise-en-service.js, vérifié par server.js avant setup()).
// - Session : jeton aléatoire dans un cookie HttpOnly SameSite=Strict, liée à l'adresse du poste,
//   fermée après 30 min sans action de l'utilisateur (le rafraîchissement automatique des pages ne compte pas) et au bout de 12 h.
// - 5 essais erronés depuis un poste (mot de passe, code de double authentification, code de réinitialisation) le bloquent
//   5 min ; 10 sur un même identifiant bloquent celui-ci 5 min.
// - Rôles : administrateur (tout), gestionnaire de site (réglages, plannings, scénarios, personnes, rapports), opérateur
//   (consultation et commandes). Les comptes d'avant les rôles deviennent administrateurs ; il reste toujours un administrateur.
// - Sites (console centrale) : « sites » absent = tous ; sinon liste des sites permis ('local' = cette passerelle). Un
//   administrateur voit toujours tous les sites.
// - Cookie « __Host-yax_session » (Secure) en HTTPS, « yax_session » en HTTP : une session par protocole.
// - Adresse e-mail facultative par compte (unique) : sert au code de réinitialisation du mot de passe, envoyé par la messagerie
//   de « Envoi des alertes ». Réponse identique que le compte existe ou non ; 5 demandes par heure et par poste, 3 envois par
//   heure et par compte ; code de 10 signes valable 30 min, 5 essais ; sessions fermées après le changement.
// - Double authentification (TOTP, lib/totp.js) : après le mot de passe, un ticket de 5 min (lié au poste, 5 essais) attend le
//   code de l'application ou un des 10 codes de secours (gardés hachés, usage unique). Réglage « exigée des administrateurs » :
//   un administrateur sans double authentification n'a qu'une session d'activation (session(…, { pending: true })).
// - Accès support : compte « support » temporaire (1 à 7 jours) ouvert par un administrateur, mot de passe tiré au sort et
//   montré une seule fois, fermé seul à l'échéance ; il ne gère pas les comptes (refus dans server.js).
'use strict';
const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const totp = require('./totp');
const { toSvg } = require('./qr');
const { randomCode, formatCode, normCode, hashCode, matchHash } = require('./codes');
const { MODULES: INTERNET_MODULES, CHOICES: INTERNET_CHOICES } = require('./acces-internet');

const COOKIE = 'yax_session', COOKIE_TLS = '__Host-yax_session';
// Rôles, du plus large au plus restreint. « rank » : niveau exigé par chaque capacité (CAPS)
const ROLES = {
  admin: { label: 'Administrateur', rank: 3, text: "Tout l’espace client, dont les comptes, les ajouts et retraits de modules, l'envoi des alertes, l'accès à distance et la sauvegarde" },
  manager: { label: 'Gestionnaire de site', rank: 2, text: "Réglages du site, horaires, plannings, scénarios, personnes du contrôle d'accès, rapports et exports, en plus des commandes" },
  operator: { label: 'Opérateur', rank: 1, text: 'Consultation, alertes et commandes : allumer, éteindre, minuterie, alarme (avec son code), ouverture des portes' }
};
const CAPS = { operate: 1, manage: 2, admin: 3 };
const CAP_NEEDS = { operate: 'un compte de l’espace client', manage: 'le rôle Gestionnaire de site ou Administrateur', admin: 'le rôle Administrateur' };
const roleOf = (a) => (a && ROLES[a.role] ? a.role : 'operator');
const IDLE_MS = 30 * 60000, MAX_MS = 12 * 3600000, LOCK_MS = 5 * 60000, IP_TRIES = 5, USER_TRIES = 10;
const TICKET_MS = 5 * 60000, TICKET_TRIES = 5, ENROLL_MS = 10 * 60000, BACKUP_CODES = 10;
const MAX_IPS = 20; // adresses notées au journal pour une même session (serveur en ligne)
const RESET_MS = 30 * 60000, RESET_TRIES = 5, RESET_PER_IP = 5, RESET_PER_USER = 3, HOUR = 3600000;
const SUPPORT_USER = 'support', SUPPORT_NAME = 'Support fournisseur', SUPPORT_MAX_DAYS = 7;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const USER_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:.]+(\.[^\s@<>()",;:.]+)+$/;
const httpError = (status, message) => Object.assign(new Error(message), { status });
const hm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dayHm = (ts) => new Date(ts).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const plural = (n, s, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;

function scrypt(password, salt, N = SCRYPT.N) {
  return new Promise((resolve, reject) => crypto.scrypt(String(password).normalize('NFC'), Buffer.from(salt, 'hex'), 64,
    { ...SCRYPT, N }, (e, key) => (e ? reject(e) : resolve(key.toString('hex')))));
}

class AuthManager {
  constructor({ dataDir, logEvent }) {
    this.file = path.join(dataDir, 'comptes.json');
    this.logEvent = logEvent;
    this.sessions = new Map(); // jeton -> { username, ip, ips, secure, created, last }
    this.ipFails = new Map();  // poste -> { n, until }
    this.userFails = new Map(); // identifiant -> { n, until }
    this.tickets = new Map(); // double authentification en attente : ticket -> { username, ip, secure, until, tries }
    this.enrolls = new Map(); // activation en cours : identifiant -> { secret, until }
    this.resets = new Map(); // codes de réinitialisation : identifiant -> { hash, until, tries }
    this.resetAsks = new Map(); // demandes de réinitialisation : 'ip:…' ou 'u:…' -> [heures]
    this.accounts = [];
    this.settings = {};
    this.siteIds = () => []; // sites inscrits sur cette console (server.js)
    this.localSiteIds = () => []; // sites de cette passerelle (server.js) : « local:<site> » limite un compte à certains d'entre eux
    this.mailReady = () => false; // messagerie réglée dans « Envoi des alertes » (server.js)
    this.roaming = false; // serveur en ligne : une session HTTPS suit son poste quand son adresse Internet change (server.js)
    this.siteName = () => ''; // nom affiché dans l'application d'authentification (server.js)
    try {
      const j = JSON.parse(depot.lire(this.file, 'utf8'));
      this.accounts = j.accounts || [];
      this.settings = j.settings || {};
    } catch { /* aucun compte */ }
    // Comptes créés avant les rôles : ils avaient accès à tout, ils deviennent administrateurs
    const old = this.accounts.filter((a) => !ROLES[a.role]);
    if (old.length) { for (const a of old) a.role = 'admin'; this.save(); }
    this.dummySalt = crypto.randomBytes(16).toString('hex');
    setInterval(() => this.sweep(), 60000).unref();
  }

  get configured() { return this.accounts.length > 0; }
  get require2faAdmins() { return this.settings.require2faAdmins === true; }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    depot.ecrire(this.file, JSON.stringify({ accounts: this.accounts, settings: this.settings }, null, 2), { mode: 0o600 });
  }
  find(username) { return this.accounts.find((a) => a.username === String(username || '').trim().toLowerCase()); }
  // Identifiant ou adresse e-mail (mot de passe oublié)
  findLogin(login) {
    const k = String(login || '').trim().toLowerCase();
    return k ? this.find(k) || this.accounts.find((a) => a.email && a.email === k) || null : null;
  }
  needsEnroll(a) { return this.require2faAdmins && roleOf(a) === 'admin' && !a.totp; }
  publicAccount(a) {
    return { username: a.username, name: a.name, role: roleOf(a), roleLabel: ROLES[roleOf(a)].label, sites: this.sitesOf(a), internet: roleOf(a) === 'admin' ? null : a.internet || {}, interieurs: a.interieurs || [], createdAt: a.createdAt, createdBy: a.createdBy || null, lastLogin: a.lastLogin || null,
      passwordSetAt: a.passwordSetAt || a.createdAt, sessions: [...this.sessions.values()].filter((s) => s.username === a.username && this.alive(s)).length,
      email: a.email || null, totp: Boolean(a.totp), totpSince: a.totp?.since || null, backupLeft: a.totp ? (a.totp.backup || []).length : null,
      support: Boolean(a.support), expiresAt: a.support ? a.expiresAt : null };
  }
  list() { return this.accounts.map((a) => this.publicAccount(a)); }
  policy() { return { require2faAdmins: this.require2faAdmins, adminsWithout: this.admins().filter((a) => !a.totp).length }; }

  // ---------- Règles ----------
  checkName(name) {
    const n = String(name || '').trim().replace(/\s+/g, ' ');
    if (!n || n.length > 60) throw httpError(400, 'Nom et prénom requis (60 caractères au plus)');
    if (n.toLowerCase() === SUPPORT_NAME.toLowerCase()) throw httpError(400, `Le nom « ${SUPPORT_NAME} » est réservé à l'accès support`);
    return n;
  }
  checkNew({ username, name, password, email }) {
    const u = String(username || '').trim().toLowerCase(), n = this.checkName(name);
    if (!USER_RE.test(u)) throw httpError(400, 'Identifiant : 3 à 32 caractères, lettres sans accent, chiffres, point, tiret ou tiret bas');
    if (u === SUPPORT_USER) throw httpError(400, "L'identifiant « support » est réservé à l'accès support (Administration → Utilisateurs et rôles)");
    this.checkPassword(password, u);
    return { u, n, e: this.checkEmail(email) };
  }
  checkEmail(v, except = null) {
    const e = String(v ?? '').trim().toLowerCase();
    if (!e) return '';
    if (e.length > 254 || !EMAIL_RE.test(e)) throw httpError(400, 'Adresse e-mail invalide');
    if (this.accounts.some((a) => a.email === e && a.username !== except)) throw httpError(409, "Cette adresse e-mail est déjà celle d'un autre compte");
    return e;
  }
  checkRole(role) {
    if (!ROLES[role]) throw httpError(400, 'Rôle inconnu : administrateur, gestionnaire de site ou opérateur');
    return role;
  }
  admins() { return this.accounts.filter((a) => roleOf(a) === 'admin' && !a.support); }
  sitesOf(a) { return roleOf(a) === 'admin' || !Array.isArray(a.sites) ? null : a.sites; }
  // null (tous les sites) ou liste d'identifiants connus ; 'local' = cette passerelle
  checkSites(v) {
    if (v === null || v === undefined) return null;
    if (!Array.isArray(v)) throw httpError(400, 'Liste de sites invalide');
    const known = new Set(['local', ...this.siteIds(), ...this.localSiteIds().map((x) => `local:${x}`)]);
    let list = [...new Set(v.map(String))];
    if (list.some((x) => !known.has(x))) throw httpError(400, 'Site inconnu');
    if (list.includes('local')) list = list.filter((x) => !x.startsWith('local:')); // 'local' = tous les sites de la passerelle
    if (!list.length) throw httpError(400, 'Cochez au moins un site');
    return list;
  }
  // Capacité d'une session : operate (tout compte), manage (gestionnaire, administrateur), admin
  can(sess, cap) { return Boolean(sess) && (ROLES[sess.role]?.rank || 0) >= (CAPS[cap] || 99); }
  capError(cap) { return `Action réservée : il faut ${CAP_NEEDS[cap] || 'le rôle Administrateur'}`; }
  checkPassword(password, username) {
    const p = String(password || '');
    if (p.length < 8) throw httpError(400, 'Mot de passe trop court : 8 caractères au moins');
    if (p.length > 200) throw httpError(400, 'Mot de passe trop long');
    if (p.toLowerCase() === String(username || '').toLowerCase()) throw httpError(400, "Le mot de passe ne doit pas être l'identifiant");
  }
  async makeHash(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    return { salt, N: SCRYPT.N, hash: await scrypt(password, salt) };
  }
  // Mot de passe de l'accès support : saisi avec ou sans tirets, en minuscules ou majuscules
  async verify(a, password) {
    const p = a?.support ? normCode(password) : password;
    const hash = await scrypt(p, a ? a.salt : this.dummySalt, a ? a.N : SCRYPT.N);
    return !!a && crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(a.hash, 'hex'));
  }
  own(sess) {
    const a = sess && this.find(sess.username);
    if (!a) throw httpError(401, 'Session expirée');
    return a;
  }
  async checkCurrent(a, current) {
    if (!(await this.verify(a, current))) throw httpError(403, 'Mot de passe actuel incorrect');
  }

  // ---------- Sessions ----------
  alive(s, now = Date.now()) { return now - s.last < IDLE_MS && now - s.created < MAX_MS; }
  sweep() {
    const now = Date.now();
    for (const [k, s] of this.sessions) if (!this.alive(s, now)) this.sessions.delete(k);
    for (const m of [this.ipFails, this.userFails]) for (const [k, f] of m) if (f.until < now && now - f.at > 15 * 60000) m.delete(k);
    for (const m of [this.tickets, this.enrolls, this.resets]) for (const [k, t] of m) if (t.until < now) m.delete(k);
    for (const [k, list] of this.resetAsks) { const kept = list.filter((t) => now - t < HOUR); if (kept.length) this.resetAsks.set(k, kept); else this.resetAsks.delete(k); }
    const sup = this.find(SUPPORT_USER);
    if (sup?.support && sup.expiresAt <= now) this.closeSupport(null, true);
  }
  tokenOf(req) {
    const name = req.socket?.encrypted ? COOKIE_TLS : COOKIE;
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
    }
    return '';
  }
  cookie(secure, token, maxAge) {
    return secure ? `${COOKIE_TLS}=${token}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`
      : `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
  }
  // Session valide de la requête (sans la prolonger) : { token, username, name, ... } ou null.
  // Administrateur à qui la double authentification est exigée et qui ne l'a pas : null, sauf { pending: true } (routes de
  // connexion, pour l'activer) ; la session porte alors mustEnroll.
  session(req, ip, { pending = false } = {}) {
    const token = this.tokenOf(req), s = token && this.sessions.get(token);
    if (!s) return null;
    const a = this.find(s.username);
    if (!a || !this.alive(s) || (a.support && a.expiresAt <= Date.now())) { this.sessions.delete(token); return null; }
    if (s.ip !== ip) { // cookie présenté par un autre poste : refusé, sans fermer la session de son titulaire
      if (!this.follows(s, req.socket?.encrypted)) return null;
      this.noteMove(s, ip, a);
    }
    const mustEnroll = this.needsEnroll(a);
    if (mustEnroll && !pending) return null;
    return { token, ...s, name: a.name, role: roleOf(a), roleLabel: ROLES[roleOf(a)].label, sites: this.sitesOf(a), internet: roleOf(a) === 'admin' ? null : a.internet || null, interieurs: a.interieurs || [], mustEnroll, support: Boolean(a.support) };
  }
  // Sur Internet, l'adresse d'un même poste change (4G, relais privé du navigateur, réseau à plusieurs sorties) : sur un
  // serveur en ligne, une session ou un ticket ouvert en HTTPS reste valable en HTTPS depuis une autre adresse. Jamais une
  // session ouverte en HTTP (tunnel du serveur), ni sur une passerelle de site.
  follows(s, secure) { return Boolean(this.roaming && s.secure && secure); }
  noteMove(s, ip, a) {
    if (s.ips.has(ip) || s.ips.size >= MAX_IPS) return; // une ligne par adresse, sans remplir le journal
    s.ips.add(ip);
    this.logEvent('back-office', 'login', `Session continuée depuis une autre adresse : ${a.name}`, `poste ${ip}`, a.name);
  }
  touch(sess) { const s = sess && this.sessions.get(sess.token); if (s) s.last = Date.now(); }
  open(a, ip, secure = false) {
    const token = crypto.randomBytes(32).toString('base64url'), now = Date.now();
    this.sessions.set(token, { username: a.username, ip, ips: new Set([ip]), secure, created: now, last: now });
    return { cookie: this.cookie(secure, token, MAX_MS / 1000), user: { username: a.username, name: a.name, role: roleOf(a), mustEnroll: this.needsEnroll(a) } };
  }
  close(sess, secure = false) { if (sess) this.sessions.delete(sess.token); return this.cookie(secure, '', 0); }
  dropSessionsOf(username, except = null) { for (const [k, s] of this.sessions) if (s.username === username && k !== except) this.sessions.delete(k); }
  until(sess) { return sess ? Math.min(sess.last + IDLE_MS, sess.created + MAX_MS) : null; }

  // ---------- Connexion ----------
  lockOf(ip) { const f = this.ipFails.get(ip); return f && f.until > Date.now() ? f.until : null; }
  checkLocks(ip, u) {
    const ipLock = this.lockOf(ip);
    if (ipLock) throw httpError(423, `Trop d'essais erronés depuis ce poste : nouvel essai possible à ${hm(ipLock)}`);
    const uf = u && this.userFails.get(u);
    if (uf && uf.until > Date.now()) throw httpError(423, `Trop d'essais erronés sur ce compte : nouvel essai possible à ${hm(uf.until)}`);
  }
  // Essai erroné (mot de passe, code) : compte pour le poste et pour l'identifiant ; lève 403 ou 423
  fail(ip, u, where, wrong) {
    const now = Date.now();
    const f = this.ipFails.get(ip) || { n: 0, until: 0 };
    f.n += 1; f.at = now;
    if (u) {
      const g = this.userFails.get(u) || { n: 0, until: 0 };
      g.n += 1; g.at = now;
      this.userFails.set(u, g);
      if (g.n >= USER_TRIES) {
        g.n = 0; g.until = now + LOCK_MS;
        this.logEvent('back-office', 'login', `Compte « ${u} » bloqué 5 min : ${USER_TRIES} essais erronés`, where);
      }
    }
    if (f.n >= IP_TRIES) {
      this.ipFails.set(ip, { n: 0, until: now + LOCK_MS, at: now });
      this.logEvent('back-office', 'login', `Connexions bloquées 5 min : ${IP_TRIES} essais erronés`, where);
      throw httpError(423, `${wrong}. ${IP_TRIES} essais erronés : ce poste est bloqué jusqu'à ${hm(now + LOCK_MS)}`);
    }
    this.ipFails.set(ip, f);
    throw httpError(403, `${wrong} (encore ${plural(IP_TRIES - f.n, 'essai')} avant blocage)`);
  }
  succeed(a, ip, where, secure, detail = '') {
    this.ipFails.delete(ip); this.userFails.delete(a.username);
    a.lastLogin = Date.now(); this.save();
    this.logEvent('back-office', 'login', `Connexion à l’espace client : ${a.name}`, [where, detail].filter(Boolean).join(' · '), a.name);
    return this.open(a, ip, secure);
  }
  // → { cookie, user } ou, si la double authentification est activée, { need2fa: true, ticket } (aucune session encore)
  async login({ username, password }, ip, where, secure = false) {
    const u = String(username || '').trim().toLowerCase();
    this.checkLocks(ip, u);
    if (!u || !password) throw httpError(400, 'Identifiant et mot de passe requis');
    const found = this.find(u), a = found?.support && found.expiresAt <= Date.now() ? null : found; // accès support échu : refusé
    if (await this.verify(a, password)) {
      if (!a.totp) return this.succeed(a, ip, where, secure);
      // Les compteurs d'erreurs ne sont pas remis à zéro : le mot de passe seul ne rouvre pas les essais de code
      const ticket = crypto.randomBytes(24).toString('base64url');
      this.tickets.set(ticket, { username: a.username, ip, secure, until: Date.now() + TICKET_MS, tries: 0 });
      return { need2fa: true, ticket };
    }
    this.fail(ip, u, where, 'Identifiant ou mot de passe incorrect');
  }
  // Code de l'application (6 chiffres) ou code de secours (10 signes) : 'totp', 'backup' ou null
  checkSecond(a, code) {
    const raw = String(code ?? '').replace(/\s/g, '');
    if (/^\d{6}$/.test(raw)) {
      const step = totp.verify(a.totp.secret, raw, { lastStep: a.totp.lastStep ?? -1 });
      if (step === null) return null;
      a.totp.lastStep = step;
      return 'totp';
    }
    if (normCode(code).length !== 10) return null;
    const list = a.totp.backup || [];
    const i = list.findIndex((h) => matchHash(code, h));
    if (i < 0) return null;
    list.splice(i, 1);
    return 'backup';
  }
  async login2({ ticket, code }, ip, where, secure = false) {
    this.checkLocks(ip, null);
    const t = this.tickets.get(String(ticket || ''));
    const a = t && (t.ip === ip || this.follows(t, secure)) && t.until > Date.now() ? this.find(t.username) : null;
    if (!a || !a.totp) { if (t) this.tickets.delete(String(ticket)); throw httpError(401, 'Délai dépassé : reconnectez-vous avec votre identifiant et votre mot de passe'); }
    this.checkLocks(ip, a.username);
    const used = this.checkSecond(a, code);
    if (used) {
      this.tickets.delete(String(ticket));
      return this.succeed(a, ip, where, secure, used === 'backup' ? `code de secours (${plural(a.totp.backup.length, 'restant')})` : 'double authentification');
    }
    t.tries += 1;
    if (t.tries >= TICKET_TRIES) this.tickets.delete(String(ticket));
    this.fail(ip, a.username, where, 'Code incorrect');
  }

  // ---------- Mot de passe oublié ----------
  recentAsks(key, now) { return (this.resetAsks.get(key) || []).filter((t) => now - t < HOUR); }
  // → { email, code, username } à envoyer, ou null (compte inconnu, sans adresse, trop de demandes) : la route répond pareil
  forgot(login, ip, where) {
    if (!this.mailReady()) throw httpError(409, "La réinitialisation par e-mail n'est pas en service sur cette passerelle : demandez à un administrateur de réinitialiser votre mot de passe (Administration → Utilisateurs et rôles)");
    const now = Date.now(), ipKey = `ip:${ip}`, asked = this.recentAsks(ipKey, now);
    if (asked.length >= RESET_PER_IP) throw httpError(429, `Trop de demandes depuis ce poste : nouvel essai possible à ${hm(asked[0] + HOUR)}`);
    if (!String(login || '').trim()) throw httpError(400, 'Saisissez votre identifiant ou votre adresse e-mail');
    this.resetAsks.set(ipKey, asked.concat(now));
    const a = this.findLogin(login);
    if (!a || a.support) { this.logEvent('back-office', 'login', 'Mot de passe oublié : demande pour un compte inconnu', where); return null; }
    if (!a.email) { this.logEvent('back-office', 'login', `Mot de passe oublié : ${a.name}`, `${where} · aucune adresse e-mail sur le compte, rien n'est envoyé`); return null; }
    const uKey = `u:${a.username}`, sent = this.recentAsks(uKey, now);
    if (sent.length >= RESET_PER_USER) { this.logEvent('back-office', 'login', `Mot de passe oublié : ${a.name}`, `${where} · ${RESET_PER_USER} codes déjà envoyés dans l'heure, rien n'est envoyé`); return null; }
    this.resetAsks.set(uKey, sent.concat(now));
    const code = randomCode(10);
    this.resets.set(a.username, { hash: hashCode(code), until: now + RESET_MS, tries: 0 });
    this.logEvent('back-office', 'login', `Mot de passe oublié : code envoyé à ${a.name}`, where);
    return { email: a.email, username: a.username, code: formatCode(code) };
  }
  async resetWithCode({ login, code, password }, ip, where) {
    this.checkLocks(ip, null);
    const a = this.findLogin(login), r = a && this.resets.get(a.username);
    if (!r || r.until <= Date.now() || !matchHash(code, r.hash)) {
      if (r) { r.tries += 1; if (r.tries >= RESET_TRIES) this.resets.delete(a.username); }
      this.fail(ip, a?.username || null, where, 'Code incorrect ou expiré');
    }
    this.checkPassword(password, a.username);
    this.resets.delete(a.username);
    Object.assign(a, await this.makeHash(password), { passwordSetAt: Date.now() }); this.save();
    this.dropSessionsOf(a.username);
    this.ipFails.delete(ip);
    this.logEvent('back-office', 'account', `Mot de passe réinitialisé par code envoyé par e-mail : ${a.name}`, where, a.name);
    return { username: a.username, totp: Boolean(a.totp) };
  }

  // ---------- Double authentification ----------
  // skipPassword : session d'activation ouverte à l'instant par le mot de passe (double authentification exigée)
  async startEnroll(sess, { current } = {}, skipPassword = false) {
    const a = this.own(sess);
    if (a.totp) throw httpError(409, "La double authentification est déjà activée : désactivez-la d'abord pour changer de téléphone");
    if (!skipPassword) await this.checkCurrent(a, current);
    const secret = totp.newSecret();
    this.enrolls.set(a.username, { secret, until: Date.now() + ENROLL_MS });
    const uri = totp.otpauthUri(secret, [a.username, this.siteName()].filter(Boolean).join(' · '));
    return { secret: totp.groupSecret(secret), uri, qr: toSvg(uri, { title: "QR code à scanner avec l'application d'authentification" }) };
  }
  newBackupCodes(a) {
    const codes = Array.from({ length: BACKUP_CODES }, () => randomCode(10));
    a.totp.backup = codes.map(hashCode);
    return codes.map(formatCode);
  }
  enableTotp(sess, { code } = {}, actor) {
    const a = this.own(sess), e = this.enrolls.get(a.username);
    if (!e || e.until <= Date.now()) throw httpError(409, "Délai dépassé : recommencez l'activation");
    const step = totp.verify(e.secret, code);
    if (step === null) throw httpError(403, "Code incorrect : vérifiez que l'heure du téléphone est à l'heure et saisissez le code affiché maintenant");
    a.totp = { secret: e.secret, since: Date.now(), lastStep: step, backup: [] };
    const codes = this.newBackupCodes(a);
    this.enrolls.delete(a.username); this.save();
    this.dropSessionsOf(a.username, sess.token);
    this.logEvent('back-office', 'account', `Double authentification activée : ${a.name}`, '', actor);
    return { codes };
  }
  async disableTotp(sess, { current, code } = {}, actor) {
    const a = this.own(sess);
    if (!a.totp) throw httpError(409, "La double authentification n'est pas activée");
    if (this.require2faAdmins && roleOf(a) === 'admin') throw httpError(409, 'La double authentification est exigée des administrateurs : elle ne peut pas être désactivée tant que ce réglage est coché (Administration → Utilisateurs et rôles)');
    await this.checkCurrent(a, current);
    if (!this.checkSecond(a, code)) throw httpError(403, "Code incorrect : saisissez le code de l'application ou un code de secours");
    delete a.totp; this.save();
    this.logEvent('back-office', 'account', `Double authentification désactivée : ${a.name}`, '', actor);
  }
  async renewBackupCodes(sess, { current } = {}, actor) {
    const a = this.own(sess);
    if (!a.totp) throw httpError(409, "La double authentification n'est pas activée");
    await this.checkCurrent(a, current);
    const codes = this.newBackupCodes(a); this.save();
    this.logEvent('back-office', 'account', `Nouveaux codes de secours : ${a.name}`, 'les anciens ne valent plus', actor);
    return { codes };
  }
  // Téléphone perdu : un administrateur retire la double authentification d'un autre compte
  resetTotp(username, by) {
    const a = this.find(username);
    if (!a) throw httpError(404, 'Compte inconnu');
    if (a.username === by.username) throw httpError(409, 'Pour votre propre compte : Mon compte, Double authentification');
    if (!a.totp) throw httpError(409, "Ce compte n'a pas de double authentification");
    delete a.totp; this.save();
    this.dropSessionsOf(a.username);
    this.logEvent('back-office', 'account', `Double authentification retirée : ${a.name} (${a.username})`, '', by.actor);
    return this.publicAccount(a);
  }
  setPolicy({ require2faAdmins } = {}, by) {
    const on = require2faAdmins === true, me = this.find(by.username);
    if (on === this.require2faAdmins) return this.policy();
    if (on && !me?.totp) throw httpError(409, "Activez d'abord la double authentification sur votre propre compte (Mon compte)");
    this.settings.require2faAdmins = on; this.save();
    this.logEvent('back-office', 'account', on ? 'Double authentification exigée des administrateurs' : "Double authentification n'est plus exigée des administrateurs", '', by.actor);
    return this.policy();
  }

  // ---------- Accès support ----------
  async openSupport({ days, role } = {}, by) {
    if (this.find(SUPPORT_USER)) throw httpError(409, "Un accès support est déjà ouvert : fermez-le avant d'en ouvrir un autre");
    const d = Number(days);
    if (!Number.isInteger(d) || d < 1 || d > SUPPORT_MAX_DAYS) throw httpError(400, `Durée : de 1 à ${SUPPORT_MAX_DAYS} jours`);
    const r = this.checkRole(role || 'admin'), pass = randomCode(16), now = Date.now();
    const a = { username: SUPPORT_USER, name: SUPPORT_NAME, role: r, support: true, expiresAt: now + d * 86400000,
      ...(await this.makeHash(pass)), createdAt: now, createdBy: by.name };
    this.accounts.push(a); this.save();
    this.logEvent('back-office', 'account', `Accès support ouvert : ${ROLES[r].label.toLowerCase()}`, `jusqu'au ${dayHm(a.expiresAt)}`, by.actor);
    return { account: this.publicAccount(a), password: formatCode(pass) };
  }
  closeSupport(by, expired = false) {
    const a = this.find(SUPPORT_USER);
    if (!a?.support) throw httpError(404, 'Aucun accès support ouvert');
    this.accounts = this.accounts.filter((x) => x !== a); this.save();
    this.dropSessionsOf(a.username);
    this.logEvent('back-office', 'account', expired ? 'Accès support fermé : échéance atteinte' : 'Accès support fermé', '', expired ? '' : by?.actor);
  }
  notSupport(a) { if (a.support) throw httpError(409, "Accès support : fermez-le puis ouvrez-en un autre si besoin (Administration → Utilisateurs et rôles)"); }

  // ---------- Comptes ----------
  // allowed : PC de la passerelle, ou poste du réseau local qui a donné le bon code de mise en service (vérifié par server.js)
  async setup(body, ip, allowed, where, secure = false) {
    if (this.configured) throw httpError(409, 'Un compte existe déjà : connectez-vous');
    if (!allowed) throw httpError(403, 'Le premier compte se crée sur le PC de la passerelle, ou depuis le réseau local du site avec le code de mise en service');
    const { u, n, e } = this.checkNew(body);
    const h = await this.makeHash(body.password);
    if (this.configured) throw httpError(409, 'Un compte existe déjà : connectez-vous'); // deux créations simultanées
    const a = { username: u, name: n, role: 'admin', ...(e ? { email: e } : {}), ...h, createdAt: Date.now(), lastLogin: Date.now() };
    this.accounts.push(a); this.save();
    this.logEvent('back-office', 'account', `Premier compte de l’espace client créé : ${n} (administrateur)`, where, n);
    return this.open(a, ip, secure);
  }
  async create(body, by) {
    const { u, n, e } = this.checkNew(body);
    const role = this.checkRole(body.role || 'operator');
    const sites = role === 'admin' ? null : this.checkSites(body.sites);
    if (this.find(u)) throw httpError(409, `L'identifiant « ${u} » est déjà pris`);
    const a = { username: u, name: n, role, ...(e ? { email: e } : {}), ...(sites ? { sites } : {}), ...(await this.makeHash(body.password)), createdAt: Date.now(), createdBy: by.name };
    this.accounts.push(a); this.save();
    this.logEvent('back-office', 'account', `Compte de l’espace client créé : ${n} (${u})`, ROLES[role].label, by.actor);
    return this.publicAccount(a);
  }
  setEmail(username, email, by) {
    const a = this.find(username);
    if (!a) throw httpError(404, 'Compte inconnu');
    this.notSupport(a);
    const e = this.checkEmail(email, a.username);
    if ((a.email || '') === e) return this.publicAccount(a);
    if (e) a.email = e; else delete a.email;
    this.save();
    this.logEvent('back-office', 'account', `Adresse e-mail modifiée : ${a.name} (${a.username})`, e ? 'adresse renseignée' : 'adresse retirée', by.actor);
    return this.publicAccount(a);
  }
  async setOwnName(sess, { name, current } = {}, actor) {
    const a = this.own(sess);
    this.notSupport(a);
    await this.checkCurrent(a, current);
    const n = this.checkName(name);
    if (a.name === n) return this.publicAccount(a);
    const before = a.name;
    a.name = n; this.save();
    this.logEvent('back-office', 'account', `Nom modifié : ${before} → ${n} (${a.username})`, '', actor);
    return this.publicAccount(a);
  }
  async setOwnEmail(sess, { email, current } = {}, actor) {
    const a = this.own(sess);
    this.notSupport(a);
    await this.checkCurrent(a, current);
    return this.setEmail(a.username, email, { actor });
  }
  setRole(username, role, by) {
    const a = this.find(username);
    if (!a) throw httpError(404, 'Compte inconnu');
    this.notSupport(a);
    this.checkRole(role);
    if (a.username === by.username) throw httpError(409, 'Vous ne pouvez pas changer votre propre rôle : demandez-le à un autre administrateur');
    if (roleOf(a) === role) return this.publicAccount(a);
    if (roleOf(a) === 'admin' && this.admins().length <= 1) throw httpError(409, 'Il doit rester au moins un administrateur');
    const before = ROLES[roleOf(a)].label;
    a.role = role; if (role === 'admin') { delete a.sites; delete a.internet; } this.save();
    this.dropSessionsOf(a.username); // menus et droits recalculés à la prochaine connexion
    this.logEvent('back-office', 'account', `Rôle modifié : ${a.name} (${a.username})`, `${before} → ${ROLES[role].label}`, by.actor);
    return this.publicAccount(a);
  }
  setSites(username, sites, by) {
    const a = this.find(username);
    if (!a) throw httpError(404, 'Compte inconnu');
    if (roleOf(a) === 'admin') throw httpError(409, 'Un administrateur voit toujours tous les sites');
    const list = this.checkSites(sites), before = JSON.stringify(this.sitesOf(a));
    if (JSON.stringify(list) === before) return this.publicAccount(a);
    if (list) a.sites = list; else delete a.sites;
    this.save();
    this.dropSessionsOf(a.username); // droits recalculés à la prochaine connexion
    this.logEvent('back-office', 'account', `Sites permis modifiés : ${a.name} (${a.username})`, list ? plural(list.length, 'site') : 'tous les sites', by.actor);
    return this.publicAccount(a);
  }
  // Accès aux contenus depuis Internet, par module : 'role' (suit le réglage du rôle), 'allow' (autorisé) ou 'state' (état seulement).
  // Un module absent de la demande garde son choix ; 'role' retire l'exception. Les sessions ouvertes prennent le changement tout de suite.
  setInternet(username, body, by) {
    const a = this.find(username);
    if (!a) throw httpError(404, 'Compte inconnu');
    this.notSupport(a);
    if (roleOf(a) === 'admin') throw httpError(409, "Un administrateur a toujours l'accès complet : l'exception ne s'applique qu'aux gestionnaires et opérateurs");
    const next = { ...(a.internet || {}) };
    for (const [m, v] of Object.entries(body || {})) {
      if (!INTERNET_MODULES[m]) throw httpError(400, "Module inconnu : vidéosurveillance, alarme, contrôle d'accès ou plans et photos des pièces");
      if (!INTERNET_CHOICES.includes(v)) throw httpError(400, 'Choix invalide : suivre le rôle, autoriser ou état seulement');
      if (v === 'role') delete next[m]; else next[m] = v;
    }
    if (JSON.stringify(next) === JSON.stringify(a.internet || {})) return this.publicAccount(a);
    if (Object.keys(next).length) a.internet = next; else delete a.internet;
    this.save();
    const word = { allow: 'autorisé', state: 'état seulement' };
    this.logEvent('back-office', 'account', `Accès depuis Internet modifié : ${a.name} (${a.username})`,
      Object.keys(INTERNET_MODULES).map((m) => `${INTERNET_MODULES[m]} : ${word[next[m]] || 'selon le rôle'}`).join(' · '), by.actor);
    return this.publicAccount(a);
  }
  // Plans et photos des pièces : habilitation donnée par un administrateur, compte par compte et site par site. Aucun rôle ne l'a
  // d'office, pas même le sien ; l'accès support ne peut pas la recevoir. Un retrait vaut tout de suite, sessions ouvertes comprises.
  setInteriors(username, sites, by) {
    const a = this.find(username);
    if (!a) throw httpError(404, 'Compte inconnu');
    this.notSupport(a);
    const known = this.localSiteIds();
    if (!Array.isArray(sites) || sites.some((s) => typeof s !== 'string' || !known.includes(s))) throw httpError(400, 'Site inconnu');
    const next = known.filter((s) => sites.includes(s)), before = a.interieurs || [];
    if (JSON.stringify(next) === JSON.stringify(before)) return this.publicAccount(a);
    if (next.length) a.interieurs = next; else delete a.interieurs;
    this.save();
    this.logEvent('back-office', 'account', `Plans et photos des pièces : ${a.name} (${a.username})`, next.length ? `accès ouvert pour ${plural(next.length, 'site')}` : 'accès retiré', by.actor);
    return this.publicAccount(a);
  }
  // Site retiré de la console : il disparaît des comptes limités (un compte sans aucun site ne voit plus rien)
  dropSite(id) {
    const inside = this.accounts.filter((a) => a.interieurs?.some((s) => `local:${s}` === id));
    for (const a of inside) { a.interieurs = a.interieurs.filter((s) => `local:${s}` !== id); if (!a.interieurs.length) delete a.interieurs; }
    if (inside.length) this.save();
    const hit = this.accounts.filter((a) => Array.isArray(a.sites) && a.sites.includes(id));
    for (const a of hit) { a.sites = a.sites.filter((x) => x !== id); this.dropSessionsOf(a.username); }
    if (hit.length) this.save();
    return hit.length;
  }
  remove(username, by) {
    const a = this.find(username);
    if (!a) throw httpError(404, 'Compte inconnu');
    if (a.support) { this.closeSupport(by); return; }
    if (a.username === by.username) throw httpError(409, 'Vous ne pouvez pas supprimer votre propre compte');
    if (roleOf(a) === 'admin' && this.admins().length <= 1) throw httpError(409, 'Il doit rester au moins un administrateur');
    this.accounts = this.accounts.filter((x) => x !== a); this.save();
    this.dropSessionsOf(a.username);
    this.logEvent('back-office', 'account', `Compte de l’espace client supprimé : ${a.name} (${a.username})`, '', by.actor);
  }
  async resetPassword(username, password, by) {
    const a = this.find(username);
    if (!a) throw httpError(404, 'Compte inconnu');
    this.notSupport(a);
    this.checkPassword(password, a.username);
    Object.assign(a, await this.makeHash(password), { passwordSetAt: Date.now() }); this.save();
    this.dropSessionsOf(a.username, a.username === by.username ? by.token : null);
    this.logEvent('back-office', 'account', `Mot de passe réinitialisé : ${a.name} (${a.username})`, '', by.actor);
  }
  async changeOwn(sess, { current, password }, actor) {
    const a = this.own(sess);
    this.notSupport(a);
    await this.checkCurrent(a, current);
    this.checkPassword(password, a.username);
    if (password === current) throw httpError(400, "Le nouveau mot de passe doit être différent de l'ancien");
    Object.assign(a, await this.makeHash(password), { passwordSetAt: Date.now() }); this.save();
    this.dropSessionsOf(a.username, sess.token);
    this.logEvent('back-office', 'account', `Mot de passe changé : ${a.name}`, '', actor);
  }
}

module.exports = { AuthManager, IDLE_MS, ROLES, CAPS, SUPPORT_USER };
