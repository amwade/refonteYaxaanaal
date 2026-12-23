// Événements lus : par compte, gardés entre deux relances, comptes supprimés oubliés, fichier illisible ou abîmé sans conséquence.
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { EventReads } = createRequire(import.meta.url)('../../modules/alertes/service/lecture-journal.js');
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

const dossier = mkdtempSync(join(tmpdir(), 'yax-lecture-')), file = join(dossier, 'lecture-journal.json');
const comptes = new Set(['awa', 'modou', 'constructor']);
const ouvrir = () => new EventReads({ file, exists: (u) => comptes.has(u) });
let r = ouvrir();
check('jamais lu : null', r.at('awa') === null);
check('un nom comme « constructor » n\'est pas pris pour une lecture', r.at('constructor') === null && r.at('__proto__') === null);
check('la lecture rend l\'heure gardée', r.mark('awa', 1000) === 1000 && r.at('awa') === 1000);
r.mark('modou', 2000); r.mark('constructor', 2500);
check('chaque compte a la sienne', r.at('awa') === 1000 && r.at('modou') === 2000);
r = ouvrir();
check('gardée après une relance', r.at('awa') === 1000 && r.at('modou') === 2000 && r.at('constructor') === 2500);
check('fichier lisible par la passerelle seulement', process.platform === 'win32' || (statSync(file).mode & 0o777) === 0o600);
comptes.delete('modou');
r.mark('awa', 3000);
check('compte supprimé : oublié', r.at('modou') === null && !('modou' in JSON.parse(readFileSync(file, 'utf8'))), readFileSync(file, 'utf8'));
for (const [nom, contenu] of [['illisible', '{'], ['vide', ''], ['null', 'null'], ['valeurs abîmées', '{"awa":"hier","modou":-5}']]) {
  writeFileSync(file, contenu);
  let lu = null;
  try { lu = ouvrir(); } catch { /* signalé par le contrôle */ }
  check(`fichier ${nom} : tout redevient nouveau, sans erreur`, lu !== null && lu.at('awa') === null && lu.at('modou') === null);
}
const sansDossier = new EventReads({ file: join(dossier, 'absent', 'x', 'lecture.json') });
check('écriture impossible : la lecture vaut quand même jusqu\'à la relance', sansDossier.mark('awa', 5) === 5 && sansDossier.at('awa') === 5);
rmSync(dossier, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
