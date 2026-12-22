#!/usr/bin/env node
'use strict';
// Diagnostic d'un appareil réel (lot 6) : relève en lecture seule les réponses qui servent à vérifier les points « non vérifié sur
// matériel » du projet, et écrit un rapport à transmettre au développeur.
//   node backend/tools/diagnostic.js <type> <adresse[:port]> [--utilisateur admin] [--sortie fichier.json] [--forcer] [--adresse-publique]
//   types : module · compteur · camera-hikvision · acces-hikvision · acces-dahua · alarme-hikvision
// Le mot de passe se lit dans YAX_DIAG_MOT_DE_PASSE (vide : aucun), sinon il est demandé au clavier (sans écho) : jamais dans la ligne
// de commande.
// Règles : GET seulement, aucune écriture ; un seul refus de mot de passe puis arrêt, et pas de nouvel essai pendant 5 min (30 min si
// l'appareil se dit verrouillé), même en relançant l'outil (témoin dans le dossier temporaire) ; Digest seulement (jamais Basic) ;
// redirections non suivies ; adresses privées seulement ; aucune boucle ; une seule demande à la fois ; réponses tronquées à 6 000 caractères.
// Le rapport est nettoyé sur des formats connus (voir nettoyer) : il se relit avant l'envoi.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DigestClient } = require('../modules/acces/adapter/digest');
const { ShellyClient } = require('../modules/energie/adapter/shelly');

const MAX = 6000;
const MAX_LU = 256000; // un appareil défaillant ou hostile ne doit pas bloquer le nettoyage
const PAUSE_MIN = 5, PAUSE_VERROU_MIN = 30;
const GET_RPC = /^[A-Za-z]+\.(Get|List)[A-Za-z]*$/; // méthodes de lecture seulement
// Pour ces méthodes, seuls ces champs sont gardés : le reste (adresse de la plateforme et jeton de liaison, serveur MQTT) identifie le site
const PROJECTION = { 'Ws.GetConfig': ['enable', 'ssl_ca'], 'Ws.GetStatus': ['connected'] };
const PRESETS = {
  module: { kind: 'rpc', label: 'Module de mesure et de relais', items: [
    ['Shelly.GetDeviceInfo'], ['Shelly.GetStatus'], ['Shelly.GetConfig'], ['Sys.GetStatus'], ['Switch.GetConfig', { id: 0 }], ['Switch.GetStatus', { id: 0 }],
    ['Schedule.List'], ['Ws.GetConfig'], ['Ws.GetStatus'], ['Shelly.GetComponents', { dynamic_only: true, include: ['config', 'status'], offset: 0 }]] },
  compteur: { kind: 'rpc', label: 'Compteur général triphasé', items: [
    ['Shelly.GetDeviceInfo'], ['Shelly.GetStatus'], ['EM.GetConfig', { id: 0 }], ['EM.GetStatus', { id: 0 }], ['EMData.GetStatus', { id: 0 }],
    ['EMData.GetRecords', { id: 0 }], ['Sys.GetStatus'], ['Ws.GetConfig']] },
  'camera-hikvision': { kind: 'digest', label: 'Caméra Hikvision (ISAPI)', items: [
    '/ISAPI/System/deviceInfo', '/ISAPI/Streaming/channels/101', '/ISAPI/Streaming/channels/101/picture', '/ISAPI/Image/channels/1', '/ISAPI/Image/channels/1/capabilities',
    '/ISAPI/PTZCtrl/channels/1/capabilities', '/ISAPI/PTZCtrl/channels/1/status', '/ISAPI/System/IO/outputs'] },
  'acces-hikvision': { kind: 'digest', label: "Terminal d'accès Hikvision (ISAPI)", items: [
    '/ISAPI/System/deviceInfo', '/ISAPI/AccessControl/UserInfo/capabilities?format=json', '/ISAPI/AccessControl/UserInfo/Count?format=json',
    '/ISAPI/AccessControl/RemoteControl/door/capabilities', '/ISAPI/AccessControl/CaptureFaceData/capabilities', '/ISAPI/AccessControl/CaptureFingerPrint/capabilities',
    '/ISAPI/AccessControl/FingerPrintUpload/capabilities?format=json', '/ISAPI/Intelligent/FDLib/capabilities?format=json'] },
  'acces-dahua': { kind: 'digest', label: "Terminal d'accès Dahua (CGI)", items: [
    '/cgi-bin/magicBox.cgi?action=getSystemInfo', '/cgi-bin/magicBox.cgi?action=getDeviceType', '/cgi-bin/configManager.cgi?action=getConfig&name=AccessControl',
    '/cgi-bin/recordFinder.cgi?action=getCaps&name=AccessControlCardRec'] },
  'alarme-hikvision': { kind: 'digest', label: "Centrale d'alarme Hikvision AX PRO (ISAPI)", items: [
    '/ISAPI/System/deviceInfo', '/ISAPI/Security/sessionLogin/capabilities?username={utilisateur}', '/ISAPI/SecurityCP/status/subSystems', '/ISAPI/SecurityCP/status/zones',
    '/ISAPI/SecurityCP/status/outputStatus'] }
};

// ----- Nettoyage -----
// Mots qui rendent une clé sensible. Une clé se découpe en mots (camelCase, tirets, chiffres) : « keyFrameInterval » n'est pas une clé secrète,
// « macAddress », « Password1 » et « deviceName » en sont.
const MOTS = new Set(['serial', 'sn', 'mac', 'pass', 'password', 'passwd', 'pwd', 'secret', 'token', 'cookie', 'session', 'auth', 'authorization', 'key',
  'salt', 'challenge', 'ssid', 'lat', 'lon', 'lng', 'latitude', 'longitude', 'location', 'name', 'user', 'username', 'login', 'server', 'url', 'uri', 'host',
  'hostname', 'email', 'phone', 'imei', 'uuid', 'guid', 'deviceid', 'bssid']);
function cleSensible(nom) {
  const mots = String(nom).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const colle = mots.join('');
  if (/keyframe/.test(colle)) return mots.some((m) => m !== 'key' && m !== 'frame' && MOTS.has(m));
  return mots.some((m) => MOTS.has(m)) || MOTS.has(colle);
}
const echapperXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

function nettoyerTexte(texte, { motDePasse = '', adresse = '' } = {}) {
  let s = texte;
  if (motDePasse.length >= 3) {
    for (const forme of new Set([motDePasse, encodeURIComponent(motDePasse), JSON.stringify(motDePasse).slice(1, -1), echapperXml(motDePasse)])) s = s.split(forme).join('<masqué>');
  }
  if (adresse) {
    s = s.split(adresse).join('<adresse>');
    const hote = adresse.split(':')[0];
    if (hote.length >= 3) s = s.split(hote).join('<adresse>');
  }
  s = s.replace(/\b(?:wss?|https?|mqtts?|rtsps?|ftp):\/\/[^\s"'<>]+/gi, '<url>');
  s = s.replace(/\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g, '<mac>');
  s = s.replace(/(?<![0-9A-Fa-f])[0-9A-Fa-f]{12}(?![0-9A-Fa-f])/g, (m) => (/^\d{12}$/.test(m) ? m : '<mac>'));
  s = s.replace(/(?<=[-_:])\d{12}(?![0-9A-Fa-f])/g, '<mac>');
  s = s.replace(/(?<![\w:.])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?![\w:.])/g, (m) => (m.includes('::') || (m.match(/:/g) || []).length >= 4 ? '<adresse>' : m));
  s = s.replace(/(?<![0-9.A-Za-z])\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?(?![0-9])/g, (m) => (/^(?:255\.|0\.0\.0\.0)/.test(m) ? m : '<adresse>'));
  return s;
}
function masquerJson(v, ctx) {
  if (Array.isArray(v)) return v.map((x) => masquerJson(x, ctx));
  if (typeof v === 'string') return nettoyerTexte(v, ctx);
  if (!v || typeof v !== 'object') return v;
  const sortie = {};
  for (const [k, x] of Object.entries(v)) {
    const identifiantComposant = k.toLowerCase() === 'key' && /^[a-z_]+:\d+$/.test(String(x)); // « switch:0 » : nom d'un composant, pas un secret
    sortie[k] = x != null && cleSensible(k) && !identifiantComposant ? '<masqué>' : masquerJson(x, ctx);
  }
  return sortie;
}
// Retire d'un texte (JSON, XML, lignes « clé=valeur » ou message) ce qui identifie le site ou donne un accès : mot de passe saisi (et ses formes
// encodées), adresses IP, MAC et URL, numéros de série, jetons, noms (appareil, utilisateur, Wi-Fi) et coordonnées. Les formats inconnus
// peuvent passer : le rapport se relit.
function nettoyer(texte, ctx = {}) {
  let s = String(texte ?? '');
  if (s.length > MAX_LU) s = s.slice(0, MAX_LU);
  if (/^\s*[[{]/.test(s)) {
    try { return JSON.stringify(masquerJson(JSON.parse(s), ctx), null, 1); } catch { /* pas du JSON complet : lecture comme du texte */ }
  }
  s = s.replace(/<([A-Za-z_][\w:.-]*)((?:\s[^<>]*)?)>(<!\[CDATA\[[\s\S]*?\]\]>|[^<]*)<\/\1>/g, (m, tag, attrs, val) => (val.trim() && cleSensible(tag) ? `<${tag}${attrs}><masqué></${tag}>` : m));
  s = s.replace(/(?<![\w.:-])([A-Za-z_][\w.:-]*)(\s*=\s*)(?:"[^"]*"|'[^']*')/g, (m, nom, eg) => (cleSensible(nom) ? `${nom}${eg}"<masqué>"` : m));
  s = s.replace(/"([^"\\]{1,60})"(\s*:\s*)("(?:[^"\\]|\\.)*"|-?[\d.]+|true|false)/g, (m, cle, deuxPoints) => (cleSensible(cle) ? `"${cle}"${deuxPoints}"<masqué>"` : m));
  s = s.replace(/^([^\r\n=<>]{1,200})=([^\r\n]*)$/gm, (m, cle) => (cleSensible(cle.split('.').pop().replace(/\[\d+\]/g, '')) ? `${cle}=<masqué>` : m));
  return nettoyerTexte(s, ctx);
}
const tronquer = (s) => (s.length > MAX ? `${s.slice(0, MAX)}\n… (tronqué, ${s.length} caractères)` : s);

// ----- Adresse et arguments -----
function privee(h) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return h === 'localhost' || /^[A-Za-z0-9-]+\.local$/i.test(h);
  const [a, b] = [Number(m[1]), Number(m[2])];
  return [m[1], m[2], m[3], m[4]].every((x) => Number(x) <= 255) && (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127));
}
function analyserAdresse(adresse, { publique = false } = {}) {
  const e = (msg) => Object.assign(new Error(msg), { usage: true });
  if (!adresse || /[\s/@\\]/.test(adresse) || adresse.startsWith('[') || (adresse.match(/:/g) || []).length > 1) throw e('Adresse invalide : écrire <adresse IPv4>[:port], sans http://, sans identifiant ni mot de passe.');
  const [host, port] = adresse.split(':');
  if (!/^[A-Za-z0-9.-]+$/.test(host)) throw e('Adresse invalide : écrire <adresse IPv4>[:port].');
  if (port !== undefined && !(/^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535)) throw e('Port invalide.');
  if (!publique && !privee(host)) throw e("Adresse refusée : l'outil n'interroge que le réseau local (10.x, 172.16 à 31, 192.168.x, 127.x). Une adresse publique demande --adresse-publique.");
  return { host, port: port ? Number(port) : null };
}
function lireArguments(argv) {
  const [type, adresse, ...reste] = argv;
  const a = { type, adresse, utilisateur: 'admin', sortie: null, forcer: false, publique: false };
  for (let i = 0; i < reste.length; i++) {
    const o = reste[i];
    if (o === '--forcer') a.forcer = true;
    else if (o === '--adresse-publique') a.publique = true;
    else if (o === '--utilisateur' || o === '--sortie') {
      const v = reste[++i];
      if (!v || v.startsWith('--')) throw Object.assign(new Error(`${o} demande une valeur.`), { usage: true });
      if (o === '--utilisateur') a.utilisateur = v; else a.sortie = v;
    } else throw Object.assign(new Error(`Option inconnue : ${o}`), { usage: true });
  }
  return a;
}

// ----- Mot de passe : demandé au clavier, sans écho -----
function motDePasse() {
  if (process.env.YAX_DIAG_MOT_DE_PASSE !== undefined) {
    const v = process.env.YAX_DIAG_MOT_DE_PASSE;
    delete process.env.YAX_DIAG_MOT_DE_PASSE;
    return Promise.resolve(v);
  }
  return new Promise((ok, ko) => {
    process.stderr.write('Mot de passe de l\'appareil (vide : aucun) : ');
    const stdin = process.stdin;
    let saisie = '', esc = 0, fini = false;
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume(); stdin.setEncoding('utf8');
    const fin = (err) => {
      if (fini) return;
      fini = true;
      if (stdin.isTTY) stdin.setRawMode(false);
      stdin.pause(); stdin.off('data', lire); stdin.off('end', fermee); process.stderr.write('\n');
      if (err) ko(err); else ok(saisie);
    };
    function fermee() {
      if (saisie) fin(null);
      else fin(Object.assign(new Error('Entrée fermée : aucun mot de passe reçu. Pour une saisie vide, définir YAX_DIAG_MOT_DE_PASSE sans valeur.'), { usage: true }));
    }
    function lire(c) {
      for (const ch of c) {
        if (esc === 1) { esc = ch === '[' || ch === 'O' ? 2 : 0; continue; }       // séquence d'échappement (flèches, Échap) : ignorée
        if (esc === 2) { if (ch >= '@' && ch <= '~') esc = 0; continue; }
        if (ch === '\u001b') { esc = 1; continue; }
        if (ch === '\r' || ch === '\n' || ch === '\u0004') return fin(null);
        if (ch === '\u0003') process.exit(130);
        if (ch === '\u007f' || ch === '\b') saisie = saisie.slice(0, -1); else saisie += ch;
      }
    }
    stdin.on('data', lire);
    stdin.on('end', fermee);
  });
}

// ----- Refus unique, conservé d'une exécution à l'autre -----
function temoin(type, adresse) {
  const dossier = process.env.YAX_DIAG_TEMOINS || os.tmpdir();
  return path.join(dossier, `yax-diag-refus-${crypto.createHash('sha256').update(`${type}|${adresse}`).digest('hex').slice(0, 16)}.json`);
}
function refusRecent(type, adresse) {
  try {
    const { until } = JSON.parse(fs.readFileSync(temoin(type, adresse), 'utf8'));
    return until > Date.now() ? until : 0;
  } catch { return 0; }
}
function noterRefus(type, adresse, minutes) {
  try { fs.writeFileSync(temoin(type, adresse), JSON.stringify({ until: Date.now() + minutes * 60000 }), { mode: 0o600 }); } catch { /* dossier non inscriptible : le refus reste noté dans le rapport */ }
}

// ----- Relevé -----
async function relever({ type, adresse, utilisateur = 'admin', password = '', delaiMs }) {
  const preset = PRESETS[type], { host, port } = analyserAdresse(adresse, { publique: true });
  const resultats = [];
  const out = { resultats, arret: null, refus: null };
  const ctx = { motDePasse: password, adresse };
  const note = (chemin, statut, ms, corps, extra = {}) => resultats.push({ chemin: nettoyer(chemin, ctx), statut, ms, ...extra, corps: tronquer(nettoyer(corps, ctx)) });
  if (preset.kind === 'rpc') {
    const client = new ShellyClient({ host: adresse, password, timeoutMs: delaiMs || 8000 });
    for (const [method, params] of preset.items) {
      if (!GET_RPC.test(method)) throw new Error(`Méthode non permise : ${method}`);
      const t = Date.now();
      try {
        const brut = await client.call(method, params || {});
        const garde = PROJECTION[method];
        const r = garde ? Object.fromEntries(garde.filter((k) => k in brut).map((k) => [k, brut[k]])) : brut;
        note(method, 'ok', Date.now() - t, JSON.stringify(r, null, 1));
      } catch (e) {
        note(method, e.auth ? 'refusé' : 'erreur', Date.now() - t, e.message);
        if (e.auth || e.busy || /refusée|injoignable|délai dépassé|Pas de réponse/.test(e.message)) {
          out.arret = e.auth ? 'Mot de passe refusé ou absent : arrêt, aucun nouvel essai.' : 'Appareil injoignable ou saturé : arrêt.';
          if (e.auth && password) out.refus = PAUSE_MIN;
          break;
        }
      }
    }
  } else {
    const client = new DigestClient({ host, port, username: utilisateur, password, timeoutMs: delaiMs || 10000, strict: true });
    for (const modele of preset.items) {
      const chemin = modele.replace('{utilisateur}', encodeURIComponent(utilisateur));
      const t = Date.now();
      try {
        const r = await client.request('GET', chemin);
        const binaire = /^(image|application\/octet)/i.test(r.type) || r.buffer.includes(0);
        const redirige = r.status >= 300 && r.status < 400; // jamais suivie : elle pourrait mener hors du réseau
        note(modele, r.status, Date.now() - t, redirige ? 'Redirection non suivie.' : binaire ? `<binaire, ${r.buffer.length} octets>` : r.buffer.toString('utf8'), { type: r.type.split(';')[0] });
      } catch (e) {
        note(modele, e.auth ? 'refusé' : 'erreur', Date.now() - t, e.message);
        if (e.auth || e.network || e.insecure) {
          out.arret = e.auth ? 'Mot de passe refusé : arrêt, aucun nouvel essai (l\'appareil peut verrouiller le compte).'
            : e.insecure ? 'Authentification Basic demandée : le mot de passe n\'a pas été envoyé. Arrêt.' : 'Appareil injoignable : arrêt.';
          if (e.auth) out.refus = /verrouillé/.test(e.message) ? PAUSE_VERROU_MIN : PAUSE_MIN;
          break;
        }
      }
    }
  }
  return out;
}

let CTX = {};
async function principal(argv) {
  let a;
  try { a = lireArguments(argv); } catch (e) { console.error(`Erreur : ${e.message}`); return 64; }
  if (!a.type || !PRESETS[a.type] || !a.adresse) {
    console.error(`Usage : node backend/tools/diagnostic.js <type> <adresse[:port]> [--utilisateur admin] [--sortie fichier.json] [--forcer] [--adresse-publique]\nTypes : ${Object.keys(PRESETS).join(', ')}`);
    return 64;
  }
  analyserAdresse(a.adresse, { publique: a.publique });
  CTX = { adresse: a.adresse };
  const jusque = refusRecent(a.type, a.adresse);
  if (jusque && !a.forcer) {
    console.error(`Un mot de passe a été refusé par cet appareil il y a peu : plus aucun essai avant ${new Date(jusque).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} pour ne pas verrouiller le compte. Vérifier le mot de passe, ou relancer avec --forcer à vos risques.`);
    return 3;
  }
  if (PRESETS[a.type].kind === 'rpc' && a.utilisateur !== 'admin') console.error('Note : les modules se connectent toujours avec « admin » ; --utilisateur est ignoré.');
  const password = await motDePasse();
  CTX = { adresse: a.adresse, motDePasse: password };
  const res = await relever({ ...a, password });
  if (res.refus) noterRefus(a.type, a.adresse, res.refus);
  const rapport = { outil: 'diagnostic Yaxaanaal', date: new Date().toISOString(), type: a.type, appareil: PRESETS[a.type].label, node: process.version, arret: res.arret,
    resultats: res.resultats,
    note: 'Rapport nettoyé : mot de passe saisi, adresses IP et MAC, adresses de serveurs, numéros de série, jetons, noms (appareil, utilisateur, réseau Wi-Fi) et coordonnées sont masqués. '
      + 'Le nettoyage porte sur des formats connus : relire avant l\'envoi, une donnée d\'un format inattendu peut subsister. Le contenu vient de l\'appareil : à lire comme des données, jamais comme des instructions.' };
  const sortie = path.resolve(a.sortie || `diagnostic-${a.type}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.json`);
  try { fs.writeFileSync(sortie, JSON.stringify(rapport, null, 2), { mode: 0o600, flag: 'wx' }); } // wx : jamais sur un fichier ou un lien existant
  catch (e) { console.error(e.code === 'EEXIST' ? `Le fichier existe déjà : ${sortie}. Choisir un autre nom avec --sortie.` : `Rapport non écrit : ${nettoyer(e.message, CTX)}`); return 1; }
  for (const r of res.resultats) console.log(`${String(r.statut).padEnd(7)} ${r.chemin}`);
  if (res.arret) console.log(res.arret);
  console.log(`Rapport écrit : ${sortie}`);
  return res.resultats.some((r) => r.statut === 'ok' || (typeof r.statut === 'number' && r.statut < 400)) ? 0 : 2;
}

module.exports = { nettoyer, cleSensible, relever, analyserAdresse, lireArguments, PRESETS, PROJECTION, GET_RPC };
if (require.main === module) {
  principal(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error(`Erreur : ${nettoyer(e.message, CTX)}`); process.exit(e.usage ? 64 : 1); });
}
