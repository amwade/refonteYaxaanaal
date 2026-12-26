// Compteur Wi-Fi à clé locale : recherche, ajout, droits, clé jamais rendue, refus, réglage, tranches, supervision sans détail,
// production solaire, retrait.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { login, call, check, attendre, sansSecret, sansIp, fin } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url)), CLE = '0123456789abcdef', ID = 'bfsimulateur0000000001', ID2 = 'bfsimulateur0000000002';
const enfants = [];
const sim = (port, args, env = {}) => enfants.push(spawn(process.execPath, ['tools/mock-compteur.js', String(port), CLE, ...args], { cwd: RACINE, stdio: 'ignore', env: { ...process.env, ...env } }));
const etat = (port, q = 'etat') => fetch(`http://127.0.0.1:${port + 1}/sim/${q}`).then((r) => r.json());
const admin = await login('admin'), gest = await login('manager');
const sansCle = (r) => !r.text.includes(CLE) && sansSecret(r);
let id = null, solaire = false;
try {
  sim(8740, ['3.3', 'phase'], { MOCK_ANNONCE: '6667' }); sim(8742, ['3.4', 'simple'], { MOCK_ID: ID2 }); sim(8744, ['3.3', 'inconnu']);
  await attendre(900);
  const recherche = call(admin, 'POST', '/meters/discover', {}); // 15 s d'écoute, pendant les autres contrôles
  let r = await call(null, 'POST', '/meters/discover', {});
  check('recherche sans session : 401', r.status === 401, r.status);
  r = await call(gest, 'POST', '/meters/discover', {});
  check('recherche, gestionnaire : 403', r.status === 403, r.status);

  const corps = { name: 'Compteur Wi-Fi', phases: 1, protocol: 'cle-locale', host: '127.0.0.1:8740', deviceId: ID, password: CLE };
  r = await call(gest, 'POST', '/meters', corps);
  check('ajout, gestionnaire : 403', r.status === 403, r.status);
  for (const [nom, plus, statut, motif] of [['triphasé', { phases: 3 }, 422, /monophasé/], ['sans identifiant', { deviceId: '' }, 400, /Identifiant/], ['clé trop courte', { password: 'abc' }, 400, /16 signes/],
    ['clé avec une espace', { password: '0123456789 bcdef' }, 400, /16 signes/], ['version inconnue', { version: '2.2' }, 400, /Version/], ['mauvaise clé', { password: 'fedcba9876543210', version: '3.3' }, 502, /Clé locale refusée/],
    ['autre compteur à cette adresse', { deviceId: ID2, version: '3.3' }, 502, /identifiant/], ['mesures non reconnues', { host: '127.0.0.1:8744' }, 422, /pas reconnues.*133 = 5001/]]) {
    r = await call(admin, 'POST', '/meters', { ...corps, ...plus });
    check(`${nom} : ${statut}, message clair, sans la clé`, r.status === statut && motif.test(r.body.error) && !r.text.includes(plus.password || CLE), r.text);
  }
  check('rien n\'est enregistré après un refus', (await call(admin, 'GET', '/meters')).body.length === 0);
  r = await call(admin, 'POST', '/meters', { name: 'x', phases: 1, host: '127.0.0.1:8740' });
  check('même adresse sans clé locale : refusé, rien d\'enregistré', r.status >= 400, r.text);

  r = await call(admin, 'POST', '/meters', corps);
  id = r.body?.id;
  check('ajouté, puissance et phase lues', r.status === 201 && r.body.powerKw === 1.2 && r.body.phaseCount === 1 && r.body.phases[0].v === 230.4 && r.body.online, r.text);
  check('valeurs calculées, dites telles', r.body.phases[0].kva >= 1.2 && r.body.phases[0].pf > 0.9 && r.body.extra.calculated.join() === 'kva,pf' && r.body.extra.hz === null, r.body);
  check('réponse sans la clé', sansCle(r), r.text);
  check('vue complète : liaison et identifiant', r.body.localKey === true && r.body.protocol === 'Clé locale, version 3.3' && r.body.deviceId === ID, r.body);
  r = await call(admin, 'POST', '/meters', { ...corps, site: 'principal' });
  check('second compteur du site : 409', r.status === 409, r.status);
  for (const [nom, qui, q] of [['sans session', null, ''], ['supervision avec session', admin, '?vue=supervision']]) {
    r = await call(qui, 'GET', `/meters${q}`);
    check(`${nom} : ni identifiant, ni liaison, ni adresse, ni clé`, !['deviceId', 'localKey', 'protocol', 'brand', 'host'].some((k) => k in r.body[0]) && !r.text.includes(ID) && sansIp(r) && sansCle(r), r.text);
  }
  await etat(8740, 'kw?v=3.6');
  let v = null;
  for (let i = 0; i < 60 && !(v?.powerKw === 3.6 && v.today.kwh > 0); i++) { await attendre(500); v = (await call(admin, 'GET', '/meters')).body[0]; }
  check('relevés suivants : puissance de l\'instant et énergie comptée', v.powerKw === 3.6 && v.today.kwh > 0, v);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { name: 'Arrivée', host: '127.0.0.1:8740', password: '', deviceId: ID, via: '' });
  check('réglage du nom, clé vide gardée', r.status === 200 && r.body.name === 'Arrivée' && r.body.online && sansCle(r), r.text);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { host: '127.0.0.1:8740', password: 'fedcba9876543210', deviceId: ID });
  check('nouvelle clé fausse : refusée, l\'ancienne reste', r.status === 502 && (await call(admin, 'GET', '/meters')).body[0].name === 'Arrivée', r.text);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { host: '127.0.0.1:8742', password: '', deviceId: ID2 });
  check('compteur remplacé : version retrouvée', r.status === 200 && r.body.protocol === 'Clé locale, version 3.4' && r.body.powerKw === 1.2 && r.body.deviceId === ID2, r.text);
  const avant = (await call(admin, 'GET', '/meters')).body[0].today.kwh; // énergie du premier compteur, gardée
  await etat(8742, 'kw?v=60');
  for (let i = 0; i < 40 && !(v.today.kwh > avant); i++) { await attendre(500); v = (await call(admin, 'GET', '/meters')).body[0]; }
  check('énergie envoyée par ajouts : calculée d\'après la puissance, dite telle', v.today.kwh > avant && v.today.kwh - avant < 0.5 && v.extra.calculated.includes('kwh') && v.extra.inKwh === null, [avant, v.today, v.extra]);
  await etat(8742, 'kw?v=1.2');
  r = await call(admin, 'POST', `/meters/${id}/settings`, { phases: 3 });
  check('passage en triphasé : 422', r.status === 422, r.text);

  r = await recherche;
  const lui = r.body.items?.find((x) => x.deviceId === ID);
  check('recherche : compteur entendu', r.status === 200 && lui?.address === '127.0.0.1' && lui.version === '3.3' && lui.supported, r.text);
  r = await call(admin, 'POST', '/solar', { name: 'Panneaux', phases: 1, protocol: 'cle-locale', host: '127.0.0.1:8740', deviceId: ID, password: CLE });
  solaire = r.status === 201;
  check('production solaire : même accès', r.status === 201 && r.body.powerKw === 3.6 && r.body.localKey && sansCle(r), r.text);
  r = await call(admin, 'POST', '/solar/principal/settings', { name: 'Panneaux', peakKwp: 3, host: '127.0.0.1:8740', deviceId: ID, password: '', via: '' });
  check('production solaire : réglage, clé gardée', r.status === 200 && r.body.peakKwp === 3 && r.body.online, r.text);
  r = await call(admin, 'GET', '/events?limit=200');
  check('journal : sans clé ni marque', !r.text.includes(CLE) && !/tuya/i.test(r.text), r.text.slice(0, 300));
  check('aucune commande reçue par les compteurs', (await etat(8740)).commandes === 0 && (await etat(8742)).commandes === 0);
} finally {
  if (id) check('retrait', (await call(admin, 'DELETE', `/meters/${id}`)).status === 200);
  if (solaire) await call(admin, 'DELETE', '/solar/principal');
  enfants.forEach((p) => p.kill());
}
fin();
