// Compteur sans énergie cumulée (KE6309W : il envoie des ajouts de 0,1 kWh) : énergie calculée d'après la puissance, sans réseau.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { Meters } = require('../../modules/energie/service/compteurs.js');
const { rowsOf, aggregate } = require('../../modules/energie/service/compteur-export.js');
const rapport = require('../../modules/energie/service/rapport-compteur.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const at = (h, m = 0, s = 0) => new Date(2026, 11, 12, h, m, s).getTime(), proche = (a, b, e) => Math.abs(a - b) <= e;
const dir = mkdtempSync(join(tmpdir(), 'yax-calcul-'));
const lu = (w) => ({ 'em1:0': { voltage: 230, current: Math.abs(w) / 207, act_power: w, aprt_power: Math.abs(w) / 0.9, pf: 0.9, calculated: ['kva', 'pf', 'kwh'], integrate: true }, 'em1data:0': { total_act_energy: null, total_act_ret_energy: null } });
const mk = () => new Meters({ config, save: () => {}, dataDir: dir, client: () => ({ call: async () => { throw new Error('muet'); } }) });
const config = { meters: [] };
try {
  let meters = mk();
  const nouveau = (id) => { meters.add({ id, name: id, host: 'x', phases: 1, contract: { peakPrice: 200, offPrice: 100, peakStart: '19:00', peakEnd: '23:00' } }); return meters.get(id); };
  const releves = (m, de, a, w, pas = 10000) => { for (let t = de; t <= a; t += pas) meters.sample(m, lu(typeof w === 'function' ? w(t) : w), t); };

  // 1,2 kW pendant une heure et demie, dont une demi-heure en pointe
  let m = nouveau('a'); releves(m, at(18), at(19, 30), 1200);
  let p = meters.period(m, at(18), at(19, 30), at(19, 30));
  check('1,2 kW pendant 1 h 30 : 1,8 kWh, dont 0,6 en pointe', p.kwh === 1.8 && proche(p.peakKwh, 0.6, 0.01), p);
  check('coût, facteur de puissance et part mesurée', proche(p.cost, 240, 1) && p.pf === 0.9 && p.coverage === 100, p);
  check('premier relevé : rien de compté', (() => { const n = nouveau('b'); meters.sample(n, lu(5000), at(9)); return meters.period(n, at(0), at(12), at(9)).kwh === 0; })());

  // Puissance qui change entre deux relevés : moyenne des deux
  m = nouveau('c'); meters.sample(m, lu(1000), at(9)); meters.sample(m, lu(3000), at(9, 1));
  check('moyenne de deux relevés', proche(meters.period(m, at(9), at(10), at(9, 1)).kwh, 0.03, 0.005), m.current);

  // Passerelle arrêtée ou en veille 30 min : rien n'est inventé, et la part mesurée le dit
  m = nouveau('d'); releves(m, at(9), at(9, 30), 1000); releves(m, at(10), at(10, 30), 1000);
  p = meters.period(m, at(9), at(10, 30), at(10, 30));
  check('30 min sans relevé : non comptées', proche(p.kwh, 1, 0.01) && proche(p.coverage, 67, 1), p);
  check('facteur de puissance juste malgré l\'arrêt', p.pf === 0.9, p);
  m = nouveau('e'); for (const [h, mn] of [[9, 1], [9, 6], [9, 11], [9, 16]]) meters.sample(m, lu(1000), at(h, mn)); // veille : un relevé toutes les 5 min
  p = meters.period(m, at(9), at(9, 20), at(9, 20));
  check('relevés trop espacés : 0 kWh et 0 % mesuré, pas « 100 % »', p.kwh === 0 && p.coverage === 0, p);
  m = nouveau('f'); releves(m, at(9), at(9, 10), 1000, 119000);
  check('écart de moins de 2 min : compté', meters.period(m, at(9), at(9, 20), at(9, 10)).kwh > 0.15, meters.period(m, at(9), at(9, 20), at(9, 10)));

  m = nouveau('g'); releves(m, at(9), at(9, 30), -800);
  check('puissance négative : jamais une consommation', meters.period(m, at(9), at(10), at(9, 30)).kwh === 0);

  // Redémarrage : les tranches gardées restent, l'arrêt n'est pas compté
  const avant = meters.period(meters.get('a'), at(18), at(19, 30), at(19, 30)).kwh;
  releves(meters.get('a'), at(19, 30, 10), at(19, 40), 1200); // ferme la tranche
  const ligne = JSON.parse(readFileSync(join(dir, 'compteurs', 'a.jsonl'), 'utf8').split('\n')[1]);
  check('tranche gardée avec sa durée comptée', ligne.wh === 200 && ligne.ms === 600000, ligne);
  meters = mk(); m = meters.get('a'); meters.sample(m, lu(1200), at(21)); meters.sample(m, lu(1200), at(21, 1));
  p = meters.period(m, at(18), at(21, 1), at(21, 1));
  check('redémarrage : historique gardé, arrêt non compté', p.kwh > avant && p.kwh < 2.05, [avant, p]);

  // Compteur à cumul : inchangé
  const n = nouveau('h'); let wh = 5000;
  for (let t = at(9); t <= at(9, 30); t += 10000) { meters.sample(n, { 'em1:0': { voltage: 230, current: 5, act_power: 1000 }, 'em1data:0': { total_act_energy: wh } }, t); wh += 1000 / 360; }
  p = meters.period(n, at(9), at(9, 30), at(9, 30));
  check('compteur à énergie cumulée : comme avant', proche(p.kwh, 0.5, 0.01) && p.coverage === 100 && n.windows.every((w) => w.ms === undefined), p);

  const textes = rapport.interpret(rapport.collect(meters, 'a', '2026-12', at(21, 1)), at(21, 1)).join(' ');
  check('rapport : le calcul est dit', /énergie est calculée d'après la puissance/.test(textes) === Boolean(meters.get('a').extra), textes);
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
