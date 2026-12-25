'use strict';
// Alertes envoyées hors de l'écran : Telegram (API des bots) et e-mail (SMTP), sans dépendance.
//
// La passerelle compare toutes les 5 s sa liste d'alertes (« À traiter ») avec la précédente et envoie chaque nouvelle
// alerte une seule fois, à chaque destinataire selon son niveau (urgentes, avertissements, tout) et ses modules.
// - Délai avant envoi : aucun pour une intrusion ou une porte forcée, 2 min pour un appareil injoignable (coupures
//   passagères du Wi-Fi), 5 min pour un appareil en marche hors horaires, 15 s à 1 min pour le reste.
// - Une alerte disparue depuis 1 min est « rétablie » (message envoyé si elle avait été signalée) ; si elle revient dans les
//   30 min, elle n'est pas renvoyée (sauf alarme ou porte forcée).
// - Plusieurs alertes du même instant partent dans un seul message. Échec d'envoi (Internet coupé) : nouvel essai après
//   30 s, 1, 2, 4… min, pendant 1 h au plus. Les alertes déjà envoyées sont retenues sur disque (pas de renvoi après un
//   redémarrage).
// Aucune donnée personnelle (nom de personne) ni adresse IP dans les messages : ils transitent par des services extérieurs.
const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const net = require('net');
const tls = require('tls');
const os = require('os');
const crypto = require('crypto');

const TELEGRAM_API = process.env.YAX_TELEGRAM_API || 'https://api.telegram.org'; // autre adresse : tests seulement
const LEVELS = { critical: 0, warning: 1, info: 2 };
const LEVEL_LABEL = { critical: 'URGENT', warning: 'Avertissement', info: 'Information' };
const MODULES = { energie: 'Domotique et énergie', video: 'Vidéosurveillance', alarme: 'Alarme', acces: "Contrôle d'accès" };
const TICK_MS = 5000;
const RESOLVE_MS = 60000;
const COOLDOWN_MS = 30 * 60000;
const RETRY_FOR_MS = 3600000;
const EMAIL_RE = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]+$/;
const ESCALATION_SCOPES = ['security', 'critical', 'off'];
const SNOOZE_HOURS = [1, 4, 24];
const TOKEN_RE = /^\d{5,}:[\w-]{30,}$/;

const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Adresses IP retirées des messages (« 10.10.130.1 : hôte injoignable » → « hôte injoignable »)
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g;
const scrub = (s) => String(s || '').replace(new RegExp(`${IP.source}\\s*:\\s*`, 'g'), '').replace(IP, "l'adresse enregistrée").trim();
// Même alerte malgré un chiffre qui change (« Pile faible : X (20 %) » → « (19 %) »)
const alertKey = (a) => `${a.deviceId}|${String(a.title).replace(/\d+(?:[,.]\d+)?/g, '#')}`;
const duration = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${Math.max(m, 1)} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

// ---------- Telegram ----------
async function telegram(token, method, body = {}, timeoutMs = 10000) {
  if (!TOKEN_RE.test(token || '')) throw Object.assign(new Error('Jeton du bot invalide (format 123456789:ABC…, donné par @BotFather)'), { permanent: true });
  let r;
  const form = body instanceof FormData; // envoi de photos (multipart)
  try {
    r = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, { method: 'POST', headers: form ? undefined : { 'Content-Type': 'application/json' },
      body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    // Jamais l'adresse appelée dans le message : elle contient le jeton
    throw new Error(`Telegram injoignable (${e.cause?.code || (e.name === 'TimeoutError' ? 'délai dépassé' : e.name)}) : la passerelle a-t-elle accès à Internet ?`);
  }
  const j = await r.json().catch(() => ({}));
  if (j.ok) return j.result;
  const d = String(j.description || '');
  if (j.parameters?.migrate_to_chat_id) throw Object.assign(new Error('Le groupe est devenu un supergroupe'), { migrateTo: String(j.parameters.migrate_to_chat_id) });
  if (r.status === 401 || r.status === 404) throw Object.assign(new Error('Jeton refusé par Telegram : vérifiez-le auprès de @BotFather'), { permanent: true });
  if (r.status === 403) throw Object.assign(new Error("Telegram refuse l'envoi : la personne a bloqué le bot, ou le bot a été retiré du groupe"), { permanent: true });
  if (r.status === 400 && /chat not found/i.test(d)) throw Object.assign(new Error("Conversation introuvable : la personne doit d'abord écrire au bot (/start), ou le bot être ajouté au groupe"), { permanent: true });
  if (r.status === 429) throw new Error(`Telegram limite les envois (nouvel essai dans ${j.parameters?.retry_after || 30} s)`);
  throw new Error(`Telegram : ${d || `HTTP ${r.status}`}`);
}
// Conversations qui ont écrit au bot ou l'ont ajouté à un groupe (dernières 24 h, d'après Telegram)
async function telegramChats(token) {
  const updates = await telegram(token, 'getUpdates', { limit: 100, timeout: 0, allowed_updates: ['message', 'my_chat_member', 'channel_post'] });
  const chats = new Map();
  for (const u of updates) {
    const c = u.message?.chat || u.my_chat_member?.chat || u.channel_post?.chat;
    if (!c) continue;
    const name = c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || String(c.id);
    chats.set(String(c.id), { id: String(c.id), name, type: c.type === 'private' ? 'personne' : c.type === 'channel' ? 'canal' : 'groupe', username: c.username || null });
  }
  return [...chats.values()];
}

// ---------- E-mail (SMTP) ----------
// Lecture des réponses SMTP (lignes « 250-… » puis « 250 … »)
function smtpReader(sock) {
  let buf = '', lines = [];
  const ready = [], waiting = [];
  let failure = null;
  const push = (v) => { const w = waiting.shift(); if (w) w(v); else ready.push(v); };
  const onData = (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
      lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) { push({ code: Number(line.slice(0, 3)), text: lines.map((l) => l.slice(4)).join('\n') }); lines = []; }
    }
  };
  const onEnd = (e) => { failure = failure || e; while (waiting.length) waiting.shift()(failure); };
  sock.on('data', onData);
  sock.on('error', onEnd);
  sock.on('close', () => onEnd(new Error('connexion fermée par le serveur')));
  return {
    read: () => new Promise((resolve, reject) => {
      if (ready.length) return resolve(ready.shift());
      if (failure) return reject(failure);
      waiting.push((v) => (v instanceof Error ? reject(v) : resolve(v)));
    }),
    detach: () => { sock.removeListener('data', onData); sock.removeAllListeners('error'); sock.removeAllListeners('close'); sock.on('error', () => {}); }
  };
}
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const mimeWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
// attachments : [{ name, type, buffer }] (images des caméras) → message multipart/mixed
function buildMessage({ fromName, fromAddress, to, subject, text, attachments = [] }) {
  const wrap = (buf) => buf.toString('base64').replace(/.{76}/g, '$&\r\n').replace(/\r\n$/, '');
  const body = wrap(Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf8'));
  const name = (fromName || 'Yaxaanaal').replace(/["\\\r\n]/g, '');
  const head = [
    `From: ${/^[\x20-\x7e]*$/.test(name) ? `"${name}"` : mimeWord(name)} <${fromAddress}>`,
    `To: ${to.join(', ')}`,
    `Subject: ${mimeWord(subject.replace(/[\r\n]+/g, ' '))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${(fromAddress.split('@')[1] || 'yaxaanaal.local')}>`,
    'MIME-Version: 1.0'
  ];
  const textPart = ['Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64'];
  if (!attachments.length) return [...head, ...textPart, 'Auto-Submitted: auto-generated', '', body].join('\r\n');
  const boundary = `yax-${crypto.randomBytes(12).toString('hex')}`;
  const file = (a) => String(a.name || 'image.jpg').replace(/[^\w.-]/g, '_');
  return [
    ...head, `Content-Type: multipart/mixed; boundary="${boundary}"`, 'Auto-Submitted: auto-generated', '',
    `--${boundary}`, ...textPart, '', body,
    ...attachments.flatMap((a) => [`--${boundary}`, `Content-Type: ${a.type || 'image/jpeg'}; name="${file(a)}"`, 'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${file(a)}"`, '', wrap(a.buffer)]),
    `--${boundary}--`
  ].join('\r\n');
}
const SMTP_NET = { ECONNREFUSED: 'connexion refusée', ENOTFOUND: 'nom du serveur inconnu', EAI_AGAIN: 'nom du serveur introuvable (Internet ?)',
  EHOSTUNREACH: 'hôte injoignable', ENETUNREACH: 'réseau injoignable', ETIMEDOUT: 'délai dépassé', ECONNRESET: 'connexion coupée' };
// cfg : { host, port, secure: tls|starttls|none, username, password, fromAddress, fromName } ; to : adresses
async function sendMail(cfg, { to, subject, text, attachments }, { timeoutMs = 20000, tlsOptions = {} } = {}) {
  const host = String(cfg.host || '');
  const secure = cfg.secure || 'starttls';
  const port = Number(cfg.port) || (secure === 'tls' ? 465 : secure === 'starttls' ? 587 : 25);
  if (!host) throw Object.assign(new Error("Serveur d'envoi des e-mails non renseigné"), { permanent: true });
  if (cfg.username && secure === 'none') throw Object.assign(new Error('Le mot de passe ne part jamais en clair : choisissez SSL/TLS ou STARTTLS'), { permanent: true });
  const where = `Serveur d'envoi ${host}:${port}`;
  let sock = secure === 'tls' ? tls.connect({ host, port, servername: host, ...tlsOptions }) : net.connect({ host, port });
  sock.setTimeout(timeoutMs, () => sock.destroy(Object.assign(new Error('délai dépassé'), { code: 'ETIMEDOUT' })));
  let rd = smtpReader(sock);
  const expect = async (codes, what) => {
    const r = await rd.read();
    if (!codes.includes(r.code)) {
      const err = new Error(`${what} : ${r.code} ${r.text.split('\n')[0]}`.trim());
      if (r.code === 535 || r.code === 534) err.message = `Identifiant ou mot de passe d'envoi refusé par ${host} (${r.code}). Gmail : utilisez un mot de passe d'application.`;
      if (r.code >= 500) err.permanent = true;
      throw err;
    }
    return r;
  };
  const cmd = (line) => sock.write(`${line}\r\n`);
  const me = os.hostname().replace(/[^\w.-]/g, '') || 'yaxaanaal';
  try {
    await expect([220], 'Accueil du serveur');
    cmd(`EHLO ${me}`);
    let caps = (await expect([250], 'EHLO')).text;
    if (secure === 'starttls') {
      if (!/^STARTTLS\b/mi.test(caps)) throw Object.assign(new Error(`${host} ne propose pas STARTTLS : choisissez SSL/TLS (port 465)`), { permanent: true });
      cmd('STARTTLS');
      await expect([220], 'STARTTLS');
      rd.detach();
      const plain = sock;
      sock = tls.connect({ socket: plain, servername: host, ...tlsOptions });
      sock.setTimeout(timeoutMs, () => sock.destroy(Object.assign(new Error('délai dépassé'), { code: 'ETIMEDOUT' })));
      rd = smtpReader(sock);
      await new Promise((ok, ko) => { sock.once('secureConnect', ok); sock.once('error', ko); });
      cmd(`EHLO ${me}`);
      caps = (await expect([250], 'EHLO')).text;
    }
    if (cfg.username) {
      const auth = (/^AUTH[ =](.*)$/mi.exec(caps) || [])[1] || '';
      if (/\bPLAIN\b/i.test(auth) || !/\bLOGIN\b/i.test(auth)) {
        cmd(`AUTH PLAIN ${b64(`\0${cfg.username}\0${cfg.password || ''}`)}`);
        await expect([235], 'Authentification');
      } else {
        cmd('AUTH LOGIN'); await expect([334], 'Authentification');
        cmd(b64(cfg.username)); await expect([334], 'Authentification');
        cmd(b64(cfg.password || '')); await expect([235], 'Authentification');
      }
    }
    cmd(`MAIL FROM:<${cfg.fromAddress}>`);
    await expect([250], 'Expéditeur refusé');
    for (const a of to) { cmd(`RCPT TO:<${a}>`); await expect([250, 251], `Destinataire ${a} refusé`); }
    cmd('DATA');
    await expect([354], 'DATA');
    sock.write(`${buildMessage({ ...cfg, to, subject, text, attachments })}\r\n.\r\n`);
    await expect([250], 'Message refusé');
    cmd('QUIT');
  } catch (e) {
    if (e.code && SMTP_NET[e.code]) throw new Error(`${where} : ${SMTP_NET[e.code]}`);
    if (/certificate|self.signed|CERT_|unable to verify/i.test(`${e.code} ${e.message}`)) throw Object.assign(new Error(`${where} : certificat refusé (${e.code || e.message})`), { permanent: true });
    if (e.message === 'connexion fermée par le serveur') throw new Error(`${where} : connexion fermée par le serveur`);
    throw e;
  } finally {
    setTimeout(() => sock.destroy(), 200).unref();
  }
}

// ---------- Envoi des alertes ----------
class Notifier {
  // getAlerts() : liste « À traiter » sans nom de personne ; moduleOf(deviceId) : energie | video | alarme | acces | ''
  constructor({ config, save, logEvent, getAlerts, moduleOf, stateFile, siteName, siteIds }) {
    Object.assign(this, { config, save, logEvent, getAlerts, moduleOf, stateFile, siteName });
    this.siteIds = siteIds || (() => null); // identifiants des sites de cette passerelle (null : pas de contrôle)
    const n = config.notifications || {};
    config.notifications = { enabled: n.enabled !== false, telegram: n.telegram || {}, email: n.email || {}, recipients: Array.isArray(n.recipients) ? n.recipients : [] };
    this.active = new Map();   // clé → { alert, module, firstSeen, goneSince }
    this.sent = new Map();     // clé → { at, title } (retenu sur disque)
    this.resolved = new Map(); // clé → heure du rétablissement (pas de renvoi pendant 30 min)
    this.queues = new Map();   // destinataire → messages en attente
    this.flushing = new Set();
    this.health = new Map();   // destinataire → { lastOk, lastError, lastErrorAt }
    this.acks = new Map();     // clé → { kind: 'ack' | 'snooze', at, by, until } : prise en charge ou mise en sommeil d'une alerte
    this.escalated = new Map(); // clé → identifiants des destinataires de second niveau déjà prévenus
    this.startedAt = Date.now();
    this.load();
  }
  get cfg() { return this.config.notifications; }
  // Messagerie réglée : sert aussi au code de réinitialisation du mot de passe (lib/auth.js), même quand l'envoi des alertes est suspendu
  get mailReady() { return Boolean(this.cfg.email?.host); }
  sendDirect(to, subject, text) { return sendMail(this.cfg.email, { to: [to], subject, text }, this.mailOptions || {}); }

  load() {
    try {
      const s = JSON.parse(depot.lire(this.stateFile, 'utf8'));
      for (const [k, v] of Object.entries(s.sent || {})) this.sent.set(k, v);
      for (const [k, v] of Object.entries(s.resolved || {})) if (Date.now() - v < COOLDOWN_MS) this.resolved.set(k, v);
      for (const [k, v] of Object.entries(s.health || {})) this.health.set(k, v);
      for (const [k, v] of Object.entries(s.acks || {})) this.acks.set(k, v);
      for (const [k, v] of Object.entries(s.escalated || {})) this.escalated.set(k, v);
    } catch { /* premier démarrage */ }
  }
  // Site retiré ou détaché de la console : ses alertes ne sont pas « rétablies », on les oublie sans message
  forgetSite(id) { return this.forget((k) => k.startsWith(`site:${id}:`) || k.startsWith(`site:${id}|`)); }
  // Alertes qui n'ont plus d'objet : mine(clé) les désigne
  forget(mine) {
    let n = 0;
    for (const k of [...this.active.keys()]) if (mine(k)) { this.active.delete(k); n++; }
    for (const k of [...this.sent.keys()]) if (mine(k)) { this.sent.delete(k); n++; }
    for (const k of [...this.resolved.keys()]) if (mine(k)) this.resolved.delete(k);
    for (const k of [...this.acks.keys()]) if (mine(k)) this.acks.delete(k);
    for (const k of [...this.escalated.keys()]) if (mine(k)) this.escalated.delete(k);
    if (n) this.persist();
    return n;
  }
  persist() {
    const s = { sent: Object.fromEntries(this.sent), resolved: Object.fromEntries(this.resolved), health: Object.fromEntries(this.health), acks: Object.fromEntries(this.acks), escalated: Object.fromEntries(this.escalated) };
    try { depot.ecrire(this.stateFile, JSON.stringify(s)); } catch { /* disque plein */ }
  }
  start() {
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref?.();
  }
  // Appelé aussi aussitôt après une alarme ou une porte forcée (sans attendre les 5 s)
  kick() { setImmediate(() => this.tick()); }

  delayFor(a, module) {
    const security = module === 'alarme' || module === 'acces';
    if (/injoignable/i.test(a.title)) return 120000;
    if (security && a.level === 'critical') return 0;
    if (/hors horaires/i.test(a.title)) return 5 * 60000;
    return security ? 15000 : 60000;
  }
  urgentSecurity(a, module) { return a.level === 'critical' && (module === 'alarme' || module === 'acces') && !/injoignable/i.test(a.title); }

  tick(now = Date.now()) {
    let list;
    try { list = this.getAlerts(); } catch { return; }
    const seen = new Set(), fresh = [], gone = [];
    for (const a of list) {
      const key = alertKey(a);
      if (seen.has(key)) continue;
      seen.add(key);
      let st = this.active.get(key);
      if (!st) { st = { firstSeen: now }; this.active.set(key, st); }
      st.alert = a; st.goneSince = null;
      st.module = 'module' in a ? a.module || '' : this.moduleOf(a.deviceId) || ''; // alerte d'un autre site : module donné par le site
      if (this.sent.has(key) || now - st.firstSeen < this.delayFor(a, st.module)) continue;
      const back = this.resolved.get(key);
      if (back && now - back < COOLDOWN_MS && !this.urgentSecurity(a, st.module)) continue;
      fresh.push({ key, a, module: st.module });
    }
    for (const [key, st] of this.active) {
      if (seen.has(key)) continue;
      if (!st.goneSince) { st.goneSince = now; continue; }
      if (now - st.goneSince < RESOLVE_MS) continue;
      this.active.delete(key);
      const s = this.sent.get(key), esc = this.escalated.get(key) || [];
      this.acks.delete(key); this.escalated.delete(key);
      // alerte « quiet » (tous les modules injoignables) : pas de « Rétabli », un message d'événement le remplace
      if (s) { this.sent.delete(key); this.resolved.set(key, now); if (!st.alert.quiet) gone.push({ key, a: st.alert, module: st.module, since: s.at, esc }); }
    }
    // Alertes envoyées avant un redémarrage et disparues depuis
    for (const key of this.sent.keys()) {
      if (!this.active.has(key) && now - this.startedAt > RESOLVE_MS * 2) { this.sent.delete(key); this.resolved.set(key, now); this.acks.delete(key); this.escalated.delete(key); }
    }
    for (const [k, at] of this.resolved) if (now - at > COOLDOWN_MS) this.resolved.delete(k);
    if (fresh.length || gone.length) {
      for (const x of fresh) this.sent.set(x.key, { at: now, title: x.a.title });
      if (this.cfg.enabled) this.dispatch(fresh, gone, now);
      this.persist();
    }
    this.escalate(now);
    for (const id of this.queues.keys()) this.flush(id);
  }

  matches(r, x) {
    if (x.a.remote && !r.sites) return false; // alertes des autres sites (console centrale) : seulement si demandé
    // Destinataire limité à certains sites de cette passerelle : une alerte d'un autre site ne lui parvient pas ; sans site connu, elle passe
    if (x.allSites && r.localSites?.length) return false; // contenu de plusieurs sites (images de caméras de sites différents)
    const sid = x.a.siteId ?? x.siteId;
    if (r.localSites?.length && sid != null && !r.localSites.includes(sid)) return false;
    return LEVELS[x.a.level] <= LEVELS[r.level || 'warning'] && (!r.modules?.length || !x.module || r.modules.includes(x.module));
  }
  dispatch(fresh, gone, now) {
    for (const r of this.cfg.recipients) {
      if (r.enabled === false) continue;
      const mine = r.escalateAfter ? [] : fresh.filter((x) => this.matches(r, x));
      const back = gone.filter((x) => x.a.level !== 'info' && this.matches(r, x) && (!r.escalateAfter || x.esc?.includes(r.id)));
      if (mine.length || back.length) this.enqueue(r, this.compose(mine, back, now));
    }
  }
  site() { return this.siteName() || 'Site principal'; }
  // { subject, text, html } : un seul message pour toutes les alertes du même instant
  compose(fresh, back, now = Date.now()) {
    const site = this.site(), at = hhmm(now);
    const where = (x) => (x.a.site ? `${scrub(x.a.site)} · ` : ''); // alerte d'un autre site : son nom d'abord
    const item = (x) => ({ head: `${LEVEL_LABEL[x.a.level]} · ${where(x)}${scrub(x.a.title)}`, body: scrub(x.a.text) });
    const items = fresh.map(item);
    const backLines = back.map((x) => `Rétabli : ${where(x)}${scrub(x.a.title)} (après ${duration(now - x.since)})`);
    let subject;
    if (items.length === 1 && !back.length) subject = items[0].head;
    else if (!items.length && back.length === 1) subject = backLines[0];
    else subject = `${[items.length && `${items.length} ${items.length > 1 ? 'nouvelles alertes' : 'nouvelle alerte'}`, back.length && `${back.length} ${back.length > 1 ? 'rétablies' : 'rétablie'}`].filter(Boolean).join(', ')} · ${site}`;
    const text = [...items.map((i) => `${i.head}\n${i.body}`), ...(backLines.length ? [backLines.join('\n')] : []), `${site} · ${at}`].join('\n\n');
    const html = [...items.map((i) => `<b>${escHtml(i.head)}</b>\n${escHtml(i.body)}`), ...(backLines.length ? [escHtml(backLines.join('\n'))] : []), `<i>${escHtml(site)} · ${at}</i>`].join('\n\n');
    return { subject: `[Yaxaanaal] ${subject}`.slice(0, 200), text, html: html.length > 4000 ? `${html.slice(0, 3990)}…` : html };
  }

  async deliver(r, msg) {
    if (r.channel === 'telegram') {
      const token = this.cfg.telegram.token;
      if (!token) throw Object.assign(new Error('Bot Telegram non configuré'), { permanent: true });
      try {
        await telegram(token, 'sendMessage', { chat_id: r.to, text: msg.html, parse_mode: 'HTML', disable_web_page_preview: true });
      } catch (e) {
        if (!e.migrateTo) throw e;
        r.to = e.migrateTo; this.save(); // groupe devenu supergroupe : nouvel identifiant donné par Telegram
        await telegram(token, 'sendMessage', { chat_id: r.to, text: msg.html, parse_mode: 'HTML', disable_web_page_preview: true });
      }
    } else if (r.channel === 'email') {
      await sendMail(this.cfg.email, { to: [r.to], subject: msg.subject, text: msg.text }, this.mailOptions || {});
    } else throw Object.assign(new Error('Canal inconnu'), { permanent: true });
  }

  // ---------- Images des caméras (scénarios : intrusion, porte forcée…) ----------
  // Envoyées tout de suite aux destinataires concernés (niveau, module) ; un seul nouvel essai 30 s plus tard, pas de file
  // d'attente d'une heure : une image d'intrusion n'a d'intérêt que sur le moment.
  async sendImages({ title, scenario, level = 'warning', module = '', siteId, allSites = false, images = [], missing = [] }) {
    if (!this.cfg.enabled) return { disabled: true, recipients: 0, sent: 0, failed: 0 };
    const list = this.cfg.recipients.filter((r) => r.enabled !== false && !r.escalateAfter && this.matches(r, { a: { level }, module, siteId, allSites }));
    const site = this.site(), at = hhmm(Date.now());
    const head = `${LEVEL_LABEL[level] || LEVEL_LABEL.warning} · ${scrub(title)}`;
    const lines = [images.length ? `${images.length > 1 ? 'Images' : 'Image'} : ${images.map((i) => scrub(i.caption)).join(', ')}` : 'Aucune image disponible',
      missing.length && `Indisponible : ${missing.map(scrub).join(', ')}`, `Scénario « ${scrub(scenario)} »`].filter(Boolean);
    const msg = { subject: `[Yaxaanaal] ${head}`.slice(0, 200), text: `${head}\n${lines.join('\n')}\n\n${site} · ${at}`,
      html: `<b>${escHtml(head)}</b>\n${escHtml(lines.join('\n'))}\n\n<i>${escHtml(site)} · ${at}</i>`, images };
    let sent = 0, failed = 0;
    await Promise.all(list.map(async (r) => {
      try { await this.deliverImages(r, msg); this.markOk(r); sent++; }
      catch (e) {
        this.markError(r, e); failed++;
        if (!e.permanent) setTimeout(() => this.deliverImages(r, msg).then(() => this.markOk(r), (e2) => this.markError(r, e2)), 30000).unref?.();
      }
    }));
    return { recipients: list.length, sent, failed };
  }
  async deliverImages(r, msg) {
    if (!msg.images.length) return this.deliver(r, msg);
    if (r.channel === 'email') {
      return sendMail(this.cfg.email, { to: [r.to], subject: msg.subject, text: msg.text, attachments: msg.images }, { timeoutMs: 60000, ...(this.mailOptions || {}) });
    }
    if (r.channel !== 'telegram') throw Object.assign(new Error('Canal inconnu'), { permanent: true });
    const token = this.cfg.telegram.token;
    if (!token) throw Object.assign(new Error('Bot Telegram non configuré'), { permanent: true });
    const caption = msg.html.length <= 1000 ? msg.html : escHtml(msg.text.slice(0, 900));
    const post = (chat) => {
      const form = new FormData();
      form.append('chat_id', chat);
      const blob = (img) => new Blob([img.buffer], { type: img.type || 'image/jpeg' });
      if (msg.images.length === 1) {
        form.append('caption', caption); form.append('parse_mode', 'HTML');
        form.append('photo', blob(msg.images[0]), msg.images[0].name);
        return telegram(token, 'sendPhoto', form, 60000);
      }
      // Album : la légende du premier élément vaut pour tout l'album (10 images au plus)
      const imgs = msg.images.slice(0, 10);
      form.append('media', JSON.stringify(imgs.map((img, i) => ({ type: 'photo', media: `attach://p${i}`, ...(i ? {} : { caption, parse_mode: 'HTML' }) }))));
      imgs.forEach((img, i) => form.append(`p${i}`, blob(img), img.name));
      return telegram(token, 'sendMediaGroup', form, 60000);
    };
    try { await post(r.to); }
    catch (e) {
      if (!e.migrateTo) throw e;
      r.to = e.migrateTo; this.save();
      await post(r.to);
    }
  }
  // ---------- Message d'événement (courant rétabli, panne du réseau…) ----------
  // Mis en file comme une alerte (nouveaux essais pendant 1 h), aux destinataires concernés par le niveau et le module
  notifyEvent({ title, text, level = 'warning', module = '', siteId }) {
    if (!this.cfg.enabled) return 0;
    const site = this.site(), at = hhmm(Date.now());
    const head = `${LEVEL_LABEL[level] || LEVEL_LABEL.warning} · ${scrub(title)}`, body = scrub(text);
    const msg = { subject: `[Yaxaanaal] ${head}`.slice(0, 200), text: `${head}\n${body}\n\n${site} · ${at}`,
      html: `<b>${escHtml(head)}</b>\n${escHtml(body)}\n\n<i>${escHtml(site)} · ${at}</i>` };
    let n = 0;
    for (const r of this.cfg.recipients) if (r.enabled !== false && !r.escalateAfter && this.matches(r, { a: { level }, module, siteId })) { this.enqueue(r, msg); n++; }
    return n;
  }

  // ---------- Bilan mensuel de l'énergie (lib/economies.js) ----------
  // Aux seuls destinataires qui l'ont demandé (« report »), quels que soient leur niveau et leurs modules. Telegram : le résumé
  // puis le classeur (sendDocument) ; e-mail : le résumé avec le classeur joint. Un seul nouvel essai 10 min plus tard.
  // Le bilan couvre tous les sites : un destinataire limité à certains sites ne le reçoit pas
  reportRecipients() { return this.cfg.recipients.filter((r) => r.enabled !== false && r.report && !r.localSites?.length); }
  // ---------- Sauvegardes chiffrées (lib/sauvegarde.js) ----------
  // Aux destinataires qui ont coché « Sauvegardes » ; fichier trop gros pour le canal : non envoyé (e-mail 20 Mo, Telegram 45 Mo).
  backupRecipients() { return this.cfg.recipients.filter((r) => r.enabled !== false && r.backup); }
  async sendBackup(msg) {
    if (!this.cfg.enabled) return { disabled: true, recipients: 0, sent: 0, failed: 0, tooBig: 0 };
    const list = this.backupRecipients();
    const clean = { ...msg, subject: scrub(msg.subject), text: scrub(msg.text), html: scrub(msg.html), caption: msg.file.name };
    const max = { email: 20 * 1048576, telegram: 45 * 1048576 };
    let sent = 0, failed = 0, tooBig = 0;
    await Promise.all(list.map(async (r) => {
      if (msg.file.buffer.length > (max[r.channel] || 0)) { tooBig++; return; }
      try { await this.deliverReport(r, clean); this.markOk(r); sent++; }
      catch (e) {
        this.markError(r, e); failed++;
        if (!e.permanent) setTimeout(() => this.deliverReport(r, clean).then(() => this.markOk(r), (e2) => this.markError(r, e2)), 600000).unref?.();
      }
    }));
    return { recipients: list.length, sent, failed, tooBig };
  }
  async sendReport(msg) {
    if (!this.cfg.enabled) return { disabled: true, recipients: 0, sent: 0, failed: 0 };
    const list = this.reportRecipients();
    const clean = { ...msg, subject: scrub(msg.subject), text: scrub(msg.text), html: scrub(msg.html) };
    let sent = 0, failed = 0;
    await Promise.all(list.map(async (r) => {
      try { await this.deliverReport(r, clean); this.markOk(r); sent++; }
      catch (e) {
        this.markError(r, e); failed++;
        if (!e.permanent) setTimeout(() => this.deliverReport(r, clean).then(() => this.markOk(r), (e2) => this.markError(r, e2)), 600000).unref?.();
      }
    }));
    return { recipients: list.length, sent, failed };
  }
  // Rapport programmé (rapports-programmes.js) : aux destinataires choisis ; un destinataire limité à certains sites ne reçoit
  // que les rapports d'un de ses sites (jamais un rapport de tous les sites)
  async sendScheduled(ids, siteId, msg) {
    if (!this.cfg.enabled) return { disabled: true, recipients: 0, sent: 0, failed: 0 };
    const list = this.cfg.recipients.filter((r) => ids.includes(r.id) && r.enabled !== false && (!r.localSites?.length || (siteId && r.localSites.includes(siteId))));
    const clean = { ...msg, subject: scrub(msg.subject), text: scrub(msg.text), html: scrub(msg.html) };
    let sent = 0, failed = 0;
    await Promise.all(list.map(async (r) => {
      try { await this.deliverReport(r, clean); this.markOk(r); sent++; }
      catch (e) {
        this.markError(r, e); failed++;
        if (!e.permanent) setTimeout(() => this.deliverReport(r, clean).then(() => this.markOk(r), (e2) => this.markError(r, e2)), 600000).unref?.();
      }
    }));
    return { recipients: list.length, sent, failed };
  }
  async deliverReport(r, msg) {
    if (r.channel === 'email') {
      return sendMail(this.cfg.email, { to: [r.to], subject: msg.subject, text: msg.text, attachments: [msg.file, ...(msg.extra || [])] }, { timeoutMs: 60000, ...(this.mailOptions || {}) });
    }
    if (r.channel !== 'telegram') throw Object.assign(new Error('Canal inconnu'), { permanent: true });
    const token = this.cfg.telegram.token;
    if (!token) throw Object.assign(new Error('Bot Telegram non configuré'), { permanent: true });
    const post = async (chat) => {
      await telegram(token, 'sendMessage', { chat_id: chat, text: msg.html, parse_mode: 'HTML', disable_web_page_preview: true });
      const form = new FormData();
      form.append('chat_id', chat);
      form.append('caption', msg.caption || `Détail : ${msg.file.name}`);
      form.append('document', new Blob([msg.file.buffer], { type: msg.file.type }), msg.file.name);
      await telegram(token, 'sendDocument', form, 60000);
      for (const f of msg.extra || []) {
        const x = new FormData();
        x.append('chat_id', chat);
        x.append('caption', f.name);
        x.append('document', new Blob([f.buffer], { type: f.type }), f.name);
        await telegram(token, 'sendDocument', x, 60000);
      }
    };
    try { await post(r.to); }
    catch (e) {
      if (!e.migrateTo) throw e;
      r.to = e.migrateTo; this.save();
      await post(r.to);
    }
  }
  enqueue(r, msg) {
    const q = this.queues.get(r.id) || [];
    q.push({ msg, tries: 0, next: 0, at: Date.now() });
    if (q.length > 30) q.splice(0, q.length - 30);
    this.queues.set(r.id, q);
    this.flush(r.id);
  }
  async flush(id) {
    if (this.flushing.has(id)) return;
    const q = this.queues.get(id);
    if (!q?.length || q[0].next > Date.now()) return;
    this.flushing.add(id);
    try {
      while (q.length && q[0].next <= Date.now()) {
        const r = this.cfg.recipients.find((x) => x.id === id);
        if (!r) { this.queues.delete(id); break; }
        const item = q[0];
        try {
          await this.deliver(r, item.msg);
          q.shift();
          this.markOk(r);
        } catch (e) {
          item.tries += 1;
          this.markError(r, e);
          if (e.permanent || Date.now() - item.at > RETRY_FOR_MS) { q.shift(); continue; }
          item.next = Date.now() + Math.min(30000 * 2 ** (item.tries - 1), 15 * 60000);
          break;
        }
      }
      if (!q.length) this.queues.delete(id);
    } finally { this.flushing.delete(id); }
  }
  markOk(r) {
    const h = this.health.get(r.id) || {};
    if (h.lastError) this.logEvent('notifications', 'admin', `Envoi des alertes à ${r.name} rétabli`, this.channelLabel(r));
    this.health.set(r.id, { lastOk: Date.now() });
    this.persist();
  }
  markError(r, e) {
    const h = this.health.get(r.id) || {};
    if (!h.lastError) this.logEvent('notifications', 'admin', `Envoi des alertes à ${r.name} impossible`, `${this.channelLabel(r)} · ${e.message}`);
    this.health.set(r.id, { ...h, lastError: e.message, lastErrorAt: Date.now() });
    this.persist();
  }
  channelLabel(r) { return r.channel === 'telegram' ? 'Telegram' : 'e-mail'; }

  // ---------- Réglages (back-office) ----------
  publicView() {
    const t = this.cfg.telegram, m = this.cfg.email;
    return {
      enabled: this.cfg.enabled,
      telegram: { configured: Boolean(t.token), bot: t.botUsername ? `@${t.botUsername}` : null, botName: t.botName || null },
      email: { configured: Boolean(m.host && m.fromAddress), host: m.host || '', port: m.port || null, secure: m.secure || 'starttls',
        username: m.username || '', hasPassword: Boolean(m.password), fromAddress: m.fromAddress || '', fromName: m.fromName || 'Yaxaanaal' },
      recipients: this.cfg.recipients.map((r) => {
        const h = this.health.get(r.id) || {};
        return { id: r.id, name: r.name, channel: r.channel, to: r.to, level: r.level, escalateAfter: r.escalateAfter || null, modules: r.modules || [], report: Boolean(r.report), backup: Boolean(r.backup), sites: Boolean(r.sites), localSites: r.localSites || [], enabled: r.enabled !== false,
          lastOk: h.lastOk || null, lastError: h.lastError || null, lastErrorAt: h.lastErrorAt || null, queued: this.queues.get(r.id)?.length || 0 };
      }),
      escalation: { scope: this.escalationScope() },
      modules: MODULES
    };
  }
  // ---------- Prise en charge, mise en sommeil et escalade ----------
  escalationScope() { return ESCALATION_SCOPES.includes(this.cfg.escalation?.scope) ? this.cfg.escalation.scope : 'security'; }
  setEscalationScope(scope, by) {
    if (!ESCALATION_SCOPES.includes(scope)) throw Object.assign(new Error('Portée de l\'escalade inconnue (security, critical ou off)'), { status: 400 });
    this.cfg.escalation = { scope };
    this.save();
    this.logEvent('notifications', 'site', `Escalade des alertes : ${{ security: 'alertes critiques d\'alarme et de contrôle d\'accès', critical: 'toutes les alertes critiques', off: 'désactivée' }[scope]}`, '', by);
  }
  // Une alerte escalade si elle est critique, pas « quiet », et dans la portée choisie
  escalates(a, module) {
    const scope = this.escalationScope();
    if (scope === 'off' || a.level !== 'critical' || a.quiet) return false;
    return scope === 'critical' || module === 'alarme' || module === 'acces';
  }
  // Une alerte critique d'alarme ou de contrôle d'accès ne se met jamais en sommeil
  canSnooze(a, module) { return !(a.level === 'critical' && (module === 'alarme' || module === 'acces')); }
  moduleOfAlert(a) { return 'module' in a ? a.module || '' : this.moduleOf(a.deviceId) || ''; }
  ackState(key, now = Date.now()) {
    const k = this.acks.get(key);
    if (!k) return null;
    if (k.kind === 'snooze' && k.until <= now) return null;
    return k;
  }
  // Liste « À traiter » enrichie : clé, état de prise en charge, mise en sommeil permise. L'auteur n'est rendu qu'avec les noms.
  decorate(list, names = false, now = Date.now()) {
    return list.map((a) => {
      const key = alertKey(a), k = this.ackState(key, now), module = this.moduleOfAlert(a);
      return { ...a, key, canSnooze: this.canSnooze(a, module), ack: k ? { kind: k.kind, at: k.at, until: k.until || null, ...(names ? { by: k.by } : {}) } : null };
    });
  }
  keyOf(a) { return alertKey(a); }
  find(key) {
    const st = this.active.get(key);
    if (!st) throw Object.assign(new Error('Alerte inconnue ou déjà rétablie'), { status: 404 });
    return st;
  }
  ack(key, by, now = Date.now()) {
    const st = this.find(key);
    this.acks.set(key, { kind: 'ack', at: now, by: by || '' });
    this.persist();
    this.logEvent(st.alert.deviceId, 'ack', `Alerte prise en charge : ${scrub(st.alert.title)}`, '', by);
    // Les destinataires qui ont reçu l'alerte savent que quelqu'un s'en occupe (sans nom de personne)
    if (this.cfg.enabled && this.sent.has(key)) {
      const done = this.escalated.get(key) || [], x = { a: st.alert, module: st.module };
      const msg = this.composeNote(`Prise en charge : ${st.alert.title}`, `Alerte prise en charge à ${hhmm(now)}. Elle reste ouverte tant que la cause existe.`);
      for (const r of this.cfg.recipients) if (r.enabled !== false && (!r.escalateAfter || done.includes(r.id)) && this.matches(r, x)) this.enqueue(r, msg);
    }
    return this.ackState(key, now);
  }
  snooze(key, hours, by, now = Date.now()) {
    const st = this.find(key);
    if (!SNOOZE_HOURS.includes(Number(hours))) throw Object.assign(new Error('Durée de sommeil inconnue (1, 4 ou 24 heures)'), { status: 400 });
    if (!this.canSnooze(st.alert, st.module)) throw Object.assign(new Error("Une alerte critique d'alarme ou de contrôle d'accès ne se met pas en sommeil"), { status: 409 });
    this.acks.set(key, { kind: 'snooze', at: now, until: now + Number(hours) * 3600000, by: by || '' });
    this.persist();
    this.logEvent(st.alert.deviceId, 'ack', `Alerte mise en sommeil ${hours} h : ${scrub(st.alert.title)}`, '', by);
    return this.ackState(key, now);
  }
  unack(key, by) {
    const st = this.find(key);
    if (!this.acks.delete(key)) return null;
    this.persist();
    this.logEvent(st.alert.deviceId, 'ack', `Prise en charge retirée : ${scrub(st.alert.title)}`, '', by);
    return null;
  }
  composeNote(title, body, now = Date.now()) {
    const site = this.site(), at = hhmm(now), head = scrub(title);
    return { subject: `[Yaxaanaal] ${head}`.slice(0, 200), text: `${head}\n${scrub(body)}\n\n${site} · ${at}`, html: `<b>${escHtml(head)}</b>\n${escHtml(scrub(body))}\n\n<i>${escHtml(site)} · ${at}</i>` };
  }
  // Alerte envoyée au premier niveau et restée sans prise en charge au bout du délai du destinataire : un seul message, jamais répété
  escalate(now) {
    if (!this.cfg.enabled) return;
    let changed = false;
    for (const [key, st] of this.active) {
      const s = this.sent.get(key);
      if (!s || st.goneSince || !this.escalates(st.alert, st.module)) continue; // une alerte disparue n'escalade pas
      const k = this.acks.get(key);
      if (k && (k.kind === 'ack' || k.until > now)) continue;
      const base = Math.max(s.at, k?.until || 0), done = this.escalated.get(key) || [];
      const targets = this.cfg.recipients.filter((r) => r.enabled !== false && r.escalateAfter && !done.includes(r.id) && now - base >= r.escalateAfter * 60000 && this.matches(r, { a: st.alert, module: st.module }));
      if (!targets.length) continue;
      for (const r of targets) {
        const wait = duration(now - base), msg = this.compose([{ a: st.alert, module: st.module }], [], now);
        msg.subject = msg.subject.replace('[Yaxaanaal] ', '[Yaxaanaal] Sans réponse · ');
        msg.text = `Sans réponse depuis ${wait}.\n\n${msg.text}`; msg.html = `<b>Sans réponse depuis ${escHtml(wait)}.</b>\n\n${msg.html}`;
        this.enqueue(r, msg);
        done.push(r.id);
      }
      this.escalated.set(key, done);
      this.logEvent(st.alert.deviceId, 'ack', `Alerte sans prise en charge, escalade : ${scrub(st.alert.title)}`, `${targets.length} destinataire${targets.length > 1 ? 's' : ''} du second niveau`);
      changed = true;
    }
    if (changed) this.persist();
  }
  setEnabled(on, by) {
    if (this.cfg.enabled === Boolean(on)) return;
    this.cfg.enabled = Boolean(on); this.save();
    this.logEvent('notifications', 'site', on ? 'Envoi des alertes activé' : 'Envoi des alertes désactivé', '', by);
  }
  async setTelegram(token, by) {
    token = String(token || '').trim();
    if (!token) {
      this.cfg.telegram = {}; this.save();
      this.logEvent('notifications', 'site', 'Bot Telegram retiré', '', by);
      return;
    }
    const me = await telegram(token, 'getMe');
    this.cfg.telegram = { token, botUsername: me.username || '', botName: me.first_name || '' };
    this.save();
    this.logEvent('notifications', 'site', 'Bot Telegram connecté', me.username ? `@${me.username}` : '', by);
  }
  async telegramChats() {
    if (!this.cfg.telegram.token) throw Object.assign(new Error("Connectez d'abord le bot Telegram"), { status: 400 });
    return telegramChats(this.cfg.telegram.token);
  }
  setEmail(b, by) {
    const host = String(b.host || '').trim().toLowerCase();
    const secure = ['tls', 'starttls', 'none'].includes(b.secure) ? b.secure : 'starttls';
    const port = b.port === '' || b.port == null ? (secure === 'tls' ? 465 : secure === 'starttls' ? 587 : 25) : Number(b.port);
    const username = String(b.username || '').trim();
    const fromAddress = String(b.fromAddress || '').trim() || (EMAIL_RE.test(username) ? username : '');
    const fromName = String(b.fromName || '').trim().slice(0, 60) || 'Yaxaanaal';
    const bad = (m) => Object.assign(new Error(m), { status: 400 });
    if (!host) { this.cfg.email = {}; this.save(); this.logEvent('notifications', 'site', "Envoi d'e-mails retiré", '', by); return; }
    if (!/^[a-z0-9.-]+$/.test(host) || host.length > 253) throw bad("Nom du serveur d'envoi invalide (ex. smtp.gmail.com)");
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw bad('Port invalide');
    if (!EMAIL_RE.test(fromAddress)) throw bad("Adresse de l'expéditeur requise (ex. alertes@monecole.sn)");
    if (username && secure === 'none') throw bad('Le mot de passe ne part jamais en clair : choisissez SSL/TLS ou STARTTLS');
    const same = this.cfg.email.host === host && this.cfg.email.username === username;
    const password = typeof b.password === 'string' && b.password ? b.password : same ? this.cfg.email.password || '' : '';
    this.cfg.email = { host, port, secure, username, password, fromAddress, fromName };
    this.save();
    this.logEvent('notifications', 'site', "Envoi d'e-mails configuré", `${host}:${port} · expéditeur ${fromAddress}`, by);
  }
  checkRecipient(b, current = {}) {
    const bad = (m) => Object.assign(new Error(m), { status: 400 });
    const channel = b.channel ?? current.channel;
    if (!['telegram', 'email'].includes(channel)) throw bad('Canal inconnu (telegram ou email)');
    const to = String(b.to ?? current.to ?? '').trim();
    if (channel === 'email' && !EMAIL_RE.test(to)) throw bad('Adresse e-mail invalide');
    if (channel === 'telegram' && !/^-?\d{3,20}$/.test(to)) throw bad('Conversation Telegram invalide : choisissez-la dans la liste');
    const level = b.level ?? current.level ?? 'warning';
    if (!(level in LEVELS)) throw bad('Niveau inconnu');
    const modules = Array.isArray(b.modules) ? [...new Set(b.modules)] : current.modules || [];
    if (modules.some((m) => !MODULES[m])) throw bad('Module inconnu');
    const name = String(b.name ?? current.name ?? '').trim().slice(0, 60) || to;
    const report = Boolean(b.report ?? current.report); // bilan mensuel de l'énergie
    const backup = Boolean(b.backup ?? current.backup); // sauvegardes chiffrées automatiques
    const sites = Boolean(b.sites ?? current.sites); // alertes des autres sites (console centrale)
    // Sites de cette passerelle dont il reçoit les alertes (vide : tous)
    let localSites = b.localSites ?? current.localSites ?? [];
    if (!Array.isArray(localSites)) throw bad('Liste de sites invalide');
    localSites = [...new Set(localSites.map(String))];
    const known = this.siteIds();
    if (known && localSites.some((s) => !known.includes(s))) throw bad('Site inconnu');
    if (known && localSites.length >= known.length) localSites = []; // tous les sites cochés = aucune limite
    // Second niveau : ne reçoit que les alertes restées sans prise en charge au bout de N minutes ; null = premier niveau
    let escalateAfter = 'escalateAfter' in b ? b.escalateAfter : current.escalateAfter ?? null;
    if (escalateAfter === '' || escalateAfter === 0 || escalateAfter === false) escalateAfter = null;
    if (escalateAfter != null) {
      escalateAfter = Number(escalateAfter);
      if (!Number.isInteger(escalateAfter) || escalateAfter < 1 || escalateAfter > 240) throw bad("Délai d'escalade invalide (1 à 240 minutes)");
    }
    return { channel, to, level, modules: modules.length === Object.keys(MODULES).length ? [] : modules, name, report, backup, sites, localSites, escalateAfter };
  }
  addRecipient(b, by) {
    const r = { id: crypto.randomBytes(6).toString('hex'), ...this.checkRecipient(b), enabled: true, addedAt: Date.now() };
    if (this.cfg.recipients.some((x) => x.channel === r.channel && x.to === r.to)) throw Object.assign(new Error('Ce destinataire est déjà dans la liste'), { status: 409 });
    if (r.channel === 'telegram' && !this.cfg.telegram.token) throw Object.assign(new Error("Connectez d'abord le bot Telegram"), { status: 400 });
    if (r.channel === 'email' && !this.cfg.email.host) throw Object.assign(new Error("Renseignez d'abord le serveur d'envoi des e-mails"), { status: 400 });
    this.cfg.recipients.push(r); this.save();
    this.logEvent('notifications', 'site', `Destinataire des alertes ajouté : ${r.name}`, this.channelLabel(r), by);
    return r;
  }
  updateRecipient(id, b, by) {
    const r = this.cfg.recipients.find((x) => x.id === id);
    if (!r) throw Object.assign(new Error('Destinataire inconnu'), { status: 404 });
    Object.assign(r, this.checkRecipient({ ...b, channel: r.channel, to: r.to }, r));
    if ('enabled' in b) r.enabled = Boolean(b.enabled);
    this.save();
    this.logEvent('notifications', 'site', `Destinataire des alertes modifié : ${r.name}`, r.enabled ? '' : 'envoi suspendu', by);
    return r;
  }
  // Site retiré : il quitte la liste des destinataires limités ; un destinataire qui n'avait que lui est suspendu (jamais élargi à tous les sites)
  forgetLocalSite(id, by) {
    for (const r of this.cfg.recipients) {
      if (!r.localSites?.includes(id)) continue;
      r.localSites = r.localSites.filter((s) => s !== id);
      if (!r.localSites.length) { r.enabled = false; this.logEvent('notifications', 'site', `Destinataire des alertes suspendu : ${r.name}`, 'son seul site a été retiré', by); }
    }
    this.save();
  }
  removeRecipient(id, by) {
    const r = this.cfg.recipients.find((x) => x.id === id);
    if (!r) throw Object.assign(new Error('Destinataire inconnu'), { status: 404 });
    this.cfg.recipients = this.cfg.recipients.filter((x) => x.id !== id);
    this.queues.delete(id); this.health.delete(id);
    this.save(); this.persist();
    this.logEvent('notifications', 'site', `Destinataire des alertes retiré : ${r.name}`, '', by);
  }
  // Message d'essai, envoyé tout de suite (erreur renvoyée telle quelle au back-office)
  async test(id) {
    const r = this.cfg.recipients.find((x) => x.id === id);
    if (!r) throw Object.assign(new Error('Destinataire inconnu'), { status: 404 });
    const site = this.site(), at = hhmm(Date.now());
    const what = { critical: 'urgentes seulement', warning: 'urgentes et avertissements', info: 'toutes (urgentes, avertissements, informations)' }[r.level];
    const mods = r.modules?.length ? r.modules.map((m) => MODULES[m]).join(', ') : 'tous les modules';
    const text = `Essai d'envoi depuis Yaxaanaal : les alertes de ce site arriveront ici.\nAlertes reçues : ${what} · ${mods}.${r.report ? "\nBilan mensuel de l'énergie : le 1er du mois à 8 h." : ''}${r.backup ? '\nSauvegardes chiffrées de la passerelle : à chaque sauvegarde automatique.' : ''}${r.sites ? '\nAlertes des autres sites rattachés à cette console : aussi.' : ''}${r.localSites?.length ? `\nSites suivis : ${r.localSites.length} sur ${(this.siteIds() || []).length || r.localSites.length}.` : ''}`;
    const msg = { subject: `[Yaxaanaal] Essai d'envoi · ${site}`, text: `${text}\n\n${site} · ${at}`, html: `<b>Essai d'envoi</b>\n${escHtml(text)}\n\n<i>${escHtml(site)} · ${at}</i>` };
    try { await this.deliver(r, msg); this.markOk(r); } catch (e) { this.markError(r, e); throw Object.assign(new Error(e.message), { status: 502 }); }
  }
}

module.exports = { ESCALATION_SCOPES, SNOOZE_HOURS, Notifier, sendMail, telegram, telegramChats, alertKey, scrub, MODULES, LEVELS };
