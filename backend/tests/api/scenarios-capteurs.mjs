// Scénarios déclenchés par un capteur : création et refus, rôles, mouvement et température sur le simulateur,
// journal, phrase sans adresse, capteur retiré. Simulateur : profil lampe (/sim/blu).
import { attendre, call, check, fin, login, SIM } from './outils.mjs';

const sim = (q) => fetch(`${SIM.lampe}/sim/blu?${q}`).then((r) => r.text());
const liste = (r) => (Array.isArray(r.body) ? r.body : r.body?.alerts || r.body?.events || []);
const A = await login('admin'), G = await login('manager'), O = await login('operator');

// État de départ : aucun capteur ni scénario du banc
await sim('motion=0&temp=25&silent=none&remove=none&battery=100');
for (const c of (await call(A, 'GET', '/sensors')).body) await call(A, 'DELETE', `/sensors/${c.id}`);
for (const s of (await call(A, 'GET', '/scenarios')).body.scenarios) await call(A, 'DELETE', `/scenarios/${s.id}`);

const k0 = (await call(A, 'GET', '/scenarios')).body.options.kinds;
check('sans capteur, aucun déclencheur de capteur', !['motion', 'still', 'temp-high', 'temp-low'].some((k) => k in k0), Object.keys(k0));

const found = (await call(A, 'POST', '/sensors/discover')).body?.sensors || [];
const ht = found.find((s) => s.kind === 'climate'), mo = found.find((s) => s.kind === 'motion');
const id1 = (await call(A, 'POST', '/sensors', { addr: ht.addr, host: ht.host, name: 'Température salle serveur', room: 'Local serveur' })).body.id;
const id2 = (await call(A, 'POST', '/sensors', { addr: mo.addr, host: mo.host, name: 'Détecteur salle 12', room: 'Salle 12' })).body.id;

const opt = (await call(A, 'GET', '/scenarios')).body.options;
check('avec capteurs, les quatre déclencheurs sont proposés', ['motion', 'still', 'temp-high', 'temp-low'].every((k) => k in opt.kinds), Object.keys(opt.kinds));
check('liste des capteurs sans adresse', opt.sensors.length === 2 && JSON.stringify(opt.sensors).search(/addr|host|\d+\.\d+\.\d+\.\d+|:[0-9a-f]{2}:/) < 0, opt.sensors);
const dev = opt.devices[0];
check('un équipement à relais existe sur le banc', Boolean(dev), opt.devices);
const lampeAvant = (await call(A, 'GET', `/devices/${dev.id}`)).body?.status?.output === true;
const then = { switch: 'off', devices: [dev.id] };

// Rôles et validation
const corps = (when) => ({ name: 'Essai capteur', when, then });
check('opérateur : création refusée', (await call(O, 'POST', '/scenarios', corps({ kind: 'motion', sensor: id2 }))).status === 403);
check('capteur de température pour un mouvement : 400', (await call(A, 'POST', '/scenarios', corps({ kind: 'motion', sensor: id1 }))).status === 400);
check('capteur de mouvement pour une température : 400', (await call(A, 'POST', '/scenarios', corps({ kind: 'temp-high', sensor: id2, threshold: 30 }))).status === 400);
check('capteur inconnu : 400', (await call(A, 'POST', '/scenarios', corps({ kind: 'motion', sensor: 'inconnu' }))).status === 400);
check('seuil absent : 400', (await call(A, 'POST', '/scenarios', corps({ kind: 'temp-high', sensor: id1 }))).status === 400);
check('plus de mouvement sous 5 min : 400', (await call(A, 'POST', '/scenarios', corps({ kind: 'still', sensor: id2, minutes: 4 }))).status === 400);

const m = await call(G, 'POST', '/scenarios', { name: 'Mouvement salle 12', when: { kind: 'motion', sensor: id2 }, then });
check('gestionnaire : scénario de mouvement créé', m.status === 200 || m.status === 201, `${m.status} ${m.text.slice(0, 120)}`);
const t = await call(A, 'POST', '/scenarios', { name: 'Chaleur salle serveur', when: { kind: 'temp-high', sensor: id1, threshold: '30', minutes: 0 }, then });
check('scénario de température créé', t.status === 200 || t.status === 201, `${t.status} ${t.text.slice(0, 120)}`);
check('humidité : seuil de 101 % refusé (400)', (await call(A, 'POST', '/scenarios', corps({ kind: 'hum-high', sensor: id1, threshold: 101 }))).status === 400);
check('luminosité : capteur de température refusé (400)', (await call(A, 'POST', '/scenarios', corps({ kind: 'lux-high', sensor: id1, threshold: 300 }))).status === 400);
const hu = await call(A, 'POST', '/scenarios', { name: 'Humidité salle serveur', when: { kind: 'hum-high', sensor: id1, threshold: 70, minutes: 0 }, then });
const lu = await call(A, 'POST', '/scenarios', { name: 'Luminosité salle 12', when: { kind: 'lux-high', sensor: id2, threshold: 300, minutes: 0 }, then });
check('scénarios d\'humidité et de luminosité créés', [hu, lu].every((r) => r.status === 200 || r.status === 201), [hu.status, lu.status, hu.text.slice(0, 100), lu.text.slice(0, 100)]);
const s = (await call(A, 'GET', '/scenarios')).body.scenarios;
const sm = s.find((x) => x.name === 'Mouvement salle 12'), st = s.find((x) => x.name === 'Chaleur salle serveur');
check('phrases lisibles et sans adresse', /mouvement est détecté · Détecteur salle 12/.test(sm?.summary) && /dépasse 30 °C · Température salle serveur/.test(st?.summary) && !/\d+\.\d+\.\d+\.\d+/.test(sm.summary + st.summary), [sm?.summary, st?.summary]);

// Le moteur prend l'état de départ au premier relevé après la création
await attendre(12000);
await sim('motion=1');
await attendre(12000);
const textes = () => call(A, 'GET', '/events').then((r) => liste(r).map((e) => JSON.stringify(e)));
let ev = await textes();
check('mouvement : exécution inscrite au journal', ev.some((e) => /Scénario « Mouvement salle 12 »/.test(e) && /Mouvement détecté : Détecteur salle 12/.test(e)), ev.filter((e) => /Scénario/.test(e)).slice(0, 3));
check('température : rien tant que le seuil n\'est pas franchi', !ev.some((e) => /Scénario « Chaleur salle serveur »/.test(e)));
const sc1 = (await call(A, 'GET', '/scenarios')).body.scenarios.find((x) => x.id === sm.id);
check('dernière exécution gardée', sc1.last?.reason?.startsWith('Mouvement détecté'), sc1.last);

await sim('motion=0&temp=31.5');
await attendre(12000);
ev = await textes();
check('température : franchissement du seuil inscrit au journal', ev.some((e) => /Scénario « Chaleur salle serveur »/.test(e) && /31,5 °C, au-dessus de 30 °C/.test(e)), ev.filter((e) => /Scénario/.test(e)).slice(0, 3));
const n = ev.filter((e) => /Scénario « Chaleur salle serveur »/.test(e)).length;
await attendre(12000);
ev = await textes();
check('température : une seule exécution tant que le seuil reste dépassé', ev.filter((e) => /Scénario « Chaleur salle serveur »/.test(e)).length === n, n);
check('journal : aucune adresse IP', !ev.filter((e) => /Scénario/.test(e)).some((e) => /\d+\.\d+\.\d+\.\d+/.test(e)));

// Humidité et luminosité
await sim('hum=75');
await attendre(12000);
ev = await textes();
check('humidité : franchissement du seuil inscrit au journal', ev.some((e) => /Scénario « Humidité salle serveur »/.test(e) && /75 %, au-dessus de 70 %/.test(e)), ev.filter((e) => /Scénario/.test(e)).slice(0, 4));
await sim('lux=350');
await attendre(12000);
ev = await textes();
check('luminosité : franchissement du seuil inscrit au journal', ev.some((e) => /Scénario « Luminosité salle 12 »/.test(e) && /350 lux, au-dessus de 300 lux/.test(e)), ev.filter((e) => /Scénario/.test(e)).slice(0, 4));
const sc2 = (await call(A, 'GET', '/scenarios')).body.scenarios;
check('phrases d\'humidité et de luminosité', sc2.some((x) => /l'humidité dépasse 70 %/.test(x.summary)) && sc2.some((x) => /la luminosité dépasse 300 lux/.test(x.summary)), sc2.map((x) => x.summary));

// Capteur retiré : le scénario reste, ne déclenche rien et le dit
await call(A, 'DELETE', `/sensors/${id2}`);
const apres = (await call(A, 'GET', '/scenarios')).body;
check('capteur retiré : le scénario reste avec « capteur retiré »', /capteur retiré/.test(apres.scenarios.find((x) => x.id === sm.id)?.summary), apres.scenarios.map((x) => x.summary));
check('capteur retiré : le déclencheur reste proposé tant qu\'un scénario l\'utilise', 'motion' in apres.options.kinds);

// Remise en état du banc
for (const x of apres.scenarios) await call(A, 'DELETE', `/scenarios/${x.id}`);
await call(A, 'DELETE', `/sensors/${id1}`);
await sim('motion=0&temp=25&hum=37&lux=96');
// Les scénarios ont éteint l'équipement : retour à l'état de départ pour les essais suivants
if ((await call(A, 'GET', `/devices/${dev.id}`)).body?.status?.output !== lampeAvant) await call(A, 'POST', `/devices/${dev.id}/switch`, { on: lampeAvant });
check("banc remis en l'état (équipement comme au départ)", (await call(A, 'GET', `/devices/${dev.id}`)).body?.status?.output === lampeAvant);
fin();
