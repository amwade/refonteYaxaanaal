// Durée des mesures gardées en mémoire quand les données sont en base (l'essai avec une vraie base est tests/base/persistance.mjs).
import { createRequire } from 'node:module';
const { cible, dureeMs } = createRequire(import.meta.url)('../../core/repository/schema.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${JSON.stringify(detail)}`); } };
const JOUR = 86400000, trente = 31 * JOUR;

for (const f of ['data/compteurs/compteur-general.jsonl', 'data/compteurs/compteur-general.5min.jsonl', 'data/solaire/solaire-toit.jsonl']) {
  check(`${f} : rangé avec les mesures, 400 jours`, cible(f).table === 'mesures.releves' && dureeMs(f, trente) === 400 * JOUR, [cible(f), dureeMs(f, trente) / JOUR]);
}
check('historique réglé au-delà de 400 jours : la durée la plus longue', dureeMs('data/compteurs/x.jsonl', 500 * JOUR) === 500 * JOUR);
for (const f of ['data/climatiseur.jsonl', 'data/compteurs.jsonl', 'data/capteurs/salle.jsonl']) check(`${f} : durée de la passerelle`, dureeMs(f, trente) === trente, dureeMs(f, trente) / JOUR);

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
