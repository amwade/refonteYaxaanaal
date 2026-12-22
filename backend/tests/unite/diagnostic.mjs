// Outil de diagnostic (lot 6) : nettoyage des réponses, relevés d'un module et d'un terminal simulés, un seul refus de mot de passe
// (conservé d'une exécution à l'autre), Digest seulement, adresses privées, fichier de sortie, entrée au clavier.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { nettoyer, cleSensible, relever, analyserAdresse, PRESETS, GET_RPC } = require(path.join(RACINE, 'tools/diagnostic.js'));
const { DigestClient } = require(path.join(RACINE, 'modules/acces/adapter/digest.js'));
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yax-diag-'));
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// ----- Nettoyage -----
const ctx = { motDePasse: 'Secret-42', adresse: '10.10.128.52:80' };
const xml = '<DeviceInfo><model>DS-K1T342</model><serialNumber>DS-K1T342MFWX20230101AAWRE12345678</serialNumber><macAddress>a4:14:37:12:ab:cd</macAddress><firmwareVersion>V3.16.1</firmwareVersion><password>Secret-42</password></DeviceInfo>';
const n1 = nettoyer(xml, ctx);
check('XML : numéro de série, MAC et mot de passe masqués, modèle et version gardés', !/AAWRE|a4:14|Secret/.test(n1) && /DS-K1T342</.test(n1) && /V3\.16\.1/.test(n1), n1);
const n2 = nettoyer('{"mac":"A4:14:37:12:AB:CD","passWord":"abc","ip":"192.168.1.9","model":"X","token":"t0k"} chez 10.10.128.52:80 mot Secret-42', ctx);
check('JSON dans un texte : MAC, mot de passe, jeton, adresses masqués', !/A4:14|abc|192\.168|t0k|10\.10|Secret/.test(n2) && /"model":\s*"X"/.test(n2), n2);
check('adresse d\'un message d\'erreur masquée', !/10\.10\.128\.52/.test(nettoyer('10.10.128.52:80 : connexion refusée', ctx)));
check('ne masque pas un nombre ordinaire', /"uptime":\s*123456/.test(nettoyer('{"uptime":123456,"temperature":38.5}', ctx)));
check('aucune méthode d\'écriture dans les relevés de modules', Object.values(PRESETS).filter((p) => p.kind === 'rpc').every((p) => p.items.every(([m]) => GET_RPC.test(m))));
check('GET_RPC refuse une écriture', !GET_RPC.test('Switch.Set') && !GET_RPC.test('Shelly.Reboot') && !GET_RPC.test('Ws.SetConfig') && GET_RPC.test('Shelly.GetStatus'));
check('chemins ISAPI et CGI sans écriture connue', Object.values(PRESETS).filter((p) => p.kind === 'digest').every((p) => p.items.every((c) => !/(Delete|SetUp|Modify|\/Record\b|\/control\/|reboot)/i.test(c))));

// Cas relevés par la relecture (jeton de liaison, identité du site, contournements)
const ws = nettoyer('{"enable":true,"server":"wss://console.exemple.sn:443/m/AbCdEfGhIjKlMnOpQrStUvWxYz012345","ssl_ca":"ca.pem"}', {});
check('adresse de la plateforme et jeton de liaison masqués', !/AbCdEf|console\.exemple|wss:/.test(ws), ws);
const wifi = nettoyer('{"sta":{"ssid":"EPT-Reseau","sta_ip":"10.0.0.8"},"sys":{"device":{"name":"Salle 12"},"location":{"lat":14.69,"lon":-17.44}}}', {});
check('nom du réseau Wi-Fi, nom de l\'appareil, coordonnées et adresse masqués', !/EPT-Reseau|Salle 12|14\.69|17\.44|10\.0\.0\.8/.test(wifi), wifi);
check('identifiant avec _ avant la MAC masqué', !/a8032abc1234/.test(nettoyer('{"id":"shellyplus1pm_a8032abc1234"}', {})));
check('MAC faite de chiffres seulement masquée après un tiret', !/349454791234/.test(nettoyer('{"id":"shellyplus1pm-349454791234"}', {})));
check('CDATA et valeur numérique masqués', !/DS123456|12345678/.test(nettoyer('<serialNumber><![CDATA[DS123456]]></serialNumber>', {}) + nettoyer('{"serial":12345678}', {})));
check('attribut entre guillemets masqué', !/abc123|XYZ999/.test(nettoyer('<Login password="abc123" serial="XYZ999"/>', {})));
check('guillemet échappé : toute la valeur masquée', !/cd-secret/.test(nettoyer('{"pass":"ab\\"cd-secret","x":1', {})), nettoyer('{"pass":"ab\\"cd-secret","x":1', {}));
check('clés avec chiffre masquées (Password1=, key2)', !/hunter2|zz9/.test(nettoyer('Password1=hunter2\n{"key2":"zz9"}', {})));
check('identifiant de l\'appareil Hikvision, nom, sel masqués', !/48e3a3b2|Parking|9f8e7d/.test(nettoyer('<deviceID>48e3a3b2-1111-2222</deviceID><deviceName>Parking</deviceName><salt>9f8e7d6c5b4a</salt>', {})));
check('adresse IPv6 masquée, heure et masque de sous-réseau gardés', (() => { const t = nettoyer('fe80::a614:37ff:fe12:abcd à 12:30:45 masque 255.255.255.0 V5.7.1.2', {}); return !/fe80/.test(t) && /12:30:45/.test(t) && /255\.255\.255\.0/.test(t) && /V5\.7\.1\.2/.test(t); })());
check('adresse collée à un mot masquée', !/192\.168\.1\.5/.test(nettoyer('host_192.168.1.5', {})));
check('keyFrameInterval gardé, les vraies clés non', cleSensible('keyFrameInterval') === false && cleSensible('Key') === true && cleSensible('macAddress') === true && cleSensible('machine') === false && cleSensible('model') === false);
check('nom de composant « switch:0 » gardé', /"key":\s*"switch:0"/.test(nettoyer('[{"key":"switch:0","status":{"output":true}}]', {})));
check('mot de passe masqué sous ses formes encodées (XML, URL)', (() => { const t = nettoyer('a&amp;b-pw et a%26b-pw', { motDePasse: 'a&b-pw' }); return !/a&amp;b|a%26b/.test(t); })());
{ const t0 = Date.now(); nettoyer('key'.repeat(70000)); nettoyer('<a'.repeat(100000)); const ms = Date.now() - t0;
  check('nettoyage rapide sur une réponse énorme (pas de coût quadratique)', ms < 1500, ms); }

// Adresse et arguments
const refusee = (a, o) => { try { analyserAdresse(a, o); return false; } catch { return true; } };
check('adresse publique, identifiants, schéma, port invalide, IPv6 refusés', ['8.8.8.8', 'admin:mdp@10.0.0.1', 'http://10.0.0.1', '10.0.0.1:99999', '[::1]', '', 'exemple.com'].every((a) => refusee(a)));
check('adresses privées acceptées, publique avec --adresse-publique', ['10.10.10.5:8080', '192.168.1.2', '127.0.0.1:80', '172.16.0.1', 'camera.local'].every((a) => !refusee(a)) && !refusee('8.8.8.8', { publique: true }));
check('rapports exclus de git', /^diagnostic-\*\.json$/m.test(fs.readFileSync(path.join(RACINE, '../.gitignore'), 'utf8')));

// ----- Relevés contre les simulateurs et de faux appareils -----
const enfants = [], serveurs = [];
const lancer = (args) => { const p = spawn(process.execPath, args, { cwd: RACINE, stdio: 'ignore' }); enfants.push(p); return p; };
const serveur = async (port, fn) => { const s = http.createServer(fn); serveurs.push(s); await new Promise((r) => s.listen(port, '127.0.0.1', r)); return s; };
const outil = (args, env = {}, entree = null) => new Promise((resolve) => {
  const e = { ...process.env, YAX_DIAG_TEMOINS: tmp, ...env };
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  const p = spawn(process.execPath, ['tools/diagnostic.js', ...args], { cwd: RACINE, env: e });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => resolve({ code, out }));
  if (entree !== null) p.stdin.end(entree); else p.stdin.end();
});
const lire = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
try {
  lancer(['tools/mock-shelly.js', '8330', '', '3em']);
  lancer(['tools/mock-access.js', 'hikvision', '8331', 'admin', 'demo1234']);
  await attendre(1200);
  let f = path.join(tmp, 'compteur.json');
  let r = await outil(['compteur', '127.0.0.1:8330', '--sortie', f], { YAX_DIAG_MOT_DE_PASSE: '' });
  let rap = lire(f);
  check('compteur : rapport écrit, relevés réussis', r.code === 0 && rap.resultats.some((x) => x.chemin === 'Shelly.GetStatus' && x.statut === 'ok') && rap.resultats.some((x) => x.chemin === 'EMData.GetStatus' && x.statut === 'erreur') && rap.type === 'compteur', r.out.slice(0, 300));
  check('compteur : méthode absente du module signalée sans arrêter le relevé', rap.resultats.length === PRESETS.compteur.items.length && rap.arret === null, rap.arret);
  check('compteur : rapport sans adresse, MAC ni nom de réseau', !/127\.0\.0\.1|[0-9a-f]{2}(:[0-9a-f]{2}){5}|"ssid": "(?!<)/i.test(JSON.stringify(rap)), JSON.stringify(rap).match(/127\.0\.0\.1|(?:[0-9a-f]{2}:){5}[0-9a-f]{2}|"ssid[^,]*/i));
  check('rapport en 0600', (fs.statSync(f).mode & 0o777) === 0o600);
  r = await outil(['compteur', '127.0.0.1:8330', '--sortie', f], { YAX_DIAG_MOT_DE_PASSE: '' });
  check('fichier de sortie existant : refusé, contenu intact', r.code === 1 && /existe déjà/.test(r.out) && lire(f).type === 'compteur', r.out);
  fs.symlinkSync(path.join(tmp, 'cible-lien.json'), path.join(tmp, 'lien.json'));
  r = await outil(['compteur', '127.0.0.1:8330', '--sortie', path.join(tmp, 'lien.json')], { YAX_DIAG_MOT_DE_PASSE: '' });
  check('lien symbolique à la place du rapport : refusé, rien écrit à la cible', r.code === 1 && !fs.existsSync(path.join(tmp, 'cible-lien.json')), r.out);

  f = path.join(tmp, 'acces.json');
  r = await outil(['acces-hikvision', '127.0.0.1:8331', '--utilisateur', 'admin', '--sortie', f], { YAX_DIAG_MOT_DE_PASSE: 'demo1234' });
  rap = lire(f);
  check('terminal : informations de l\'appareil relevées', rap.resultats[0].statut === 200 && /model/i.test(rap.resultats[0].corps), rap.resultats[0]);
  check('terminal : chemins absents du simulateur notés (statut 404 ou erreur), sans arrêt', rap.resultats.length === PRESETS['acces-hikvision'].items.length && rap.arret === null, rap.resultats.map((x) => x.statut));
  check('terminal : mot de passe, adresse et numéro de série absents du rapport', !/demo1234|127\.0\.0\.1/.test(fs.readFileSync(f, 'utf8')));
  r = await outil(['acces-hikvision', '127.0.0.1:8331', '--sortie', path.join(tmp, 'x.json')], { YAX_DIAG_MOT_DE_PASSE: 'demo1234' });
  check('sortie console : une ligne par relevé et le chemin du rapport', /Rapport écrit/.test(r.out) && !/demo1234/.test(r.out), r.out.slice(0, 200));

  // Module raccordé par Internet : le jeton ne sort jamais, seuls enable et ssl_ca de Ws.GetConfig sont gardés
  const JETON = 'TOKENTOKENTOKEN0123456789abcd';
  await serveur(8333, (req, res) => {
    const m = decodeURIComponent(req.url.split('?')[0]).replace('/rpc/', '');
    const corps = {
      'Ws.GetConfig': { enable: true, server: `wss://console.exemple.sn:443/m/${JETON}`, ssl_ca: 'user_ca.pem' },
      'Shelly.GetDeviceInfo': { id: 'shellyplus1pm-a8032abc1234', mac: 'A8032ABC1234', model: 'SNSW-001P16EU', gen: 2, ver: '1.3.3', name: 'Salle serveur' },
      'Shelly.GetConfig': { wifi: { sta: { ssid: 'EPT-Reseau' } }, sys: { location: { lat: 14.69, lon: -17.44 } }, mqtt: { server: `mqtt.exemple.sn:1883/${JETON}` } }
    }[m] || { ok: true };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(corps));
  });
  f = path.join(tmp, 'module.json');
  r = await outil(['module', '127.0.0.1:8333', '--sortie', f], { YAX_DIAG_MOT_DE_PASSE: '' });
  const brut = fs.readFileSync(f, 'utf8');
  rap = JSON.parse(brut);
  const wsRel = rap.resultats.find((x) => x.chemin === 'Ws.GetConfig');
  check('module par Internet : jeton, adresse de la plateforme, Wi-Fi, nom et coordonnées absents du rapport', !new RegExp(`${JETON}|exemple\\.sn|EPT-Reseau|Salle serveur|14\\.69|a8032abc1234`, 'i').test(brut), brut.match(/TOKEN\w*|exemple\.sn|EPT-Reseau|Salle serveur/));
  check('module par Internet : Ws.GetConfig réduit à enable et ssl_ca', wsRel && /"enable": true/.test(wsRel.corps) && /"ssl_ca"/.test(wsRel.corps) && !/server/.test(wsRel.corps), wsRel);
  check('module : modèle et version gardés pour la vérification', /SNSW-001P16EU/.test(brut) && /1\.3\.3/.test(brut));

  // Un seul refus de mot de passe : arrêt, et pas de nouvel essai en relançant l'outil
  let essais = 0;
  await serveur(8332, (req, res) => {
    if (req.headers.authorization) essais++;
    res.writeHead(401, { 'WWW-Authenticate': 'Digest realm="faux", nonce="abc123", qop="auth", algorithm=MD5' }).end('<lockStatus>unlocked</lockStatus>');
  });
  f = path.join(tmp, 'refus.json');
  r = await outil(['acces-hikvision', '127.0.0.1:8332', '--sortie', f], { YAX_DIAG_MOT_DE_PASSE: 'mauvais-mot-de-passe' });
  rap = lire(f);
  check('refus : un seul essai avec le mot de passe, puis arrêt', essais === 1 && rap.resultats.length === 1 && /refusé/.test(rap.arret || '') && r.code === 2, { essais, n: rap.resultats.length, code: r.code });
  check('refus : mot de passe absent du rapport et de la sortie', !/mauvais-mot-de-passe/.test(fs.readFileSync(f, 'utf8') + r.out));
  const temoins = fs.readdirSync(tmp).filter((n) => n.startsWith('yax-diag-refus-'));
  check('refus : témoin en 0600, sans adresse ni mot de passe', temoins.length === 1 && (fs.statSync(path.join(tmp, temoins[0])).mode & 0o777) === 0o600 && /^\{"until":\d+\}$/.test(fs.readFileSync(path.join(tmp, temoins[0]), 'utf8')));
  r = await outil(['acces-hikvision', '127.0.0.1:8332', '--sortie', path.join(tmp, 'refus2.json')], { YAX_DIAG_MOT_DE_PASSE: 'autre-essai' });
  check('relance juste après un refus : aucun nouvel essai envoyé', r.code === 3 && essais === 1 && !fs.existsSync(path.join(tmp, 'refus2.json')) && /plus aucun essai/.test(r.out), { code: r.code, essais, out: r.out });
  r = await outil(['acces-hikvision', '127.0.0.1:8332', '--forcer', '--sortie', path.join(tmp, 'refus3.json')], { YAX_DIAG_MOT_DE_PASSE: 'autre-essai' });
  check('--forcer : un nouvel essai est permis', essais === 2 && fs.existsSync(path.join(tmp, 'refus3.json')), { essais });

  // Basic : le mot de passe n'est jamais envoyé, mais le client de la passerelle garde son comportement
  let basicEnvoye = 0;
  await serveur(8334, (req, res) => {
    if (req.headers.authorization) basicEnvoye++;
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="x"' }).end('non');
  });
  f = path.join(tmp, 'basic.json');
  r = await outil(['acces-hikvision', '127.0.0.1:8334', '--sortie', f], { YAX_DIAG_MOT_DE_PASSE: 'pw-secret' });
  rap = lire(f);
  check('appareil qui demande Basic : mot de passe non envoyé, arrêt', basicEnvoye === 0 && rap.resultats.length === 1 && /Basic/.test(rap.arret || '') && r.code === 2, { basicEnvoye, arret: rap.arret, code: r.code });
  const gw = new DigestClient({ host: '127.0.0.1', port: 8334, username: 'admin', password: 'pw-secret' });
  await gw.request('GET', '/x').catch(() => {});
  check('client de la passerelle inchangé (sans strict, il répond à Basic)', basicEnvoye === 1, basicEnvoye);

  // Redirection : jamais suivie
  let suivi = 0;
  await serveur(8335, (req, res) => { suivi++; res.writeHead(200).end('autre'); });
  await serveur(8336, (req, res) => res.writeHead(302, { Location: 'http://127.0.0.1:8335/ailleurs' }).end());
  f = path.join(tmp, 'redir.json');
  r = await outil(['camera-hikvision', '127.0.0.1:8336', '--sortie', f], { YAX_DIAG_MOT_DE_PASSE: '' });
  rap = lire(f);
  check('redirection non suivie, notée', suivi === 0 && rap.resultats.every((x) => x.statut === 302 && /non suivie/.test(x.corps)), { suivi, st: rap.resultats.map((x) => x.statut) });

  // --utilisateur : utilisé dans le chemin de la centrale, jamais écrit en clair dans le rapport
  const urls = [];
  await serveur(8337, (req, res) => { urls.push(req.url); res.writeHead(200, { 'Content-Type': 'text/xml' }).end('<ok/>'); });
  f = path.join(tmp, 'alarme.json');
  r = await outil(['alarme-hikvision', '127.0.0.1:8337', '--utilisateur', 'gerant', '--sortie', f], { YAX_DIAG_MOT_DE_PASSE: '' });
  check('alarme : --utilisateur dans la demande de session, pas dans le rapport', urls.some((u) => /username=gerant/.test(u)) && !/gerant/.test(fs.readFileSync(f, 'utf8')), urls);

  // Délai dépassé : un seul relevé puis arrêt
  await serveur(8338, () => { /* ne répond jamais */ });
  const t0 = Date.now();
  const mort = await relever({ type: 'module', adresse: '127.0.0.1:8338', password: '', delaiMs: 300 });
  check('appareil muet : arrêt après le premier délai dépassé', mort.resultats.length === 1 && /injoignable|saturé/.test(mort.arret || '') && Date.now() - t0 < 3000, { n: mort.resultats.length, ms: Date.now() - t0 });

  // Entrée au clavier
  r = await outil(['acces-hikvision', '127.0.0.1:8331', '--sortie', path.join(tmp, 'k0.json')], { YAX_DIAG_MOT_DE_PASSE: undefined }, null);
  check('entrée fermée sans mot de passe : message clair et code 64, aucun rapport', r.code === 64 && /Entrée fermée/.test(r.out) && !fs.existsSync(path.join(tmp, 'k0.json')), r);
  r = await outil(['acces-hikvision', '127.0.0.1:8331', '--sortie', path.join(tmp, 'k1.json')], { YAX_DIAG_MOT_DE_PASSE: undefined }, '\u001b[Ademo1234\n');
  check('flèche collée dans la saisie ignorée : mot de passe accepté', r.code === 0 && lire(path.join(tmp, 'k1.json')).resultats[0].statut === 200, r.out.slice(0, 200));

  // Arguments
  r = await outil(['acces-hikvision', '127.0.0.1:8331', '--utilisateur'], { YAX_DIAG_MOT_DE_PASSE: '' });
  check('option sans valeur : code 64', r.code === 64 && /demande une valeur/.test(r.out), r);
  r = await outil(['module', '8.8.8.8'], { YAX_DIAG_MOT_DE_PASSE: '' });
  check('adresse publique refusée sans rien envoyer', r.code === 64 && /réseau local/.test(r.out), r);
  r = await outil(['inconnu', '127.0.0.1']);
  check('type inconnu : aide et code 64', r.code === 64 && /Types :/.test(r.out), r);
} finally {
  for (const p of enfants) p.kill();
  for (const s of serveurs) { s.closeAllConnections?.(); s.close(); }
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${ok} sur ${ok + ko}`);
process.exit(ko ? 1 : 0);
