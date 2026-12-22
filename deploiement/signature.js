#!/usr/bin/env node
'use strict';
// Signature des versions (Ed25519, sans dépendance). Utilisé par la CI (cle, signer) et par les passerelles (manifeste, archive).
//   cle <dossier>                                  paire de clés : signature-privee.pem (0600) et signature-publique.pem
//   signer --archive f --version N --commit H --cle privee.pem --sortie dossier   écrit manifeste.json et manifeste.json.sig
//   manifeste --fichier m.json --signature m.sig --cle publique.pem [--min N]      vérifie la signature, écrit « version<TAB>commit »
//   archive --archive f --fichier m.json                                           vérifie la taille et l'empreinte SHA-256
// Code de sortie 2 et raison sur la sortie d'erreur à tout refus. La clé privée n'est jamais affichée.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FORMAT = 1;
const arg = (a, n) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : undefined; };
const refus = (m) => { const e = new Error(m); e.refus = true; return e; };
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function genererCle(dossier) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(dossier, { recursive: true });
  const priv = path.join(dossier, 'signature-privee.pem'), pub = path.join(dossier, 'signature-publique.pem');
  fs.writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  fs.writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }));
  return { priv, pub };
}

function signer({ archive, version, commit, cle, sortie }) {
  const v = Number(version);
  if (!Number.isInteger(v) || v < 1) throw refus('Numéro de version invalide');
  if (!/^[0-9a-f]{7,40}$/.test(String(commit || ''))) throw refus('Commit invalide');
  const manifeste = Buffer.from(`${JSON.stringify({ format: FORMAT, version: v, commit, archive: path.basename(archive), taille: fs.statSync(archive).size, sha256: sha256(archive), creeLe: new Date().toISOString() }, null, 2)}\n`);
  const sig = crypto.sign(null, manifeste, crypto.createPrivateKey(fs.readFileSync(cle)));
  fs.mkdirSync(sortie, { recursive: true });
  fs.writeFileSync(path.join(sortie, 'manifeste.json'), manifeste);
  fs.writeFileSync(path.join(sortie, 'manifeste.json.sig'), sig.toString('base64'));
}

// Signature du manifeste (octets exacts) ; version supérieure à `min` si donnée
function verifierManifeste({ fichier, signature, cle, min }) {
  const octets = fs.readFileSync(fichier);
  let sig;
  try { sig = Buffer.from(fs.readFileSync(signature, 'utf8').trim(), 'base64'); } catch { throw refus('Signature absente'); }
  let ok = false;
  try { ok = sig.length === 64 && crypto.verify(null, octets, crypto.createPublicKey(fs.readFileSync(cle)), sig); } catch { throw refus('Clé publique illisible'); }
  if (!ok) throw refus('Signature invalide : manifeste modifié ou signé par une autre clé');
  let m;
  try { m = JSON.parse(octets.toString('utf8')); } catch { throw refus('Manifeste illisible'); }
  if (m.format !== FORMAT || !Number.isInteger(m.version) || m.version < 1 || !/^[0-9a-f]{7,40}$/.test(String(m.commit)) || !/^[0-9a-f]{64}$/.test(String(m.sha256))) throw refus('Manifeste incomplet');
  if (min != null && m.version <= Number(min)) throw refus(`Version ${m.version} plus ancienne ou égale à la version en place (${min})`);
  return m;
}

function verifierArchive({ archive, fichier }) {
  const m = JSON.parse(fs.readFileSync(fichier, 'utf8'));
  if (fs.statSync(archive).size !== m.taille) throw refus('Archive tronquée ou modifiée (taille différente de celle signée)');
  if (sha256(archive) !== m.sha256) throw refus('Archive modifiée (empreinte différente de celle signée)');
  return m;
}

module.exports = { genererCle, signer, verifierManifeste, verifierArchive };

if (require.main === module) {
  const [cmd, ...a] = process.argv.slice(2);
  try {
    if (cmd === 'cle') { const k = genererCle(a[0] || '.'); console.log(`Clé publique : ${k.pub}\nClé privée : ${k.priv} (0600, à garder hors du dépôt)`); }
    else if (cmd === 'signer') signer({ archive: arg(a, 'archive'), version: arg(a, 'version'), commit: arg(a, 'commit'), cle: arg(a, 'cle'), sortie: arg(a, 'sortie') });
    else if (cmd === 'manifeste') { const m = verifierManifeste({ fichier: arg(a, 'fichier'), signature: arg(a, 'signature'), cle: arg(a, 'cle'), min: arg(a, 'min') }); console.log(`${m.version}\t${m.commit}`); }
    else if (cmd === 'archive') verifierArchive({ archive: arg(a, 'archive'), fichier: arg(a, 'fichier') });
    else { console.error('Commande : cle | signer | manifeste | archive'); process.exit(64); }
  } catch (e) { console.error(e.refus ? e.message : `Erreur : ${e.message}`); process.exit(e.refus ? 2 : 1); }
}
