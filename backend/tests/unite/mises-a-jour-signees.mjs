// Mises à jour signées : signature Ed25519 (outil deploiement/signature.js) et script mettre-a-jour-signee.sh contre un faux dépôt GitHub
// (releases, jeton, fichiers). Aucun accès réseau extérieur ; tar construit en Node.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const sign = require(path.join(RACINE, 'deploiement/signature.js'));
const SCRIPT = path.join(RACINE, 'deploiement/mettre-a-jour.sh');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yax-maj-'));
const sh = (...a) => path.join(tmp, ...a);

// tar ustar minimal (noms de moins de 100 octets) compressé
function tarGz(entries) {
  const blocs = [];
  for (const [nom, contenu] of entries) {
    const body = Buffer.from(contenu), h = Buffer.alloc(512);
    h.write(nom, 0, 'latin1'); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124); h.write('00000000000\0', 136); h.write('        ', 148); h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263);
    h.write(`${[...h].reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
    blocs.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  blocs.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocs));
}

// ----- Signature -----
const cles = sign.genererCle(sh('cles')), autres = sign.genererCle(sh('autres'));
check('clé privée en 0600', (fs.statSync(cles.priv).mode & 0o777) === 0o600);
const archiveTest = sh('a.tgz'); fs.writeFileSync(archiveTest, tarGz([['server.js', 'x']]));
const COMMIT = 'a'.repeat(40);
sign.signer({ archive: archiveTest, version: 100, commit: COMMIT, cle: cles.priv, sortie: sh('s1') });
const verif = (o = {}) => sign.verifierManifeste({ fichier: sh('s1/manifeste.json'), signature: sh('s1/manifeste.json.sig'), cle: cles.pub, ...o });
check('manifeste signé : accepté', verif().version === 100);
const refus = (f) => { try { f(); return null; } catch (e) { return e.refus ? e.message : `erreur : ${e.message}`; } };
check('mauvaise clé publique : refusé', /Signature invalide/.test(refus(() => verif({ cle: autres.pub }))));
check('version égale ou plus ancienne que --min : refusé', /plus ancienne ou égale/.test(refus(() => verif({ min: 100 }))) && verif({ min: 99 }).version === 100);
fs.writeFileSync(sh('m2.json'), fs.readFileSync(sh('s1/manifeste.json'), 'utf8').replace('"version": 100', '"version": 999'));
check('manifeste modifié : refusé', /Signature invalide/.test(refus(() => verif({ fichier: sh('m2.json') }))));
check('signature absente : refusé', /Signature absente/.test(refus(() => verif({ signature: sh('nexiste.sig') }))));
check('archive intacte : acceptée', refus(() => sign.verifierArchive({ archive: archiveTest, fichier: sh('s1/manifeste.json') })) === null);
fs.writeFileSync(sh('b.tgz'), tarGz([['server.js', 'y']]));
check('archive modifiée : refusée', /Archive (modifiée|tronquée)/.test(refus(() => sign.verifierArchive({ archive: sh('b.tgz'), fichier: sh('s1/manifeste.json') }))));

// ----- Faux dépôt GitHub -----
const TOKEN = 'jeton-de-lecture-essai';
let release = null; // { tag, assets: { manifeste, signature, archive } (Buffer) }
let reachable = true;
const requetes = [];
const serveur = http.createServer((req, res) => {
  requetes.push({ url: req.url, auth: req.headers.authorization, accept: req.headers.accept });
  if (!reachable) { res.writeHead(503).end(); return; }
  if (req.headers.authorization !== `Bearer ${TOKEN}`) { res.writeHead(401).end('{}'); return; }
  if (req.url === '/repos/essai/depot/releases/latest') {
    if (!release) { res.writeHead(404).end('{}'); return; }
    const noms = { manifeste: 'manifeste.json', signature: 'manifeste.json.sig', archive: 'yaxaanaal.tar.gz' }, ids = { manifeste: 1, signature: 2, archive: 3 };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ tag_name: release.tag, assets: Object.keys(release.assets).map((k) => ({ id: ids[k], name: noms[k] })) }));
    return;
  }
  const m = /^\/repos\/essai\/depot\/releases\/assets\/(\d)$/.exec(req.url);
  if (m && release) { const k = { 1: 'manifeste', 2: 'signature', 3: 'archive' }[m[1]]; if (release.assets[k]) { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(release.assets[k]); return; } }
  res.writeHead(404).end('{}');
});
await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
const API = `http://127.0.0.1:${serveur.address().port}`;

const TREE = (n, extra = {}) => ({ 'server.js': 'require("./backend/server.js");\n', 'backend/server.js': `module.exports = ${n};\n`, 'backend/package.json': '{}\n',
  'backend/core/a.js': `module.exports = 'core ${n}';\n`, 'backend/modules/m.js': 'module.exports = 1;\n', 'frontend/dist/index.html': `<html>pages ${n}</html>\n`,
  'frontend/dist/admin/index.html': `<html>admin ${n}</html>\n`, 'sante.txt': 'ok\n', 'deploiement/note.txt': `note ${n}\n`, ...extra });
function publier(version, tree, o = {}) {
  const dossier = sh(`rel-${version}-${crypto.randomBytes(3).toString('hex')}`);
  const archive = path.join(dossier, 'yaxaanaal.tar.gz'); fs.mkdirSync(dossier, { recursive: true });
  fs.writeFileSync(archive, tarGz(Object.entries(tree)));
  sign.signer({ archive, version, commit: crypto.randomBytes(20).toString('hex'), cle: o.cle || cles.priv, sortie: dossier });
  const assets = { manifeste: fs.readFileSync(path.join(dossier, 'manifeste.json')), signature: fs.readFileSync(path.join(dossier, 'manifeste.json.sig')), archive: fs.readFileSync(archive) };
  if (o.alterer) assets.archive = tarGz(Object.entries({ ...tree, 'server.js': 'process.exit(1);\n' }));
  if (o.sansSignature) delete assets.signature;
  release = { tag: `v${version}`, assets };
}

// ----- Passerelle simulée : un dossier de code comme un dépôt git (.git, bin, config.json à garder) -----
const CODE = sh('code');
fs.mkdirSync(path.join(CODE, '.git'), { recursive: true }); fs.mkdirSync(path.join(CODE, 'bin'));
fs.writeFileSync(path.join(CODE, 'bin/go2rtc'), 'binaire'); fs.writeFileSync(path.join(CODE, 'config.json'), '{"secret":1}');
for (const [f, c] of Object.entries(TREE(0))) { fs.mkdirSync(path.dirname(path.join(CODE, f)), { recursive: true }); fs.writeFileSync(path.join(CODE, f), c); }
fs.writeFileSync(sh('jeton'), `${TOKEN}\n`);
const relances = sh('relances');
fs.writeFileSync(sh('relance.sh'), `#!/bin/sh\necho relance >> ${relances}\n`, { mode: 0o755 });
const lire = (f) => { try { return fs.readFileSync(path.join(CODE, f), 'utf8'); } catch { return null; } };
const nbRelances = () => (fs.existsSync(relances) ? fs.readFileSync(relances, 'utf8').split('\n').filter(Boolean).length : 0);

function lancer(env = {}, args = []) {
  return new Promise((resolve) => {
    const p = spawn('bash', [SCRIPT, ...args], { env: { ...process.env, YAX_MAJ: 'signee', YAX_CODE: CODE, YAX_DEPOT: 'essai/depot', YAX_JETON: sh('jeton'), YAX_CLE_PUBLIQUE: cles.pub,
      YAX_API: API, YAX_FENETRE: 'toujours', YAX_RELANCE: sh('relance.sh'), YAX_SANTE: `file://${CODE}/sante.txt`, YAX_DELAI_SANTE: '2', YAX_NODE: process.execPath, ...env } });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => resolve({ code, out }));
  });
}
const archiveTelechargee = () => requetes.some((r) => r.url.endsWith('/assets/3'));

// 1. Première adoption : pages et outils seulement, sans relance
publier(1000, TREE(1, { 'backend/core/a.js': "module.exports = 'core 0';\n", 'backend/server.js': 'module.exports = 0;\n' }));
let r = await lancer();
check('adoption : version posée sans relance', r.code === 0 && /en place sans redémarrage/.test(r.out) && lire('.yax/version').trim() === '1000' && nbRelances() === 0, r);
check('adoption : pages remplacées', /pages 1/.test(lire('frontend/dist/index.html')) && lire('deploiement/note.txt') === 'note 1\n');
check('adoption : bin, config.json et .git gardés', lire('bin/go2rtc') === 'binaire' && lire('config.json') === '{"secret":1}' && fs.existsSync(path.join(CODE, '.git')));
check('adoption : le jeton est présenté et jamais affiché', requetes.every((q) => q.auth === `Bearer ${TOKEN}`) && !r.out.includes(TOKEN));
// 2. Même version : rien, et pas de téléchargement de l'archive
requetes.length = 0;
r = await lancer();
check('même version : silence, archive non téléchargée', r.code === 0 && r.out.trim() === '' && !archiveTelechargee(), r);
// 3. Version du serveur hors fenêtre : en attente, une seule fois
publier(2000, TREE(2));
r = await lancer({ YAX_FENETRE: 'jamais' });
check('serveur hors fenêtre : en attente, code inchangé', r.code === 0 && /en attente/.test(r.out) && /pages 1/.test(lire('frontend/dist/index.html')) && nbRelances() === 0, r);
r = await lancer({ YAX_FENETRE: 'jamais' });
check('serveur hors fenêtre : message une seule fois', r.out.trim() === '', r.out);
// 4. Dans la fenêtre : appliquée, relancée, contrôlée
r = await lancer();
check('serveur dans la fenêtre : relancé et en service', r.code === 0 && /en service/.test(r.out) && nbRelances() === 1 && lire('.yax/version').trim() === '2000' && /core 2/.test(lire('backend/core/a.js')), r);
check('attente effacée', lire('.yax/attente') === null);
// 5. Version plus ancienne : refusée
publier(1500, TREE(15));
r = await lancer();
check('version plus ancienne : refusée, code inchangé', r.code === 1 && /plus ancienne/.test(r.out) && lire('.yax/version').trim() === '2000' && /core 2/.test(lire('backend/core/a.js')), r);
r = await lancer();
check('version refusée : pas réessayée', r.out.trim() === '' && r.code === 1, r);
// 6. Archive modifiée après signature
publier(3000, TREE(3), { alterer: true });
r = await lancer();
check('archive modifiée : refusée sans relance', r.code === 1 && /Archive modifiée|tronquée/.test(r.out) && nbRelances() === 1 && lire('.yax/version').trim() === '2000', r);
// 7. Signée par une autre clé
publier(3100, TREE(31), { cle: autres.priv });
r = await lancer();
check('autre clé de signature : refusée', r.code === 1 && /Signature invalide/.test(r.out) && lire('.yax/version').trim() === '2000', r);
// 8. Signature absente, release incomplète
publier(3200, TREE(32), { sansSignature: true });
r = await lancer();
check('signature absente : release ignorée', r.code === 0 && /incomplète/.test(r.out) && lire('.yax/version').trim() === '2000', r);
// 9. Syntaxe du serveur
publier(3300, TREE(33, { 'backend/core/a.js': 'module.exports = {;\n' }));
r = await lancer();
check('erreur de syntaxe : refusée sans relance', r.code === 1 && /syntaxe/.test(r.out) && nbRelances() === 1 && /core 2/.test(lire('backend/core/a.js')), r);
// 10. Chemin douteux
publier(3400, { ...TREE(34), '../evil.txt': 'x' });
r = await lancer();
check('chemins douteux : refusée', r.code === 1 && /chemins douteux/.test(r.out) && !fs.existsSync(sh('evil.txt')), r);
// 11. Archive sans pages compilées
const sansPages = TREE(35); delete sansPages['frontend/dist/admin/index.html'];
publier(3500, sansPages);
r = await lancer();
check('sans pages compilées : refusée', r.code === 1 && /sans serveur ou sans pages/.test(r.out), r);
// 12. Pas de réponse après la relance : retour arrière
const sansSante = TREE(4); delete sansSante['sante.txt'];
publier(4000, sansSante);
const avant = nbRelances();
r = await lancer();
check('sans réponse : retour à la version précédente, relancée deux fois', r.code === 1 && /retour à la version 2000, en service/.test(r.out) && nbRelances() === avant + 2 && /core 2/.test(lire('backend/core/a.js')) && lire('.yax/version').trim() === '2000' && lire('sante.txt') === 'ok\n', r);
// 13. Dépôt injoignable, aucune release
reachable = false;
r = await lancer();
check('dépôt injoignable : code 0, message', r.code === 0 && /injoignable/.test(r.out), r);
reachable = true;
// 14. Réglages manquants
r = await lancer({ YAX_JETON: sh('absent') });
check('jeton absent : arrêt avec message', r.code === 1 && /Jeton de lecture introuvable/.test(r.out), r);
r = await lancer({ YAX_CLE_PUBLIQUE: sh('absente.pem') });
check('clé publique absente : arrêt avec message', r.code === 1 && /Clé publique/.test(r.out), r);
r = await lancer({}, ['--interface']);
check('--interface : rien à compiler', r.code === 0 && /déjà compilées/.test(r.out), r);
// 15. Mode git par défaut inchangé : le script d'origine se lance sans YAX_MAJ
r = await lancer({ YAX_MAJ: 'git', YAX_CODE: sh('absent-git') });
check('YAX_MAJ=git : ancien script', /Dossier du code introuvable/.test(r.out), r);

serveur.close(); fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${ok} sur ${ok + ko}`);
process.exit(ko ? 1 : 0);
