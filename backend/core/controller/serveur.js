'use strict';
// Pages statiques, WebSocket, serveurs HTTP et HTTPS.
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { rejectUpgrade } = require('../websocket');
const { TlsManager } = require('../../modules/systeme/service/tls');
const { describeWeek } = require('../../modules/energie/service/calendrier');
const { formatSetupCode } = require('../../modules/comptes/service/mise-en-service');

exports.fonctions = (app) => {
app.serveFile = function serveFile(res, rel, privateFile) {
  const f = path.normalize(path.join(app.DIST_DIR, rel));
  const file = f.startsWith(app.DIST_DIR + path.sep) && fs.existsSync(f) && !fs.statSync(f).isDirectory() ? f : null;
  if (!file) {
    // Aucun écran construit : le dire plutôt qu'un « Introuvable » qui ferait croire à une mauvaise adresse
    if (rel.endsWith('.html') && !fs.existsSync(path.join(app.DIST_DIR, 'index.html'))) {
      return app.send(res, 503, "L'interface n'est pas construite. Lancez : node backend/demarrer.js", 'text/plain; charset=utf-8');
    }
    return app.send(res, 404, 'Introuvable', 'text/plain; charset=utf-8');
  }
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': app.MIME[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
    ...(ext === '.html' ? app.HTML_HEADERS : {}), 'Cache-Control': privateFile || ext === '.html' ? 'no-store' : 'no-cache' });
  // Serveur en ligne : la page le sait avant tout affichage
  if (ext === '.html' && app.HOSTED) return res.end(fs.readFileSync(file, 'utf8').replace('<html ', '<html data-hosted="1" '));
  fs.createReadStream(file).pipe(res);
};
// WebSocket du lecteur : /api/cameras/:id/live?stream=main|sub → go2rtc, pour cette caméra uniquement
app.onUpgrade = function onUpgrade(req, socket, head) {
  const url = new URL(req.url, 'http://localhost');
  // Liaison d'un module raccordé par Internet (lib/liens.js) : avant toute règle de session, le module n'en a pas ;
  // HTTPS seulement (le mot de passe du module ne protège pas ce canal, le chiffrement et le jeton si).
  if (url.pathname.startsWith('/m/')) {
    if (!req.socket.encrypted) return rejectUpgrade(socket, 403, 'Liaison des modules en HTTPS seulement');
    app.traceLien('demande de', req.socket.remoteAddress);
    return app.liens.accept(req, socket, head, url.pathname.slice(3), String(req.socket.remoteAddress || ''));
  }
  // Liaison d'un boîtier de site (caméras d'un site distant) : mêmes règles que celle d'un module
  if (url.pathname.startsWith('/b/')) {
    if (!req.socket.encrypted) return rejectUpgrade(socket, 403, 'Liaison des boîtiers en HTTPS seulement');
    return app.boitiers.accept(req, socket, head, url.pathname.slice(3), String(req.socket.remoteAddress || ''));
  }
  // Même règle que la supervision : depuis l'extérieur (ou si la connexion est exigée partout), une session est requise
  const ip = app.clientAddr(req);
  const wsSess = app.auth.session(req, ip);
  if (app.frontNeedsLogin(ip) && !wsSess) { socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return; }
  if (app.remoteOnly(wsSess)) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  const m = url.pathname.match(/^\/api\/cameras\/([^/]+)\/live$/);
  let cam = null;
  try { cam = m && app.cameras.get(decodeURIComponent(m[1])); } catch { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
  if (!cam || !cam.cfg.streams?.length) { socket.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
  const scope = app.localScope(wsSess);
  if (scope && !scope.has(app.localSites.of(cam.cfg))) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; } // compte limité à d'autres sites
  if (app.internetLimited(wsSess, ip, 'video', app.localSites.of(cam.cfg))) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  // Mot de passe refusé il y a moins de 5 min : on ne laisse pas go2rtc réessayer (blocage du compte de la caméra)
  if (cam.client.paused) { socket.end('HTTP/1.1 423 Locked\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nMot de passe refusé : vidéo suspendue'); return; }
  app.video.proxyWebSocket(req, socket, head, app.liveName(cam, url.searchParams.get('stream')), (msg) => {
    if (!app.LIVE_AUTH_ERROR.test(msg) || cam.client.paused) return;
    cam.client.pauseAfterRefusal();
    app.logEvent(cam.cfg.id, 'error', `Caméra ${cam.cfg.name} : mot de passe refusé`, 'Vidéo et image suspendues 5 min pour ne pas bloquer le compte');
  });
};
};

exports.demarrer = (app) => {
;

app.HTML_HEADERS = { 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'", 'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff' };
;

app.port = Number(process.env.PORT) || app.config.port || 3000;
app.onRequest = (req, res) => { app.handle(req, res).catch((e) => app.send(res, 500, { error: e.message })); };
app.server = http.createServer(app.onRequest);
;
app.server.on('upgrade', app.onUpgrade);
// HTTPS (lib/tls.js) : même application sur un second port (3443 par défaut), certificat de l'autorité locale ou fourni.
// config.https = { enabled, port, force } ; HTTPS_PORT pour un autre port (tests). Échec : la passerelle reste en HTTP.
app.httpsPort = Number(process.env.HTTPS_PORT) || app.config.https?.port || 3443;
app.tls = null; app.secureServer = null; app.httpsError = null;
app.httpsReady = () => Boolean(app.secureServer?.listening);
if (app.config.https?.enabled !== false) {
  try {
    app.tls = new TlsManager({ dataDir: app.DATA_DIR, logEvent: app.logEvent, extra: () => app.config.https?.addresses || [] });
    const st = app.tls.ensure();
    app.secureServer = https.createServer({ key: st.key, cert: st.cert, minVersion: 'TLSv1.2' }, app.onRequest);
    app.secureServer.on('upgrade', app.onUpgrade);
    if (app.TRACE_LIENS) {
      const far = (s) => !/^(127\.|::1$|::ffff:127\.)/.test(String(s.remoteAddress || ''));
      app.secureServer.on('connection', (s) => { s.yaxFrom = s.remoteAddress; if (far(s)) app.traceLien('TCP de', s.yaxFrom); });
      // L'adresse est relevée à la connexion : une poignée de main coupée par le module ne l'a plus
      app.secureServer.on('tlsClientError', (e, s) => { const from = s.yaxFrom || s._parent?.yaxFrom || s.remoteAddress || 'adresse inconnue'; if (far({ remoteAddress: from })) app.traceLien('TLS refusé avec', from, e.code || e.message); });
    }
    let httpsTries = 0;
    app.secureServer.on('error', (e) => {
      if (e.code === 'EADDRINUSE' && app.RELAUNCHED && httpsTries++ < 40) { setTimeout(() => app.secureServer.listen(app.httpsPort, '0.0.0.0'), 500); return; }
      app.httpsError = e.code === 'EADDRINUSE' ? `port ${app.httpsPort} déjà utilisé` : e.message; console.error(`HTTPS indisponible : ${app.httpsError}`);
    });
    app.tls.onChange((n) => { app.secureServer.setSecureContext({ key: n.key, cert: n.cert, minVersion: 'TLSv1.2' }); console.log('HTTPS : certificat renouvelé'); });
    // adresses du PC (DHCP), échéance, certificat fourni : vérifiés toutes les 10 min
    setInterval(() => { try { app.tls.refresh(); } catch (e) { console.error(`HTTPS : certificat non renouvelé (${e.message})`); } }, 600000).unref();
    app.secureServer.listen(app.httpsPort, '0.0.0.0', () => console.log(`HTTPS : https://localhost:${app.httpsPort} (${st.mode === 'custom' ? 'certificat fourni' : 'autorité locale, certificat à installer : page /certificat'})`));
  } catch (e) { app.httpsError = e.message; console.error(`HTTPS désactivé : ${e.message}`); app.secureServer = null; }
}
app.httpTries = 0;
app.server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && app.RELAUNCHED && app.httpTries++ < 40) { setTimeout(() => app.server.listen(app.port, '0.0.0.0'), 500); return; }
  console.error(e.code === 'EADDRINUSE' ? `Port ${app.port} déjà utilisé : une autre passerelle tourne-t-elle déjà ?` : e.message);
  process.exit(1);
});
app.server.listen(app.port, '0.0.0.0', () => {
  console.log(`Yaxaanaal : supervision sur http://localhost:${app.port}`);
  console.log(`Collecte toutes les ${app.pollMs / 1000} s, agrégation par ${app.BUCKET_MIN} min, horaires : ${describeWeek(app.calendar.cal.week)}`);
  for (const d of app.devices.values()) console.log(`  • ${d.cfg.name} → ${app.isLink(d.cfg.host) ? 'par Internet' : `http://${d.cfg.host}`}`);
  for (const c of app.cameras.values()) console.log(`  • ${/^caméra\b/i.test(c.cfg.name) ? '' : 'Caméra '}${c.cfg.name} → ${c.cfg.host} (${c.cfg.method === 'onvif' ? `ONVIF, port ${c.cfg.onvifPort}` : 'RTSP'})`);
  for (const a of app.config.alarms) console.log(`  • Alarme ${a.name} → ${a.host}${a.port ? `:${a.port}` : ''} (${[a.manufacturer, a.model].filter(Boolean).join(' ')})`);
  for (const t of app.config.accessTerminals) console.log(`  • Accès ${t.name} → ${t.brand === 'zkteco' ? `ZKTeco n° ${t.serial} (ADMS)` : `${t.host}${t.port ? `:${t.port}` : ''}`} (${[t.manufacturer, t.model].filter(Boolean).join(' ')})`);
  console.log(`Contrôle d'accès : ${app.access.vault.users.length} utilisateur(s) ; terminaux ZKTeco : serveur ADMS sur le port ${app.port}`);
  console.log(app.auth.configured ? `Espace client : http://localhost:${app.port}/admin/ (${app.auth.accounts.length} compte${app.auth.accounts.length > 1 ? 's' : ''})`
    : `Espace client : aucun compte. Créez le premier sur ce PC (http://localhost:${app.port}/connexion) ou depuis un poste du réseau local avec le code de mise en service ${formatSetupCode(app.setupCode.ensure())}`);
  console.log(app.video.installed ? `Vidéo en continu : go2rtc (${path.relative(app.RACINE, app.video.binPath)}), WebRTC sur le port ${app.video.webrtcPort}`
    : 'Vidéo en continu désactivée : go2rtc absent (voir README, § 9). Les caméras affichent leur image fixe.');
});
};
