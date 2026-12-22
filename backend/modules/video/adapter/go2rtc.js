// Vidéo en continu des caméras : go2rtc (programme externe, licence MIT, https://github.com/AlexxIT/go2rtc)
// convertit le RTSP des caméras pour le navigateur (WebRTC, sinon MSE par WebSocket), sans réencoder.
//
// La passerelle lance go2rtc, lui donne la liste des flux, et ne relaie que ce dont le lecteur a besoin :
// - la connexion WebSocket du lecteur pour UNE caméra connue (/api/cameras/:id/live) ;
// - le script du lecteur (video-rtc.js).
// L'API de go2rtc n'est jamais exposée : elle renvoie les adresses des caméras avec leur mot de passe et
// accepte n'importe quelle source. Elle écoute donc sur 127.0.0.1, avec un mot de passe aléatoire à chaque
// démarrage, exigé même en local (local_auth).

'use strict';
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const { writeAtomic } = require('../../../core/repository/fichiers');
const net = require('net');
const path = require('path');

const hideCreds = (s) => String(s).replace(/([a-z][a-z0-9+.-]*:\/\/)[^@/\s]+@/gi, '$1***@');

// Adresse RTSP complète pour go2rtc : identifiants insérés, voie de retour audio désactivée
function sourceUrl(uri, username, password) {
  try {
    const u = new URL(uri);
    if (!u.username && username) { u.username = username; u.password = password || ''; }
    u.hash = 'backchannel=0';
    return u.toString();
  } catch { return uri; }
}

// Lit au passage les messages texte que go2rtc envoie au lecteur (trames WebSocket non masquées), sans rien modifier,
// pour repérer {"type":"error"}. S'arrête dès la première trame vidéo (binaire) ou après 256 ko.
function watchErrors(stream, onError) {
  let buf = Buffer.alloc(0), headers = true, seen = 0;
  const stop = () => { stream.off('data', onData); buf = null; };
  function onData(d) {
    seen += d.length;
    if (seen > 256 * 1024) return stop();
    buf = Buffer.concat([buf, d]);
    if (headers) {
      const i = buf.indexOf('\r\n\r\n');
      if (i < 0) return;
      buf = buf.subarray(i + 4); headers = false;
    }
    while (buf.length >= 2) {
      const op = buf[0] & 0x0f;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (buf[1] & 0x80) off += 4;
      if (op === 2) return stop();
      if (buf.length < off + len) return;
      if (op === 1) {
        try { const m = JSON.parse(buf.subarray(off, off + len).toString('utf8')); if (m.type === 'error') onError(String(m.value || '')); } catch { /* pas du JSON */ }
      }
      buf = buf.subarray(off + len);
    }
  }
  stream.on('data', onData);
}

class VideoBridge {
  constructor({ binPath, workDir, apiPort = 1984, webrtcPort = 8555 }) {
    Object.assign(this, { binPath, workDir, apiPort, webrtcPort });
    this.user = 'yaxaanaal';
    this.pass = crypto.randomBytes(18).toString('base64url');
    this.proc = null;
    this.running = false;
    this.error = null;
    this.version = null;
    this.streamsKey = null;
    this.queue = Promise.resolve();
    this.retryMs = 5000;
    this.retryTimer = null;
    this.stopping = false;
  }

  get installed() { return fs.existsSync(this.binPath); }
  get configPath() { return path.join(this.workDir, 'go2rtc.json'); }
  get authHeader() { return 'Basic ' + Buffer.from(`${this.user}:${this.pass}`).toString('base64'); }

  status() {
    return { installed: this.installed, running: this.running, error: this.error, version: this.version, webrtcPort: this.webrtcPort };
  }

  // streams : { nom: 'rtsp://…' }. Relance go2rtc seulement si la liste a changé. Appels mis en file.
  sync(streams) {
    this.queue = this.queue.then(() => this.applyStreams(streams)).catch((e) => { this.error = e.message; });
    return this.queue;
  }

  async applyStreams(streams) {
    if (!this.installed) { this.error = null; return; }
    const key = JSON.stringify(streams);
    if (key === this.streamsKey && (this.running || !Object.keys(streams).length)) return;
    this.streamsKey = key;
    await this.stopProcess();
    if (!Object.keys(streams).length) { this.error = null; return; } // aucune caméra : inutile d'ouvrir des ports
    const config = {
      api: { listen: `127.0.0.1:${this.apiPort}`, username: this.user, password: this.pass, local_auth: true },
      rtsp: { listen: '' },
      webrtc: { listen: `:${this.webrtcPort}`, ice_servers: [] }, // réseau local : pas de serveur STUN public
      log: { level: 'warn' },
      streams
    };
    // JSON est du YAML valide : go2rtc le lit tel quel. Fichier lisible par l'utilisateur seul (mots de passe).
    fs.mkdirSync(this.workDir, { recursive: true });
    writeAtomic(this.configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
    await this.startProcess();
  }

  async startProcess() {
    clearTimeout(this.retryTimer);
    this.stopping = false;
    this.error = null;
    const proc = spawn(this.binPath, ['-config', this.configPath], { cwd: this.workDir, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    this.proc = proc;
    const out = (d) => String(d).split('\n').filter(Boolean).forEach((l) => console.log(`[vidéo] ${hideCreds(l)}`));
    proc.stdout.on('data', out);
    proc.stderr.on('data', out);
    proc.on('error', (e) => { this.error = `go2rtc ne démarre pas : ${e.message}`; });
    proc.on('exit', (code, signal) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.running = false;
      if (this.stopping) return;
      this.error = `go2rtc s'est arrêté (${signal || `code ${code}`}) : nouvel essai dans ${Math.round(this.retryMs / 1000)} s`;
      this.retryTimer = setTimeout(() => { this.queue = this.queue.then(() => this.startProcess()).catch(() => {}); }, this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 60000);
    });
    // Attendre que l'API réponde (5 s au plus)
    for (let i = 0; i < 25 && this.proc === proc; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${this.apiPort}/api`, { headers: { Authorization: this.authHeader }, signal: AbortSignal.timeout(1000) });
        if (r.ok) { this.version = (await r.json()).version || null; this.running = true; this.retryMs = 5000; return; }
      } catch { /* pas encore prêt */ }
      await new Promise((ok) => setTimeout(ok, 200));
    }
    if (this.proc === proc && !this.running) this.error = this.error || `go2rtc ne répond pas sur le port ${this.apiPort}`;
  }

  stopProcess() {
    clearTimeout(this.retryTimer);
    const proc = this.proc;
    if (!proc) return Promise.resolve();
    this.stopping = true;
    this.running = false;
    return new Promise((ok) => {
      const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* déjà arrêté */ } ok(); }, 3000);
      proc.once('exit', () => { clearTimeout(t); ok(); });
      try { proc.kill(); } catch { clearTimeout(t); ok(); }
      this.proc = null;
    });
  }

  stopNow() { if (this.proc) { this.stopping = true; try { this.proc.kill(); } catch { /* déjà arrêté */ } } }

  // Relaie la connexion WebSocket du lecteur vers go2rtc, pour le seul flux `src` choisi par la passerelle.
  // onError(texte) : appelé pour chaque message d'erreur de go2rtc (ex. mot de passe refusé par la caméra).
  proxyWebSocket(req, socket, head, src, onError) {
    if (!this.running) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nVidéo indisponible');
      return;
    }
    const up = net.connect(this.apiPort, '127.0.0.1');
    const close = () => { socket.destroy(); up.destroy(); };
    up.on('connect', () => {
      // Pas d'en-tête Origin (go2rtc refuserait l'origine de la passerelle), ni cookies, ni identifiants du navigateur
      const skip = new Set(['host', 'authorization', 'origin', 'cookie', 'referer']);
      const lines = [`GET /api/ws?src=${encodeURIComponent(src)} HTTP/1.1`, `Host: 127.0.0.1:${this.apiPort}`, `Authorization: ${this.authHeader}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        if (!skip.has(req.rawHeaders[i].toLowerCase())) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      up.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head && head.length) up.write(head);
      if (onError) watchErrors(up, onError);
      socket.pipe(up);
      up.pipe(socket);
    });
    up.on('error', close);
    socket.on('error', close);
    up.on('close', close);
    socket.on('close', close);
  }

  // Script du lecteur fourni par go2rtc (même version que le programme)
  async playerScript() {
    if (!this.running) return null;
    const r = await fetch(`http://127.0.0.1:${this.apiPort}/video-rtc.js`, { headers: { Authorization: this.authHeader }, signal: AbortSignal.timeout(3000) });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  }
}

module.exports = { VideoBridge, sourceUrl, hideCreds };
