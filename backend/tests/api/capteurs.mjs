// Capteurs Bluetooth relayés par les modules : recherche, ajout, rôles, seuils, vue de la supervision, mouvement, alertes
// (seuil, pile faible, capteur plus associé), historique, journal. Simulateur : profil lampe (/sim/blu).
import { attendre, call, check, fin, login, SIM } from './outils.mjs';

const sim = (q) => fetch(`${SIM.lampe}/sim/blu?${q}`).then((r) => r.text());
const liste = (r) => (Array.isArray(r.body) ? r.body : r.body?.alerts || r.body?.events || []);
const A = await login('admin'), G = await login('manager'), O = await login('operator');

// État de départ : capteurs du simulateur présents, aucun capteur ajouté sur la plateforme
await sim('motion=0&silent=none&remove=none&battery=100');
for (const c of (await call(A, 'GET', '/sensors')).body) await call(A, 'DELETE', `/sensors/${c.id}`);

const d = await call(A, 'POST', '/sensors/discover');
check('recherche', d.status === 200, d.status);
const found = d.body?.sensors || [];
check('deux capteurs trouvés sur le module lampe', found.length === 2, found.length);
const ht = found.find((s) => s.kind === 'climate'), mo = found.find((s) => s.kind === 'motion');
check('nom décodé et nettoyé', ht && /Température/.test(ht.name) && ht.name === ht.name.trim(), ht?.name);
check('température et humidité lues', ht && ht.values.temperature != null && ht.values.humidity != null, ht?.values);
check('luminosité et mouvement lus', mo && mo.values.illuminance === 96 && mo.motion === false, mo);

check('opérateur : recherche refusée', (await call(O, 'POST', '/sensors/discover')).status === 403);
check('gestionnaire : ajout refusé', (await call(G, 'POST', '/sensors', { addr: ht.addr, host: ht.host })).status === 403);

const a1 = await call(A, 'POST', '/sensors', { addr: ht.addr, host: ht.host, name: 'Température bureau', building: 'Bâtiment A', room: 'Bureau 12' });
check('ajout du capteur de température', a1.status === 201 && a1.body.state === 'ok', `${a1.status} ${a1.body?.state || a1.body?.error}`);
const a2 = await call(A, 'POST', '/sensors', { addr: mo.addr, host: mo.host, building: 'Bâtiment A', room: 'Couloir' });
check('ajout du détecteur (nom donné par le module)', a2.status === 201 && a2.body.name === 'Détecteur de mouvement', `${a2.status} ${a2.body?.name || a2.body?.error}`);
check('ajout en double refusé (409)', (await call(A, 'POST', '/sensors', { addr: ht.addr, host: ht.host })).status === 409);
check('capteur absent du module refusé (400)', (await call(A, 'POST', '/sensors', { addr: 'aa:bb:cc:dd:ee:ff', host: ht.host })).status === 400);

const id1 = a1.body.id, id2 = a2.body.id;
const s1 = await call(G, 'POST', `/sensors/${id1}/settings`, { tempMax: '28,5', tempMin: 18 });
check('gestionnaire : seuils 18 et 28,5 °C', s1.status === 200 && s1.body.tempMax === 28.5 && s1.body.tempMin === 18, s1.body);
check('seuil bas au-dessus du seuil haut refusé', (await call(G, 'POST', `/sensors/${id1}/settings`, { tempMin: 30, tempMax: 20 })).status === 400);
check('opérateur : fiche refusée', (await call(O, 'POST', `/sensors/${id1}/settings`, { name: 'x' })).status === 403);

// Supervision : vue réduite, sans session
const front = await call(null, 'GET', '/sensors?vue=supervision');
const fs1 = front.body.find((x) => x.id === id1);
check('supervision : ni adresse, ni module, ni signal', fs1 && !('addr' in fs1) && !('host' in fs1) && !('module' in fs1) && !('rssi' in fs1) && !('error' in fs1), fs1);
check('supervision : aucune IP ni MAC dans la réponse', front.text.search(/\d+\.\d+\.\d+\.\d+|:[0-9a-f]{2}:/) < 0);

// Mouvement, température haute, pile faible
await sim('motion=1&temp=31.5&battery=12');
await attendre(11000);
let list = (await call(A, 'GET', '/sensors')).body;
let v1 = list.find((x) => x.id === id1), v2 = list.find((x) => x.id === id2);
check('mouvement vu et daté', v2.motion === true && v2.motionAt > Date.now() - 20000, `${v2.motion} ${v2.motionAt}`);
check('température 31,5 °C au-dessus du seuil', v1.values.temperature === 31.5 && v1.tempState === 'high', `${v1.values.temperature} ${v1.tempState}`);
const textes = liste(await call(A, 'GET', '/alerts')).map((a) => `${a.title} | ${a.text}`);
check('alerte au-dessus du seuil', textes.some((t) => /Température bureau au-dessus de 28,5 °C/.test(t)), textes);
check('alertes pile faible (2)', textes.filter((t) => /pile faible/.test(t)).length === 2, textes);

await sim('motion=0');
await attendre(11000);
v2 = (await call(A, 'GET', '/sensors')).body.find((x) => x.id === id2);
check('fin du mouvement datée', v2.motion === false && v2.quietSince > Date.now() - 20000, `${v2.quietSince}`);

// Capteur retiré du module
await sim('remove=ht');
await attendre(11000);
check('alerte capteur plus associé au module', liste(await call(A, 'GET', '/alerts')).some((a) => /plus associé au module/.test(a.title)));
await sim('remove=none&battery=100&temp=25');

// Historique
const h = await call(A, 'GET', `/sensors/${id1}/history?hours=2`);
check('historique', h.status === 200 && Array.isArray(h.body) && h.body.length >= 1, h.text.slice(0, 160));
check('historique lisible par la supervision', (await call(null, 'GET', `/sensors/${id1}/history?hours=2&vue=supervision`)).status === 200);

// Journal
const evs = liste(await call(A, 'GET', '/events')).filter((e) => e.deviceId === id1 || e.deviceId === id2).map((e) => `${e.kind}: ${e.text}`);
check('journal : ajout et fiche', evs.some((t) => /ajouté à la plateforme/.test(t)) && evs.some((t) => /fiche modifiée/.test(t)), evs);

// Remise en état du banc
for (const id of [id1, id2]) await call(A, 'DELETE', `/sensors/${id}`);

fin();
