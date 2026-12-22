// Capteur ajouté avant que le module crée ses mesures (vu sur le vrai module juste après l'association : seulement
// bthomedevice, sans mesure ni réception) : la sorte passe de « other » à « climate » au premier relevé qui en a.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { SensorManager } = require('../../modules/energie/service/capteurs.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

const dir = mkdtempSync(join(tmpdir(), 'yax-sorte-'));
const addr = '7c:c6:b6:00:00:01', now = () => Math.floor(Date.now() / 1000);
let comps = [{ key: 'bthomedevice:200', status: { id: 200, rssi: null, battery: null, packet_id: null, last_updated_ts: 0 }, config: { id: 200, addr, name: 'Temp\\u00e9rature et Humidit\\u00e9 ' } }];
const client = { call: async () => ({ components: comps, total: comps.length, offset: 0 }) };
const events = [];
const m = new SensorManager({ config: {}, save: () => {}, dataDir: dir, logEvent: (...a) => events.push(a), modules: () => [{ host: 'm1', name: 'Lampe', online: true, client }] });

try {
  const d = await m.discover();
  check('recherche : capteur sans mesure trouvé, nom décodé', d.sensors.length === 1 && d.sensors[0].name === 'Température et Humidité', d.sensors);
  const v = await m.add({ addr, host: 'm1' }, 'essai');
  check('ajout : sorte « other » faute de mesures', v.kind === 'other', v);

  comps = [{ ...comps[0], status: { id: 200, rssi: -70, battery: 100, packet_id: 1, last_updated_ts: now() } },
    { key: 'bthomesensor:200', status: { id: 200, value: 25.4, last_updated_ts: now() }, config: { id: 200, addr, obj_id: 69 } },
    { key: 'bthomesensor:201', status: { id: 201, value: 41, last_updated_ts: now() }, config: { id: 201, addr, obj_id: 46 } }];
  await m.tick();
  const w = m.publicList()[0];
  check('premières mesures : sorte « climate »', w.kind === 'climate' && w.kindLabel === 'Température et humidité', w);
  check('premières mesures : valeurs lues', w.values.temperature === 25.4 && w.values.humidity === 41 && w.values.battery === 100, w.values);
  check('journal : changement de sorte inscrit', events.some((e) => e[1] === 'settings' && /température et humidité/.test(e[2])), events);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exitCode = ko ? 1 : 0;
