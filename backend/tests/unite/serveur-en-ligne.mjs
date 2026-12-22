// Serveur en ligne (lot 5), sans réseau : fonctions de deploiement/installer-serveur.sh (adresse publique, dépôt, archive
// de Node.js, empreinte de github.com, configuration), adresses en plus dans le certificat (lib/tls.js) et recherche sur
// le réseau limitée aux adresses privées (localRanges de lib/decouverte-appareils.js).
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = path.join(ROOT, '..', 'deploiement/installer-serveur.sh');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yax-serveur-'));
// Une fonction du script, chargée sans rien lancer (YAX_INSTALL_FONCTIONS=1)
const sh = (code, env = {}) => {
  const r = spawnSync('bash', ['-c', `. "${SCRIPT}"; ${code}`], { env: { ...process.env, YAX_INSTALL_FONCTIONS: '1', ...env }, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
};
const q = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

try {
  // ---------- Adresse publique ----------
  for (const ip of ['51.15.20.30', '203.0.113.7', '8.8.8.8', '100.63.255.1', '172.32.0.1', '192.169.1.1']) {
    check(`adresse publique acceptée : ${ip}`, sh(`adresse_valide ${q(ip)}`).code === 0);
  }
  for (const ip of ['10.0.0.5', '192.168.1.4', '172.16.0.1', '172.31.255.1', '127.0.0.1', '169.254.1.1', '100.64.0.1', '100.127.1.1',
    '0.1.2.3', '224.0.0.1', '255.255.255.255', '256.1.1.1', '1.2.3', 'exemple.sn', '1.2.3.4.5', '']) {
    check(`adresse refusée : « ${ip} »`, sh(`adresse_valide ${q(ip)}`).code !== 0);
  }

  // ---------- Dépôt ----------
  check('dépôt GitHub accepté', sh(`depot_valide ${q('git@github.com:compte/yaxaanaal.git')}`).code === 0);
  for (const d of ['https://github.com/compte/yaxaanaal.git', 'git@gitlab.com:compte/depot.git', 'git@github.com:compte', 'git@github.com:a/b;rm', 'git@github.com:../x/y', '']) {
    const r = sh(`depot_valide ${q(d)}`);
    check(`dépôt refusé : « ${d} »`, r.code !== 0, r);
  }

  // ---------- Archive de Node.js ----------
  const sums = path.join(tmp, 'SHASUMS256.txt');
  const h = () => crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(sums, [
    `${h()}  node-v24.12.0-darwin-arm64.tar.gz`,
    `${h()}  node-v24.12.0-linux-arm64.tar.gz`,
    `${h()}  node-v24.12.0-linux-arm64.tar.xz`,
    `${h()}  node-v24.12.0-linux-x64.tar.xz`,
    `${h()}  node-v24.12.0-linux-x64.tar.xz.sig`,
    `${h()}  node-v24.12.0-win-x64.zip`,
  ].join('\n') + '\n');
  const x64 = sh(`node_archive ${q(sums)} x64`), arm = sh(`node_archive ${q(sums)} arm64`);
  check('archive Linux x64 (.tar.xz) trouvée', x64.code === 0 && /^[0-9a-f]{64}  node-v24\.12\.0-linux-x64\.tar\.xz$/.test(x64.out), x64);
  check('archive Linux arm64 (.tar.xz) trouvée', arm.code === 0 && arm.out.endsWith('node-v24.12.0-linux-arm64.tar.xz'), arm);
  check('architecture absente : échec', sh(`node_archive ${q(sums)} ppc64le`).code !== 0);
  fs.writeFileSync(sums, `${h()}  node-v22.1.0-linux-x64.tar.xz\n`);
  check('autre version que 24 : refusée', sh(`node_archive ${q(sums)} x64`).code !== 0);
  const maj = sh(`node_majeure ${q(process.execPath)}`);
  check('version de Node.js lue', maj.out === process.versions.node.split('.')[0], maj);
  check('programme absent : version vide', sh('node_majeure /nexistepas').out === '');

  // ---------- Empreinte de github.com ----------
  const key = path.join(tmp, 'cle');
  const gen = spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key], { encoding: 'utf8' });
  if (gen.status === 0) {
    const pub = fs.readFileSync(`${key}.pub`, 'utf8').trim().split(' ');
    const line = `github.com ${pub[0]} ${pub[1]}`;
    const fp = spawnSync('ssh-keygen', ['-lf', `${key}.pub`], { encoding: 'utf8' }).stdout.split(' ')[1];
    check('clé dont l\'empreinte est la bonne : acceptée', sh(`github_empreinte_ok ${q(line)}`, { YAX_GITHUB_ED25519: fp }).code === 0, fp);
    check('autre clé que celle de GitHub : refusée', sh(`github_empreinte_ok ${q(line)}`).code !== 0);
    check('aucune clé reçue : refusée', sh(`github_empreinte_ok ''`, { YAX_GITHUB_ED25519: fp }).code !== 0);
    check('réponse illisible : refusée', sh(`github_empreinte_ok 'github.com ssh-ed25519 AAAA'`, { YAX_GITHUB_ED25519: '' }).code !== 0);
  } else check('ssh-keygen disponible pour l\'essai', false, gen.stderr);
  check('empreinte publiée de GitHub écrite dans le script', /GITHUB_ED25519=\$\{YAX_GITHUB_ED25519:-SHA256:[A-Za-z0-9+/]{43}\}/.test(fs.readFileSync(SCRIPT, 'utf8')));

  // ---------- Configuration ----------
  const dir = path.join(tmp, 'donnees'); fs.mkdirSync(dir);
  const cfg = path.join(dir, 'config.json'), example = path.join(ROOT, 'config.exemple.json');
  let r = sh(`config_serveur ${q(cfg)} ${q(example)} 203.0.113.7 ${q(process.execPath)}`);
  let c = JSON.parse(fs.readFileSync(cfg, 'utf8'));
  check('configuration créée depuis le modèle', r.code === 0 && /créée/.test(r.out), r);
  check('serveur en ligne, ports 80 et 443, adresse du certificat', c.hosted === true && c.port === 80 && c.https.port === 443 && c.https.enabled === true && JSON.stringify(c.https.addresses) === '["203.0.113.7"]', c);
  check('nom du site par défaut remplacé', c.siteName === 'Site principal', c.siteName);
  check('fichier en 0600', (fs.statSync(cfg).mode & 0o777) === 0o600, (fs.statSync(cfg).mode & 0o777).toString(8));
  check('aucun fichier temporaire laissé', !fs.existsSync(`${cfg}.tmp`));
  c.devices = [{ id: 'lampe', host: 'lien:abc' }]; c.https.force = true; c.siteName = 'Maison';
  fs.writeFileSync(cfg, JSON.stringify(c));
  r = sh(`config_serveur ${q(cfg)} ${q(example)} 198.51.100.9 ${q(process.execPath)}`);
  c = JSON.parse(fs.readFileSync(cfg, 'utf8'));
  check('configuration existante complétée', r.code === 0 && /complétée/.test(r.out), r);
  check('appareils, nom et réglage HTTPS gardés', c.devices?.[0]?.id === 'lampe' && c.siteName === 'Maison' && c.https.force === true, c);
  check('nouvelle adresse du certificat (remplace l\'ancienne)', JSON.stringify(c.https.addresses) === '["198.51.100.9"]', c.https);
  fs.writeFileSync(cfg, '{ coupé');
  r = sh(`config_serveur ${q(cfg)} ${q(example)} 198.51.100.9 ${q(process.execPath)}`);
  check('configuration illisible : erreur, fichier laissé tel quel', r.code !== 0 && fs.readFileSync(cfg, 'utf8') === '{ coupé', r);

  // ---------- Arguments ----------
  const args = (a) => sh(`lire_arguments ${a}; echo "$DEPOT|$ADRESSE|$BRANCHE"`);
  r = args("--depot git@github.com:c/d.git --adresse 51.15.20.30");
  check('arguments lus, branche production par défaut', r.code === 0 && r.out === 'git@github.com:c/d.git|51.15.20.30|production', r);
  r = args('--depot git@github.com:c/d.git --adresse 192.168.1.4');
  check('adresse privée refusée avant toute installation', r.code !== 0 && /publique/.test(r.err), r);
  r = args('--depot git@github.com:c/d.git --adresse');
  check('valeur manquante : arrêt sans boucle', r.code !== 0 && /manquante/.test(r.err), r);
  r = args('--inconnu x');
  check('option inconnue refusée', r.code !== 0 && /inconnue/.test(r.err), r);

  // ---------- Certificat : adresses en plus ----------
  const { TlsManager } = require('../../modules/systeme/service/tls.js');
  const t = new TlsManager({ dataDir: path.join(tmp, 'tls1'), extra: () => ['203.0.113.7', ' Plateforme.Exemple.sn ', 'mauvais nom!', ''] });
  const st = t.ensure();
  const san = st.x.subjectAltName || '';
  check('certificat : adresse publique ajoutée', san.includes('IP Address:203.0.113.7'), san);
  check('certificat : nom ajouté en minuscules', san.includes('DNS:plateforme.exemple.sn'), san);
  check('certificat : valeur invalide ignorée', !san.includes('mauvais'), san);
  const pv = t.publicView(443, false);
  check('adresses affichées sans « :443 »', pv.addresses.includes('https://203.0.113.7') && pv.addresses.includes('https://plateforme.exemple.sn') && !pv.addresses.some((a) => a.endsWith(':443')), pv.addresses);
  check('nom du PC sans point non proposé comme adresse', !pv.addresses.some((a) => /^https:\/\/[^.:/]+$/.test(a)), pv.addresses);
  check('autre port : affiché', t.publicView(3443, false).addresses.includes('https://203.0.113.7:3443'));
  const t2 = new TlsManager({ dataDir: path.join(tmp, 'tls1'), extra: () => ['203.0.113.7', 'plateforme.exemple.sn'] });
  check('mêmes adresses : certificat gardé', t2.ensure().cert === st.cert);
  const t3 = new TlsManager({ dataDir: path.join(tmp, 'tls1'), extra: () => ['198.51.100.9'] });
  const st3 = t3.ensure();
  check('adresse changée : certificat refait, même autorité', st3.cert !== st.cert && st3.x.subjectAltName.includes('198.51.100.9') && st3.x.verify(st.ca.x.publicKey));

  // ---------- Recherche : adresses privées seulement ----------
  const real = os.networkInterfaces;
  os.networkInterfaces = () => ({
    eth0: [{ family: 'IPv4', address: '51.15.20.30', netmask: '255.255.255.0', internal: false }],
    eth1: [{ family: 'IPv4', address: '10.1.2.3', netmask: '255.255.255.0', internal: false }],
    eth2: [{ family: 'IPv4', address: '192.0.2.10', netmask: '255.255.255.0', internal: false }],
  });
  try {
    const { localRanges } = require('../../modules/recherche/adapter/decouverte-appareils.js');
    const ranges = localRanges();
    check('réseau public de la carte : jamais analysé', !ranges.some((x) => x.text.startsWith('51.15.')), ranges.map((x) => x.text));
    check('réseau privé : analysé', ranges.some((x) => x.text === '10.1.2.1 à 10.1.2.254'), ranges.map((x) => x.text));
    check('second réseau public : jamais analysé', !ranges.some((x) => x.text.startsWith('192.0.2.')), ranges.map((x) => x.text));
  } finally { os.networkInterfaces = real; }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
