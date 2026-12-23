// Compteur général et production solaire : un mot de passe refusé n'est pas redemandé pendant 5 min (sinon le module se bloque).
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { Meters } = require('../../modules/energie/service/compteurs.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const dir = mkdtempSync(join(tmpdir(), 'yax-refus-')), T = Date.now();
const BON = { 'em1:0': { act_power: 1000 }, 'em1data:0': { total_act_energy: 5 } };

for (const [nom, options] of [['compteur général', {}], ['production solaire', { key: 'solar', folder: 'solaire', stateFile: 'solaire.json', prefix: 'solaire' }]]) {
  let appels = 0, panne = { auth: true };
  const client = () => ({ call: async (m) => { if (m !== 'Shelly.GetStatus') return {}; appels++; if (panne) throw Object.assign(new Error('Mot de passe du module refusé (401)'), panne); return BON; } });
  const meters = new Meters({ config: {}, save: () => {}, dataDir: dir, client, ...options });
  meters.add({ id: 'c', name: 'C', host: 'x', phases: 1 });
  for (let t = 0; t < 290; t += 10) await meters.poll('c', T + t * 1000);
  check(`${nom} : un seul essai en 5 min après un refus`, appels === 1, appels);
  check(`${nom} : hors ligne et signalé pendant la pause`, !meters.get('c').online && meters.alerts(T + 200000).some((a) => /injoignable/.test(a.title)));
  await meters.poll('c', T + 301000);
  check(`${nom} : nouvel essai après 5 min, un seul`, appels === 2, appels);
  await meters.poll('c', T + 311000);
  check(`${nom} : puis de nouveau la pause`, appels === 2, appels);
  panne = null; meters.reconnect('c');
  await meters.poll('c', T + 321000);
  check(`${nom} : nouveau mot de passe essayé tout de suite`, appels === 3 && meters.get('c').online, appels);
  panne = { busy: true }; await meters.poll('c', T + 331000); await meters.poll('c', T + 341000);
  check(`${nom} : module saturé, même pause`, appels === 4, appels);
  panne = {}; meters.reconnect('c'); await meters.poll('c', T + 351000); await meters.poll('c', T + 361000);
  check(`${nom} : simple coupure du réseau, relevé à chaque passage`, appels === 6, appels);
}
rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
