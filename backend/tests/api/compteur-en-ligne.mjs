// Compteur lu par le service en ligne de son fabricant : droits, champs, refus, ajout sans boîtier, accès jamais rendus, supervision,
// reprise d'une journée, jeton perdu, panne, quota épuisé, réglage, délestage indisponible, exports, retrait. Service simulé.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { B, login, call, check, attendre, sansSecret, sansIp, fin } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url)), PORT = Number(new URL(B).port) + 8; // adresse donnée à la passerelle par banc.mjs
const ID = 'accessidsimule01', SECRET = 'accesssecretsimule0123456789abcd', APPAREIL = 'bfsimulateur0000000009';
const enfant = spawn(process.execPath, ['tools/mock-service-compteur.js', String(PORT)], { cwd: RACINE, stdio: 'ignore' });
const sim = (q) => fetch(`http://127.0.0.1:${PORT}/sim/${q}`).then((r) => r.json());
const admin = await login('admin'), gest = await login('manager');
const sansAcces = (r) => ![ID, SECRET].some((x) => r.text.includes(x)) && sansSecret(r) && !/tuya|smart ?life/i.test(r.text.replaceAll('"brand":"Tuya"', ''));
const corps = { name: 'Compteur maison', phases: 1, protocol: 'service-en-ligne', centre: 'us-ouest', accessId: ID, password: SECRET, deviceId: APPAREIL };
const lire = async (cond, essais = 40) => { let v; for (let i = 0; i < essais; i++) { v = (await call(admin, 'GET', '/meters')).body[0]; if (cond(v)) return v; await attendre(500); } return v; };
let id = null;
try {
  for (let i = 0; i < 40; i++) { try { await sim('etat'); break; } catch { await attendre(100); } }
  let r = await call(null, 'POST', '/meters', corps); check('ajout sans session : 401', r.status === 401, r.status);
  r = await call(gest, 'POST', '/meters', corps); check('ajout, gestionnaire : 403', r.status === 403, r.status);
  for (const [nom, plus, statut, motif] of [['triphasé', { phases: 3 }, 422, /monophasé/], ['centre inconnu', { centre: 'http://10.0.0.1' }, 400, /centre de données/], ['centre hérité d\'un objet', { centre: 'constructor' }, 400, /centre de données/],
    ['sans Access ID', { accessId: '' }, 400, /Access ID/], ['secret trop court', { password: 'court' }, 400, /Access Secret/], ['Device ID avec une barre', { deviceId: '../../v1.0/users' }, 400, /Device ID/],
    ['mauvais secret', { password: 'unautresecret0123456789' }, 502, /Access Secret refusé/], ['mauvais Access ID', { accessId: 'inconnu00000' }, 502, /Access ID inconnu/], ['appareil non relié', { deviceId: 'bfautreappareil00001' }, 502, /n'a pas accès à cet appareil/]]) {
    r = await call(admin, 'POST', '/meters', { ...corps, ...plus });
    check(`${nom} : ${statut}, raison en clair, sans les accès`, r.status === statut && motif.test(r.body.error) && sansAcces(r) && !r.text.includes('unautresecret'), r.text);
  }
  await sim('modele?autre=1'); r = await call(admin, 'POST', '/meters', corps); await sim('modele?autre=0');
  check('appareil qui n\'est pas un compteur : 422, mesures reçues nommées', r.status === 422 && /switch_1/.test(r.body.error), r.text);
  check('rien n\'est enregistré après un refus', (await call(admin, 'GET', '/meters')).body.length === 0);

  r = await call(admin, 'POST', '/meters', corps); id = r.body?.id;
  check('ajouté sans boîtier ni adresse, dernière mesure lue', r.status === 201 && r.body.powerKw === 1.2 && r.body.online && r.body.phases[0].v === 231 && r.body.delayed === true, r.text);
  check('réponse sans les accès', sansAcces(r), r.text);
  check('vue complète : service, centre et appareil, sans adresse', r.body.onlineService === true && r.body.protocol === 'Service en ligne du fabricant' && r.body.centre === 'us-ouest' && r.body.deviceId === APPAREIL && r.body.host === null && !r.body.internet, r.body);
  check('énergie comptée par le compteur, pas calculée', r.body.extra.calculated.join() === 'kva,pf' && r.body.countedTo > Date.now() - 35 * 60000, r.body);
  const h = (Date.now() - new Date().setHours(0, 0, 0, 0)) / 3600000, kwh = r.body.today.kwh;
  check('la journée écoulée est relue : 1,2 kWh par heure depuis minuit', Math.abs(kwh - 1.2 * h) <= 1.25, [kwh, h]);
  let e = await sim('etat'); check('lecture seule, demandes toutes signées', e.ecritures === 0 && e.refusSignature === 1, e);
  r = await call(admin, 'POST', '/meters', corps); check('second compteur du site : 409', r.status === 409, r.status);
  for (const [nom, qui, q] of [['sans session', null, ''], ['supervision avec session', admin, '?vue=supervision']]) {
    r = await call(qui, 'GET', `/meters${q}`);
    check(`${nom} : ni appareil, ni centre, ni liaison, ni accès`, !['deviceId', 'centre', 'centreLabel', 'onlineService', 'protocol', 'brand', 'host'].some((k) => k in r.body[0]) && !r.text.includes(APPAREIL) && sansAcces(r) && sansIp(r) && r.body[0].delayed, r.text);
  }
  const avant = (await sim('etat')).appels; await attendre(12000);
  check('entre deux lectures : aucun appel au service', (await sim('etat')).appels === avant, [avant, (await sim('etat')).appels]);

  // Réglage : champs vides gardés, nouvel accès essayé puis relu
  r = await call(admin, 'POST', `/meters/${id}/settings`, { name: 'Arrivée', centre: 'us-ouest', accessId: '', password: '', deviceId: APPAREIL });
  check('réglage du nom : accès gardés, service non appelé', r.status === 200 && r.body.name === 'Arrivée' && r.body.online && (await sim('etat')).appels === avant && sansAcces(r), r.text);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { password: 'unautresecret0123456789' });
  check('nouveau secret faux : refusé, l\'ancien reste', r.status === 502 && (await call(admin, 'GET', '/meters')).body[0].online, r.text);
  await sim('kw?v=2.5'); await sim('jeton');
  r = await call(admin, 'POST', `/meters/${id}/settings`, { password: SECRET });
  check('accès saisi de nouveau : relu tout de suite, jeton redemandé', r.status === 200 && r.body.powerKw === 2.5 && Math.abs(r.body.today.kwh - kwh) < 0.7, [r.body.powerKw, r.body.today, kwh]);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { phases: 3 }); check('passage en triphasé : 422', r.status === 422, r.text);

  // Tranches, exports, délestage
  r = await call(admin, 'GET', `/meters/${id}/curve?hours=24`); const pts = r.body.points.filter((x) => x.avgKw != null);
  check('courbe de 24 h sans trou', pts.length >= 140 && pts.slice(0, 100).every((x) => x.avgKw === 1.2 && x.phases[0].v === 231), pts.length);
  r = await call(gest, 'GET', `/meters/${id}/export.csv?step=15`); const l = r.text.split('\r\n');
  check('export au pas de 15 min : 300 Wh par ligne', r.status === 200 && l.length > 60 && l.slice(10, 40).every((x) => x.includes(';0,3;')), l.slice(0, 3));
  r = await call(gest, 'GET', `/meters/${id}/shed`); check('délestage : indisponible et dit', r.body.mode === 'off' && /5 à 40 minutes de retard/.test(r.body.unavailable), r.text);
  r = await call(gest, 'POST', `/meters/${id}/shed`, { mode: 'on' }); check('délestage : réglage refusé, 409', r.status === 409 && /retard/.test(r.body.error), r.text);
  r = await call(admin, 'POST', '/solar', { ...corps, name: 'Panneaux' }); check('production solaire : ce type de connexion n\'est pas proposé', r.status === 400, r.text);

  // Quota épuisé, puis compteur muet : dits à l'écran et dans les alertes
  await sim('refus?code=28841004'); r = await call(admin, 'POST', `/meters/${id}/settings`, { password: SECRET }); await sim('refus?code=0');
  check('quota épuisé : dit, rien de changé', r.status === 502 && /épuisé/.test(r.body.error) && !/subscription/.test(r.text), r.text);
  await sim('muet?h=2'); r = await call(admin, 'POST', `/meters/${id}/settings`, { password: SECRET });
  const v = await lire((x) => x.state === 'offline', 10);
  check('compteur muet depuis 2 h : hors ligne après la relecture', r.status === 200 && (v.state === 'offline' ? /Wi-Fi/.test(v.lastError) : v.online), v);
  r = await call(admin, 'GET', '/events?limit=200'); check('journal : ajout noté, sans accès ni marque', /service en ligne du fabricant/.test(r.text) && sansAcces(r), r.text.slice(0, 300));
} finally {
  if (id) check('retrait', (await call(admin, 'DELETE', `/meters/${id}`)).status === 200);
  enfant.kill();
}
fin();
