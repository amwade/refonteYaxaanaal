// Scénarios déclenchés par un capteur : mouvement, plus de mouvement, température haute et basse.
// Moteur réel, capteurs et exécution simulés (aucun réseau).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ScenarioEngine } = require('../../modules/alertes/service/scenarios.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

const MIN = 60000, T0 = Date.now();
const cfgs = [{ id: 'mv1', name: 'Détecteur salle 12', kind: 'motion', room: 'Salle 12' }, { id: 'th1', name: 'Température serveur', kind: 'climate', room: 'Local serveur' }];
const views = {
  mv1: { id: 'mv1', name: 'Détecteur salle 12', kind: 'motion', room: 'Salle 12', state: 'ok', motion: false, motionAt: null, quietSince: null, values: {} },
  th1: { id: 'th1', name: 'Température serveur', kind: 'climate', room: 'Local serveur', state: 'ok', motion: null, values: { temperature: 24 } }
};
const sensors = { list: () => cfgs, view: (c) => views[c.id], publicList: () => cfgs.map((c) => views[c.id]) };
let closed = false;
const config = { scenarios: [] };
const eng = new ScenarioEngine({ config, save: () => {}, logEvent: () => {}, stateFile: '/nonexistent/scenarios.json', isOffHours: () => closed,
  devices: () => new Map(), hasRelay: () => true, switchDevice: async () => {}, cameras: () => new Map(), snapshot: async () => null,
  notifier: { cfg: { enabled: true, recipients: [] } }, alarms: () => [], terminals: () => [], typeLabels: { ac: 'Climatiseurs', light: 'Éclairage' }, sensors: () => sensors });
const fired = [];
eng.run = async (sc, info) => { fired.push(`${sc.name} : ${info.reason}`); };
const add = (b) => { const sc = eng.add({ then: { switch: 'off', types: ['ac'] }, ...b }, 'essai'); return sc; };
const rearm = (sc) => { eng.state(sc).lastFire = 0; };
const step = (sc, id, now) => eng.sensorStep(sc, views[id], now);
const refus = (b) => { try { eng.check({ name: 'x', then: { switch: 'off', types: ['ac'] }, ...b }); return 'accepté'; } catch (e) { return e.status; } };

// ---------- Validation ----------
check('mouvement : accepté pour un capteur de mouvement', refus({ when: { kind: 'motion', sensor: 'mv1' } }) === 'accepté');
check('mouvement : capteur de température refusé', refus({ when: { kind: 'motion', sensor: 'th1' } }) === 400);
check('température : capteur de mouvement refusé', refus({ when: { kind: 'temp-high', sensor: 'mv1', threshold: 30 } }) === 400);
check('capteur inconnu refusé', refus({ when: { kind: 'motion', sensor: 'zz' } }) === 400);
check('tous les capteurs de la sorte acceptés', refus({ when: { kind: 'still', sensor: '' } }) === 'accepté');
check('plus de mouvement : moins de 5 min refusé', refus({ when: { kind: 'still', minutes: 4 } }) === 400);
check('plus de mouvement : plus de 240 min refusé', refus({ when: { kind: 'still', minutes: 241 } }) === 400);
check('température : seuil absent refusé', refus({ when: { kind: 'temp-high', sensor: 'th1' } }) === 400);
check('température : seuil hors limites refusé', refus({ when: { kind: 'temp-high', threshold: 81 } }) === 400 && refus({ when: { kind: 'temp-low', threshold: -21 } }) === 400);
check('température : seuil texte refusé', refus({ when: { kind: 'temp-high', threshold: 'chaud' } }) === 400);
check('température : durée de 31 min refusée', refus({ when: { kind: 'temp-high', threshold: 30, minutes: 31 } }) === 400);
check('température : virgule décimale acceptée', eng.check({ name: 'x', when: { kind: 'temp-high', threshold: '28,5' }, then: { switch: 'off', types: ['ac'] } }).when.threshold === 28.5);
check('température : durée par défaut 0', eng.check({ name: 'x', when: { kind: 'temp-low', threshold: 5 }, then: { switch: 'on', types: ['ac'] } }).when.minutes === 0);

// ---------- Mouvement ----------
let sc = add({ name: 'Mouvement', when: { kind: 'motion', sensor: 'mv1' } });
let since = eng.state(sc).since;
views.mv1.motion = true; views.mv1.motionAt = since + 1000;
step(sc, 'mv1', since + 2000);
check('mouvement : déclenché une fois', fired.length === 1 && /Mouvement détecté : Détecteur salle 12 \(Salle 12\)/.test(fired[0]), fired);
rearm(sc); step(sc, 'mv1', since + 3000);
check('mouvement : le même mouvement ne déclenche pas deux fois', fired.length === 1, fired);
views.mv1.motionAt = since + 5000; step(sc, 'mv1', since + 6000);
check('mouvement : un nouveau mouvement déclenche', fired.length === 2, fired);
views.mv1.motionAt = since + 7000; step(sc, 'mv1', since + 8000);
check('mouvement : anti-rebond d\'une minute', fired.length === 2, fired);
rearm(sc);
views.mv1.motionAt = since - 5 * MIN; step(sc, 'mv1', since + 9000);
check('mouvement : antérieur au scénario ignoré', fired.length === 2, fired);
views.mv1.motionAt = since + 10000; views.mv1.state = 'silent'; step(sc, 'mv1', since + 11000);
check('mouvement : capteur muet, rien', fired.length === 2, fired);
views.mv1.state = 'ok'; views.mv1.motionAt = since + 20000; step(sc, 'mv1', since + 20 * MIN);
check('mouvement : trop ancien (plus de 2 min) ignoré', fired.length === 2, fired);
views.mv1.motionAt = since + 21 * MIN; closed = false; sc.offHoursOnly = true; rearm(sc);
step(sc, 'mv1', since + 21 * MIN + 1000);
check('mouvement : « hors horaires » : rien pendant les horaires', fired.length === 2, fired);
closed = true; views.mv1.motionAt = since + 22 * MIN; step(sc, 'mv1', since + 22 * MIN + 1000);
check('mouvement : « hors horaires » : déclenché quand le site est fermé', fired.length === 3, fired);
check('mouvement : phrase', /Quand un mouvement est détecté · Détecteur salle 12/.test(eng.describe(sc)), eng.describe(sc));
check('mouvement : sans le moindre IP dans la phrase ni la raison', !/\d+\.\d+\.\d+\.\d+/.test(eng.describe(sc) + fired.join(' ')));
sc.enabled = false; rearm(sc); views.mv1.motionAt = since + 30 * MIN; step(sc, 'mv1', since + 30 * MIN + 1000);
check('scénario suspendu : rien', fired.length === 3, fired);
eng.remove(sc.id, 'essai'); closed = false;

// ---------- Plus de mouvement ----------
fired.length = 0;
const t1 = T0 + 100 * MIN;
Object.assign(views.mv1, { state: 'ok', motion: false, motionAt: t1 - 40 * MIN, quietSince: null });
sc = add({ name: 'Pièce vide', when: { kind: 'still', sensor: 'mv1', minutes: 15 } });
since = eng.state(sc).since;
step(sc, 'mv1', since + 20 * MIN);
check('plus de mouvement : aucune fin de mouvement vue, rien (jamais depuis le démarrage)', fired.length === 0, fired);
views.mv1.quietSince = since + 1000;
step(sc, 'mv1', since + 10 * MIN);
check('plus de mouvement : avant la durée, rien', fired.length === 0, fired);
step(sc, 'mv1', since + 16 * MIN + 1000);
check('plus de mouvement : après 15 min', fired.length === 1 && /Plus de mouvement depuis 15 min : Détecteur salle 12/.test(fired[0]), fired);
rearm(sc); step(sc, 'mv1', since + 20 * MIN);
check('plus de mouvement : une seule fois par période sans mouvement', fired.length === 1, fired);
views.mv1.quietSince = since + 30 * MIN; step(sc, 'mv1', since + 46 * MIN + 1000);
check('plus de mouvement : une nouvelle période déclenche de nouveau', fired.length === 2, fired);
views.mv1.quietSince = since - 30 * MIN; step(sc, 'mv1', since + 60 * MIN);
check('plus de mouvement : période finie avant le scénario, aucun rattrapage', fired.length === 2, fired);
views.mv1.quietSince = since + 61 * MIN; views.mv1.state = 'silent'; rearm(sc);
step(sc, 'mv1', since + 90 * MIN);
check('plus de mouvement : capteur muet, jamais déduit du silence', fired.length === 2, fired);
views.mv1.state = 'ok'; views.mv1.motion = true; step(sc, 'mv1', since + 100 * MIN);
check('plus de mouvement : mouvement en cours, rien', fired.length === 2, fired);
views.mv1.motion = false; views.mv1.quietSince = since + 110 * MIN; sc.offHoursOnly = true; closed = false;
step(sc, 'mv1', since + 130 * MIN);
check('plus de mouvement : « hors horaires » pendant les horaires, rien', fired.length === 2, fired);
closed = true; step(sc, 'mv1', since + 140 * MIN);
check('plus de mouvement : décision prise au moment de la durée, pas de déclenchement tardif', fired.length === 2, fired);
check('plus de mouvement : phrase', /il n'y a plus de mouvement depuis 15 min · Détecteur salle 12/.test(eng.describe(sc)), eng.describe(sc));
eng.remove(sc.id, 'essai'); closed = false;

// ---------- Température haute ----------
fired.length = 0;
views.th1.values.temperature = 33;
sc = add({ name: 'Chaud', when: { kind: 'temp-high', sensor: 'th1', threshold: 30, minutes: 0 } });
const base = eng.state(sc).since;
step(sc, 'th1', base + 1000);
check('température haute : déjà au-dessus au premier relevé, rien', fired.length === 0, fired);
views.th1.values.temperature = 29; step(sc, 'th1', base + 2000);
views.th1.values.temperature = 30; step(sc, 'th1', base + 3000);
check('température haute : le seuil exact ne déclenche pas', fired.length === 0, fired);
views.th1.values.temperature = 31; step(sc, 'th1', base + 4000);
check('température haute : franchissement du seuil', fired.length === 1 && /Température serveur : 31 °C, au-dessus de 30 °C/.test(fired[0]), fired);
rearm(sc); views.th1.values.temperature = 33.5; step(sc, 'th1', base + 5000);
check('température haute : une seule fois par dépassement', fired.length === 1, fired);
views.th1.values.temperature = 29.8; step(sc, 'th1', base + 6000); // dans la marge de 0,5 °C : pas de réarmement
views.th1.values.temperature = 31; rearm(sc); step(sc, 'th1', base + 7000);
check('température haute : dans la marge de 0,5 °C, pas de réarmement', fired.length === 1, fired);
views.th1.values.temperature = 29.5; step(sc, 'th1', base + 8000);
views.th1.values.temperature = 30.6; rearm(sc); step(sc, 'th1', base + 9000);
check('température haute : retour de 0,5 °C puis nouveau franchissement', fired.length === 2 && /30,6 °C/.test(fired[1]), fired);
views.th1.values.temperature = 32; views.th1.state = 'silent'; step(sc, 'th1', base + 10000);
views.th1.state = 'ok'; views.th1.values.temperature = 20; step(sc, 'th1', base + 11000);
check('capteur muet : aucune décision, retour à la normale vu ensuite', fired.length === 2, fired);
check('température haute : phrase', /Quand la température dépasse 30 °C · Température serveur/.test(eng.describe(sc)), eng.describe(sc));
eng.remove(sc.id, 'essai');

// ---------- Température avec durée ----------
fired.length = 0;
views.th1.values.temperature = 25;
sc = add({ name: 'Chaud 5 min', when: { kind: 'temp-high', sensor: 'th1', threshold: 30, minutes: 5 } });
const b2 = eng.state(sc).since;
step(sc, 'th1', b2);
views.th1.values.temperature = 31; step(sc, 'th1', b2 + 1000);
step(sc, 'th1', b2 + 3 * MIN);
check('température avec durée : pas avant 5 min', fired.length === 0, fired);
views.th1.values.temperature = 28; step(sc, 'th1', b2 + 4 * MIN);
views.th1.values.temperature = 31; step(sc, 'th1', b2 + 5 * MIN);
step(sc, 'th1', b2 + 9 * MIN);
check('température avec durée : un retour sous le seuil remet le compte à zéro', fired.length === 0, fired);
step(sc, 'th1', b2 + 10 * MIN + 1000);
check('température avec durée : déclenché après 5 min continues', fired.length === 1, fired);
check('température avec durée : phrase', /dépasse 30 °C depuis 5 min/.test(eng.describe(sc)), eng.describe(sc));
eng.remove(sc.id, 'essai');

// ---------- Température basse ----------
fired.length = 0;
views.th1.values.temperature = 10;
sc = add({ name: 'Froid', when: { kind: 'temp-low', sensor: '', threshold: '4,5', minutes: 0 } });
const b3 = eng.state(sc).since;
step(sc, 'th1', b3);
views.th1.values.temperature = 4; step(sc, 'th1', b3 + 1000);
check('température basse : tous les capteurs, franchissement vers le bas', fired.length === 1 && /4 °C, en dessous de 4,5 °C/.test(fired[0]), fired);
step(sc, 'mv1', b3 + 2000);
check('température basse : un capteur de mouvement n\'est jamais lu', fired.length === 1, fired);
check('température basse : phrase avec tous les capteurs', /passe sous 4,5 °C · tous les capteurs de température/.test(eng.describe(sc)), eng.describe(sc));
rearm(sc); views.th1.values.temperature = 5; step(sc, 'th1', b3 + 3000); views.th1.values.temperature = 4.4; step(sc, 'th1', b3 + 4000);
check('température basse : réarmée après un retour de 0,5 °C', fired.length === 2, fired);

// ---------- Humidité ----------
fired.length = 0;
check('humidité : seuil de 101 % refusé', refus({ when: { kind: 'hum-high', threshold: 101 } }) === 400 && refus({ when: { kind: 'hum-low', threshold: -1 } }) === 400);
check('humidité : capteur de mouvement refusé', refus({ when: { kind: 'hum-high', sensor: 'mv1', threshold: 70 } }) === 400);
check('humidité : seuil de 0 et de 100 % acceptés', refus({ when: { kind: 'hum-low', threshold: 0 } }) === 'accepté' && refus({ when: { kind: 'hum-high', threshold: 100 } }) === 'accepté');
views.th1.values.humidity = 60;
sc = add({ name: 'Humide', when: { kind: 'hum-high', sensor: 'th1', threshold: 70, minutes: 0 } });
const h0 = eng.state(sc).since;
step(sc, 'th1', h0);
views.th1.values.humidity = 71; step(sc, 'th1', h0 + 1000);
check('humidité haute : franchissement du seuil', fired.length === 1 && /Température serveur : 71 %, au-dessus de 70 %/.test(fired[0]), fired);
rearm(sc); views.th1.values.humidity = 69; step(sc, 'th1', h0 + 2000);
views.th1.values.humidity = 72; step(sc, 'th1', h0 + 3000);
check('humidité haute : à moins de 2 points du seuil, pas de réarmement', fired.length === 1, fired);
views.th1.values.humidity = 68; step(sc, 'th1', h0 + 4000);
views.th1.values.humidity = 71; step(sc, 'th1', h0 + 5000);
check('humidité haute : retour de 2 points puis nouveau franchissement', fired.length === 2, fired);
check('humidité haute : phrase', /Quand l'humidité dépasse 70 % · Température serveur/.test(eng.describe(sc)), eng.describe(sc));
eng.remove(sc.id, 'essai');
fired.length = 0; views.th1.values.humidity = 50;
sc = add({ name: 'Sec', when: { kind: 'hum-low', sensor: '', threshold: 30, minutes: 0 } });
const h1 = eng.state(sc).since;
step(sc, 'th1', h1);
views.th1.values.humidity = 29; step(sc, 'th1', h1 + 1000);
check('humidité basse : tous les capteurs, franchissement vers le bas', fired.length === 1 && /29 %, en dessous de 30 %/.test(fired[0]), fired);
check('humidité basse : phrase', /passe sous 30 % · tous les capteurs d'humidité/.test(eng.describe(sc)), eng.describe(sc));
eng.remove(sc.id, 'essai');

// ---------- Luminosité (mesurée par le détecteur de mouvement) ----------
fired.length = 0;
check('luminosité : capteur de température refusé', refus({ when: { kind: 'lux-high', sensor: 'th1', threshold: 300 } }) === 400);
check('luminosité : seuil négatif ou trop grand refusé', refus({ when: { kind: 'lux-high', threshold: -1 } }) === 400 && refus({ when: { kind: 'lux-low', threshold: 100001 } }) === 400);
views.mv1.state = 'ok'; views.mv1.values = { illuminance: 250 };
sc = add({ name: 'Lumineux', when: { kind: 'lux-high', sensor: 'mv1', threshold: 300, minutes: 0 } });
const l0 = eng.state(sc).since;
step(sc, 'mv1', l0);
views.mv1.values.illuminance = 310; step(sc, 'mv1', l0 + 1000);
check('luminosité haute : franchissement du seuil', fired.length === 1 && /Détecteur salle 12 \(Salle 12\)|Détecteur salle 12 : 310 lux, au-dessus de 300 lux/.test(fired[0]), fired);
rearm(sc); views.mv1.values.illuminance = 280; step(sc, 'mv1', l0 + 2000);
views.mv1.values.illuminance = 320; step(sc, 'mv1', l0 + 3000);
check('luminosité haute : marge de 10 % du seuil, pas de réarmement à 280 lux', fired.length === 1, fired);
views.mv1.values.illuminance = 270; step(sc, 'mv1', l0 + 4000);
views.mv1.values.illuminance = 320; step(sc, 'mv1', l0 + 5000);
check('luminosité haute : retour de la marge puis nouveau franchissement', fired.length === 2, fired);
check('luminosité haute : phrase', /Quand la luminosité dépasse 300 lux · Détecteur salle 12/.test(eng.describe(sc)), eng.describe(sc));
eng.remove(sc.id, 'essai');
fired.length = 0; views.mv1.values.illuminance = 12;
sc = add({ name: 'Sombre', when: { kind: 'lux-low', sensor: '', threshold: 10, minutes: 0 } });
const l1 = eng.state(sc).since;
step(sc, 'mv1', l1);
views.mv1.values.illuminance = 8; step(sc, 'mv1', l1 + 1000);
rearm(sc); views.mv1.values.illuminance = 14; step(sc, 'mv1', l1 + 2000);
views.mv1.values.illuminance = 9; step(sc, 'mv1', l1 + 3000);
check('luminosité basse : marge minimale de 5 lux', fired.length === 1, fired);
views.mv1.values.illuminance = 15; step(sc, 'mv1', l1 + 4000);
views.mv1.values.illuminance = 9; step(sc, 'mv1', l1 + 5000);
check('luminosité basse : réarmée à 5 lux au-dessus du seuil', fired.length === 2, fired);
check('luminosité basse : phrase', /passe sous 10 lux · tous les capteurs de luminosité/.test(eng.describe(sc)), eng.describe(sc));
eng.remove(sc.id, 'essai');
views.mv1.values = {};

// ---------- Tick et vue ----------
for (const x of [...eng.list]) eng.remove(x.id, 'essai');
sc = add({ name: 'Froid', when: { kind: 'temp-low', sensor: '', threshold: '4,5', minutes: 0 } });
fired.length = 0; rearm(sc); views.th1.values.temperature = 10; eng.tick(Date.now()); views.th1.values.temperature = 3; eng.tick(Date.now());
check('tick : lit tous les capteurs', fired.length === 1, fired);
eng.remove(sc.id, 'essai');
let v = eng.publicView();
check('vue : les déclencheurs de capteur sont proposés avec au moins un capteur', ['motion', 'still', 'temp-high', 'temp-low', 'hum-high', 'hum-low', 'lux-high', 'lux-low'].every((k) => k in v.options.kinds) && v.options.sensors.length === 2, Object.keys(v.options.kinds));
check('vue : la liste des capteurs sans adresse', JSON.stringify(v.options.sensors).search(/addr|host|\d+\.\d+\.\d+/) < 0, v.options.sensors);
cfgs.length = 0;
v = eng.publicView();
check('vue : sans capteur, aucun déclencheur de capteur', !['motion', 'still', 'temp-high', 'temp-low', 'hum-high', 'hum-low', 'lux-high', 'lux-low'].some((k) => k in v.options.kinds), Object.keys(v.options.kinds));
cfgs.push({ id: 'mv1', name: 'Détecteur salle 12', kind: 'motion' });
sc = add({ name: 'Existant', when: { kind: 'still', sensor: 'mv1', minutes: 15 } });
cfgs.length = 0;
check('vue : un scénario existant garde son déclencheur et dit « capteur retiré »', 'still' in eng.publicView().options.kinds && /capteur retiré/.test(eng.describe(sc)), eng.describe(sc));
views.mv1.quietSince = Date.now() - 20 * MIN; eng.tick(Date.now() + 30 * MIN);
check('capteur retiré : le scénario ne déclenche rien de lui-même', fired.length === 1, fired);

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
