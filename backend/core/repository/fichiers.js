// Écriture sûre d'un fichier d'état : une coupure de courant pendant l'écriture laisse l'ancien fichier entier ou le nouveau
// entier, jamais un fichier tronqué (un config.json vide empêcherait la passerelle de redémarrer).
// Méthode : fichier temporaire à côté, écrit puis forcé sur le disque (fsync), renommé par-dessus l'ancien, puis le dossier
// forcé sur le disque à son tour (sous Linux, sans cela, le renommage lui-même peut se perdre à la coupure).
'use strict';
const fs = require('fs');
const path = require('path');

function syncDir(dir) {
  let fd;
  try { fd = fs.openSync(dir, 'r'); fs.fsyncSync(fd); } catch { /* Windows : un dossier ne s'ouvre pas ainsi */ } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* déjà fermé */ }
  }
}

// mode : droits du fichier (0o600 pour un fichier qui contient des secrets) ; par défaut, ceux du fichier existant
function writeAtomic(file, data, { mode } = {}) {
  let target = file;
  try { target = fs.realpathSync(file); } catch { /* fichier nouveau : chemin tel quel */ }
  let m = mode;
  if (m === undefined) { try { m = fs.statSync(target).mode & 0o777; } catch { m = 0o644; } }
  const tmp = `${target}.tmp`;
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data));
  const fd = fs.openSync(tmp, 'w', m);
  try {
    let off = 0;
    while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  try { fs.chmodSync(tmp, m); } catch { /* Windows */ }
  fs.renameSync(tmp, target);
  syncDir(path.dirname(target));
}

// Fichier JSON Lines : une ligne abîmée (coupure pendant un ajout) est ignorée, jamais tout le fichier
function readJsonLines(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    try { out.push(JSON.parse(line)); } catch { /* ligne coupée */ }
  }
  return out;
}

module.exports = { writeAtomic, readJsonLines, syncDir };
