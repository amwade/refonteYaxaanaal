'use strict';
// Aiguillage des requêtes, dans le même ordre que les vérifications de sécurité.
const http = require('http');
const https = require('https');
const mesures = require('../../modules/energie/service/mesures');
const { SUIVANT } = require('./suivant');
const acces_zkteco = require('../../modules/acces/controller/zkteco');
const sites_liaison = require('../../modules/sites/controller/liaison');
const systeme_certificat = require('../../modules/systeme/controller/certificat');
const comptes_auth = require('../../modules/comptes/controller/auth');
const comptes_accesInternet = require('../../modules/comptes/controller/acces-internet');
const sites_reglages = require('../../modules/sites/controller/reglages');
const sites_sitesLocaux = require('../../modules/sites/controller/sites-locaux');
const energie_horaires = require('../../modules/energie/controller/horaires');
const alertes_alertes = require('../../modules/alertes/controller/alertes');
const video_video = require('../../modules/video/controller/video');
const video_boitiers = require('../../modules/video/controller/boitiers');
const systeme_https = require('../../modules/systeme/controller/https');
const systeme_sauvegarde = require('../../modules/systeme/controller/sauvegarde');
const systeme_surveillance = require('../../modules/systeme/controller/surveillance');
const systeme_interventions = require('../../modules/systeme/controller/interventions');
const systeme_diagnostic = require('../../modules/systeme/controller/diagnostic-site');
const sites_console = require('../../modules/sites/controller/console');
const alertes_notifications = require('../../modules/alertes/controller/notifications');
const alarme_intrusions = require('../../modules/alarme/controller/intrusions');
const alertes_rapportsProgrammes = require('../../modules/alertes/controller/rapports-programmes');
const alertes_scenarios = require('../../modules/alertes/controller/scenarios');
const alertes_scenes = require('../../modules/alertes/controller/scenes');
const energie_bilans = require('../../modules/energie/controller/bilans');
const energie_tarifs = require('../../modules/energie/controller/tarifs');
const alarme_alarmes = require('../../modules/alarme/controller/alarmes');
const acces_acces = require('../../modules/acces/controller/acces');
const video_cameras = require('../../modules/video/controller/cameras');
const video_detection = require('../../modules/video/controller/detection');
const energie_capteurs = require('../../modules/energie/controller/capteurs');
const energie_compteurs = require('../../modules/energie/controller/compteurs');
const energie_solaire = require('../../modules/energie/controller/solaire');
const energie_anomalies = require('../../modules/energie/controller/anomalies');
const energie_groupe = require('../../modules/energie/controller/groupe');
const energie_equipements = require('../../modules/energie/controller/equipements');
const jumeau_jumeaux = require('../../modules/jumeau/controller/jumeaux');

exports.fonctions = (app) => {
app.handle = async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);
  if (req.method === 'OPTIONS') return app.send(res, 204, '');

  // Terminaux ZKTeco (protocole PUSH / ADMS) : ce sont eux qui appellent la passerelle
  if ((await acces_zkteco.zkteco(app, { req, res, url, parts })) !== SUIVANT) return;

  // Session du back-office (cookie) : null pour le front
  const ip = app.clientAddr(req), where = ip === 'local' ? 'PC de la passerelle' : `poste ${ip}`;
  const secure = Boolean(req.socket.encrypted);
  // Liaison entre passerelles (lib/sites.js) : appelée par les sites, avec leur jeton (rattacher : clé de rattachement), en HTTPS seulement
  if ((await sites_liaison.liaison(app, { req, res, parts, ip, secure })) !== SUIVANT) return;
  // HTTP → HTTPS : toujours depuis l'extérieur du réseau local, et sur le réseau local si « HTTPS obligatoire » est coché.
  // Jamais pour le PC de la passerelle (rien ne sort de la machine) ni pour la page du certificat (à installer d'abord).
  if (!secure && app.httpsReady() && ip !== 'local' && (!app.isLan(ip) || app.config.https?.force === true) && parts[0] !== 'certificat') {
    const host = (() => { try { return new URL(`http://${req.headers.host || 'localhost'}`).hostname; } catch { return 'localhost'; } })();
    res.writeHead(req.method === 'GET' || req.method === 'HEAD' ? 302 : 307, { Location: `https://${host}${app.httpsPort === 443 ? '' : `:${app.httpsPort}`}${req.url}`, ...app.NO_STORE });
    return res.end();
  }
  const sess = app.auth.session(req, ip);
  const actor = sess ? `${sess.name} · ${where}` : '';
  const frontLocked = !sess && app.frontNeedsLogin(ip);

  // Certificat de l'autorité locale (libre : c'est un certificat public, à installer sur les téléphones et les PC)
  if ((await systeme_certificat.certificat(app, { res, parts })) !== SUIVANT) return;

  if (parts[0] === 'api') {
    const M = req.method;
    if (M !== 'GET' && !app.sameOrigin(req)) return app.send(res, 403, { error: "Requête refusée : elle ne vient pas d'une page de la passerelle" });
    if (sess && M !== 'GET') app.auth.touch(sess); // toute action prolonge la session ; le rafraîchissement automatique (GET) non
    // Vue complète (noms, auteurs, identifiants) : back-office seulement. La supervision demande ?vue=supervision, même avec une
    // session ouverte (elle n'affiche alors que des interrupteurs en plus) : un écran de supervision ne montre jamais de nom.
    const full = Boolean(sess) && url.searchParams.get('vue') !== 'supervision';
    const deny = () => app.send(res, 401, { error: 'Connexion à l’espace client requise' }, 'application/json', app.NO_STORE);
    // Rôles : operate (tout compte), manage (gestionnaire de site, administrateur), admin. 403 si la session n'a pas le rôle.
    const can = (cap) => app.auth.can(sess, cap);
    const refuse = (cap) => (sess ? app.send(res, 403, { error: app.auth.capError(cap) }, 'application/json', app.NO_STORE) : deny());
    // Supervision fermée (poste extérieur, ou connexion exigée partout) : seules les routes de connexion restent libres
    if (frontLocked && parts[1] !== 'auth' && parts[1] !== 'photo' && !(parts[1] === 'backup' && app.firstRunAccess(ip))) return deny();
    // Compte limité à d'autres sites : seulement la page Sites (et la connexion)
    if (app.remoteOnly(sess) && !['auth', 'sites', 'config'].includes(parts[1])) return app.send(res, 403, { error: "Votre compte ne donne accès qu'aux autres sites (Sites et espaces → Sites et bâtiments)" }, 'application/json', app.NO_STORE);
    // Serveur en ligne : rien de ce qui demande un boîtier sur le site (lecture permise : listes vides)
    const off = app.HOSTED && M !== 'GET' && app.hostedOff(parts);
    if (off) return sess ? app.send(res, 409, { error: off }) : deny();
    // Compte limité à certains sites de la passerelle : listes filtrées, fiches et commandes des autres sites refusées
    if (await app.siteGuard({ req, res, url, parts, M, sess })) return;
    // Accès aux contenus depuis Internet (lib/acces-internet.js) : un compte limité ne commande ni ne lit les contenus d'un module coupé
    if (app.internetGuard({ res, parts, M, sess, ip })) return;

    // Photo prise avec un téléphone (QR code de la fiche d'une personne) : sans session, protégée par le jeton du lien
    if ((await acces_acces.photoMobile(app, { req, res, parts, M })) !== SUIVANT) return;

    // ----- Connexion et comptes du back-office -----
    // POST login → { user } ou { need2fa, ticket } · POST login2 { ticket, code } · POST setup (code si poste du réseau local) ·
    // POST forgot { login } (toujours { ok }) · POST reset { login, code, password } · session : POST 2fa/start { current } ·
    // POST 2fa/enable { code } → { codes } · POST 2fa/disable { current, code } · POST 2fa/codes { current } · POST email { email, current } ·
    // admin : POST policy { require2faAdmins } · POST|DELETE support { days, role } · POST accounts/:u/email · DELETE accounts/:u/2fa
    if ((await comptes_auth.auth(app, { req, res, parts, ip, where, secure, sess, actor, M, deny, can, refuse })) !== SUIVANT) return;

    if ((await comptes_accesInternet.accesInternet(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;

    if ((await sites_reglages.config(app, { res, parts, M, full })) !== SUIVANT) return;

    // Sites de cette passerelle (lib/sites-locaux.js). GET /api/local-sites (gestionnaire) : sites et appareils avec leur site ·
    // admin : POST '' { name, hours: same|always, tariffPerKwh, buildings } (bâtiments rattachés d'un coup) · DELETE :id (site vide) ·
    // gestionnaire : POST :id/attach { ids } (rattacher des appareils, « principal » pour le premier site)
    if ((await sites_sitesLocaux.sitesLocaux(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;

    // Calendrier du site. Libre : GET /api/calendar (horaires, jours fériés, périodes, aujourd'hui). Back-office :
    // GET suggest?year= (jours fériés du Sénégal et ramadan estimés) · POST holidays {date, name} · POST holidays/senegal {year} ·
    // DELETE holidays/:date · POST periods {name, from, to, week, estimated} · POST|DELETE periods/:id
    if ((await energie_horaires.calendrier(app, { req, res, url, parts, actor, M, can, refuse })) !== SUIVANT) return;
    // Aperçu d'un planning avant de l'enregistrer (back-office) : description et prochaines actions sur 7 jours
    if ((await energie_horaires.apercuPlanning(app, { req, res, parts, M, can, refuse })) !== SUIVANT) return;
    if ((await sites_reglages.reglages(app, { req, res, url, parts, actor, M, can, refuse })) !== SUIVANT) return;
    // À traiter et Activité : réservés aux sessions du back-office (vue réduite si la supervision les demande)
    if ((await alertes_alertes.alertes(app, { req, res, parts, sess, ip, actor, M, full, deny, can, refuse })) !== SUIVANT) return;
    if ((await video_video.etatVideo(app, { res, parts, M })) !== SUIVANT) return;
    if ((await alertes_alertes.journal(app, { res, url, parts, sess, ip, M, full, deny, can })) !== SUIVANT) return;

    // ----- Alertes envoyées hors de l'écran (back-office) -----
    // GET /api/notifications · POST { enabled } · POST telegram { token } · POST telegram/chats · POST email { host, port, secure,
    // username, password?, fromAddress, fromName } · POST recipients { channel, to, name, level, modules } ·
    // POST|DELETE recipients/:id · POST recipients/:id/test. Jeton du bot et mot de passe SMTP jamais renvoyés.
    // Accès à distance (administrateur) : GET /api/https (certificat, adresses, réglages) ·
    // POST /api/https { force, frontLogin } (« HTTPS obligatoire » sur le réseau local, connexion exigée pour la supervision)
    if ((await systeme_https.https(app, { req, res, parts, secure, actor, M, can, refuse })) !== SUIVANT) return;
    if ((await systeme_surveillance.surveillance(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;
    if ((await require('../../modules/systeme/controller/abonnement').abonnement(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;
    if ((await systeme_interventions.interventions(app, { req, res, url, parts, sess, actor, M, full, can, refuse })) !== SUIVANT) return;
    if ((await systeme_diagnostic.diagnostic(app, { req, res, parts, sess, actor, M, full, can, refuse })) !== SUIVANT) return;

    // ----- Sauvegarde et restauration chiffrées (administrateur ; restauration aussi au premier démarrage, sur le PC de la passerelle) -----
    // GET /api/backup · POST key { passphrase, replace } · POST key/check { passphrase } · POST download (fichier .yaxsave) ·
    // POST auto { enabled, frequency, hour, keep, dir } · POST run · GET files/:nom · POST inspect (corps = le fichier, phrase dans
    // l'en-tête X-Yax-Phrase, encodée) → { token, summary } · POST restore { token } → 202, la passerelle redémarre
    if ((await systeme_sauvegarde.sauvegarde(app, { req, res, parts, ip, where, sess, actor, M, can, refuse })) !== SUIVANT) return;

    // ----- Plusieurs sites -----
    // Console : GET /api/sites (sites permis au compte, « ce site » compris) · GET :id (état frais demandé au site) ·
    // POST :id/switch { deviceId, on } (operate, si le site le permet) · admin : POST invite { name, url } → clé ·
    // POST :id/key (nouvelle clé) · POST :id { name } · DELETE :id. Ce site : POST link { key } · POST link/options { commands, siteUrl } ·
    // DELETE link (admin).
    if ((await sites_console.console(app, { req, res, parts, sess, actor, M, deny, can, refuse })) !== SUIVANT) return;

    if ((await alertes_notifications.notifications(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;
    if ((await alarme_intrusions.intrusions(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;
    if ((await alertes_rapportsProgrammes.rapportsProgrammes(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;

    // Scénarios entre modules (back-office) : GET liste et choix possibles · POST ajout · POST /:id modification ou { enabled }
    // · DELETE /:id · POST /:id/run exécution à la demande
    if ((await alertes_scenarios.scenarios(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;
    if ((await alertes_scenes.scenes(app, { req, res, url, parts, sess, ip, actor, M, full, can, refuse })) !== SUIVANT) return;

    // Courant électrique. Libre : GET /api/power (état, tension, coupures du mois, événements des 30 derniers jours ; noms
    // d'équipements seulement). Back-office : POST /api/power/restart { ids, on } (redémarrage échelonné de plusieurs équipements)
    if ((await energie_bilans.courant(app, { req, res, url, parts, actor, M, full, can, refuse })) !== SUIVANT) return;

    // Économies et bilan mensuel. Libre : GET /api/savings/summary (tuile de la supervision, chiffres seuls, sans nom).
    // Back-office : GET /api/savings?month=AAAA-MM (bilan, mois disponibles, envoi) · GET /api/savings/report.xlsx?month= ·
    // POST /api/savings/report/send { month } (envoi tout de suite aux destinataires du bilan)
    // GET /api/energy/today : profil du jour (libre comme /api/devices, 60 s de cache)
    if ((await energie_bilans.energie(app, { res, url, parts, M })) !== SUIVANT) return;
    if ((await energie_bilans.economies(app, { req, res, url, parts, actor, M, can, refuse })) !== SUIVANT) return;
    // Grille tarifaire (GET manage, POST et DELETE admin : /api/tariff-grid) et recharges Woyofal (manage : /api/recharges)
    if ((await energie_tarifs.tarifs(app, { req, res, parts, M, actor, full, can, refuse })) !== SUIVANT) return;

    // Export des mesures (back-office) : GET /api/export.xlsx | export.csv ?devices=&from=&to=&step=&slot=&slotStart=&slotEnd=&days=
    // (anciens liens : ?hours=24&device=id) · GET /api/export/info : mesures disponibles et pas possibles
    if ((await energie_bilans.exportMesures(app, { res, url, parts, M, can, refuse })) !== SUIVANT) return;

    // Centrales d'alarme : GET liste (front : sans identifiant) · le reste au back-office
    if ((await alarme_alarmes.alarmes(app, { req, res, parts, sess, ip, actor, M, full, deny, can, refuse })) !== SUIVANT) return;

    // Contrôle d'accès. Front : état des terminaux et passages sans nom. Back-office : tout le reste.
    if ((await acces_acces.acces(app, { req, res, url, parts, secure, sess, ip, actor, M, full, can })) !== SUIVANT) return;

    if ((await video_boitiers.boitiers(app, { req, res, parts, actor, M, can, refuse })) !== SUIVANT) return;

    if ((await video_detection.detection(app, { req, res, url, parts, actor, M, can, refuse })) !== SUIVANT) return;

    if ((await video_cameras.cameras(app, { req, res, parts, sess, ip, actor, M, full, deny, can, refuse })) !== SUIVANT) return;

    // ----- Capteurs Bluetooth (lib/capteurs.js) -----
    // GET libre (vue réduite pour la supervision) ; recherche, ajout et retrait : administrateur ; fiche : gestionnaire de site
    if ((await energie_capteurs.capteurs(app, { req, res, url, parts, sess, actor, M, full, deny, can, refuse })) !== SUIVANT) return;

    // Compteur général d'un site. GET libre (vue réduite) ; ajout, adresse, retrait : administrateur ; abonnement : gestionnaire
    if ((await energie_compteurs.compteurs(app, { req, res, url, parts, sess, actor, M, full, deny, can, refuse })) !== SUIVANT) return;
    // Production solaire d'un site : même règle que le compteur général
    if ((await energie_solaire.solaire(app, { req, res, url, parts, sess, actor, M, full, deny, can, refuse })) !== SUIVANT) return;
    if ((await energie_groupe.groupe(app, { req, res, parts, actor, M, full, can, refuse })) !== SUIVANT) return;
    if ((await energie_anomalies.anomalies(app, { req, res, url, parts, sess, actor, M, deny, can, refuse })) !== SUIVANT) return;

    if ((await energie_equipements.equipements(app, { req, res, url, parts, sess, actor, M, full, deny, can, refuse })) !== SUIVANT) return;
    // Jumeaux numériques des pièces : session et habilitation du compte pour chaque plan, photo et export
    if ((await jumeau_jumeaux.jumeaux(app, { req, res, url, parts, sess, ip, actor, M, full, deny, can, refuse })) !== SUIVANT) return;
    return app.send(res, 404, { error: 'Route inconnue' });
  }

  // Script du lecteur vidéo, servi par go2rtc (seul ce fichier est relayé)
  if (url.pathname === '/go2rtc/video-rtc.js' && req.method === 'GET') {
    const js = await app.video.playerScript().catch(() => null);
    if (!js) return app.send(res, 503, '// Vidéo en continu indisponible', 'text/javascript; charset=utf-8');
    return app.send(res, 200, js, 'text/javascript; charset=utf-8', { 'Cache-Control': 'no-cache' });
  }

  // Pages : / (front), /connexion, /admin/ (back-office : toute la partie /admin/ exige une session)
  const redirect = (to) => { res.writeHead(302, { Location: to, ...app.NO_STORE }); res.end(); };
  if (url.pathname === '/connexion' || url.pathname === '/connexion.html') return sess ? redirect(url.searchParams.get('retour') === 'supervision' ? '/' : '/admin/') : app.serveFile(res, 'connexion.html', true);
  if (url.pathname === '/photo') return app.serveFile(res, 'photo.html', true);
  // Supervision fermée : page de connexion, puis retour à la supervision
  const frontPage = ['/', '/index.html', '/mural', '/mural.html', '/mur-cameras', '/mur-cameras.html'].includes(url.pathname);
  if (frontLocked && frontPage) return redirect('/connexion?retour=supervision');
  // Compte limité à d'autres sites : pas de supervision de ce site-ci
  if (app.remoteOnly(sess) && frontPage) return redirect('/admin/#sites');
  // Affichage mural (hall, poste de garde) : mêmes données que la supervision, sans aucune commande
  if (url.pathname === '/mural') return app.serveFile(res, 'mural.html', false);
  // Mur de caméras : mêmes règles d'accès que la supervision
  if (url.pathname === '/mur-cameras') return app.serveFile(res, 'mur-cameras.html', false);
  if (parts[0] === 'admin') {
    if (!sess) {
      if (req.method === 'GET' && (parts.length === 1 || /\.html$/.test(url.pathname))) return redirect('/connexion');
      return app.send(res, 401, 'Connexion à l’espace client requise', 'text/plain; charset=utf-8', app.NO_STORE);
    }
    if (url.pathname === '/admin') return redirect('/admin/');
  }
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.endsWith('/') ? `${decodeURIComponent(url.pathname.slice(1))}index.html` : decodeURIComponent(url.pathname.slice(1));
  return app.serveFile(res, rel, parts[0] === 'admin');
};
};
