// Compteurs à clé locale : trames des trois versions, mauvaise clé, ancien micrologiciel, mesures reconnues ou refusées, lecture seule,
// annonce lue. Le protocole a aussi été essayé contre une bibliothèque indépendante (tinytuya) le 25 déc. 2026.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url), RACINE = fileURLToPath(new URL('../../', import.meta.url));
const { LocalKeyClient, PROFILES, findProfile, probe, pack55, pack66, unpack, ecb } = require('../../modules/energie/adapter/cle-locale.js');
const { discoverMeters, readAnnounce } = require('../../modules/recherche/adapter/decouverte-compteurs.js');
const { readStatus } = require('../../modules/energie/service/compteurs.js');
let ko = 0;
const check = (nom, cond, detail) => { if (!cond) ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
const refus = (p) => p.then((v) => ({ message: `accepté ${JSON.stringify(v)}` }), (e) => e);

// Trames
const cle = Buffer.from('0123456789abcdef'), charge = Buffer.from('{"dps":{"1":5}}');
for (const [nom, trame, k] of [['3.3', pack55(7, 10, charge), null], ['3.4', pack55(7, 10, charge, cle), cle], ['3.5', pack66(7, 10, charge, cle), cle]]) {
  const f = unpack(Buffer.concat([trame, Buffer.from('suite')]), k);
  check(`trame ${nom} : relue, avec sa taille`, f.ok && f.cmd === 10 && f.payload.equals(charge) && f.size === trame.length, f);
  check(`trame ${nom} : coupée, la suite est attendue`, unpack(trame.subarray(0, trame.length - 1), k) === null && unpack(trame.subarray(0, 9), k) === null);
  const abimee = Buffer.from(trame); abimee[24] ^= 1;
  check(`trame ${nom} : modifiée en route, refusée`, unpack(abimee, k).ok === false);
}
const longue = Buffer.from(pack55(1, 10, charge)); longue.writeUInt32BE(1e9, 12);
check('taille annoncée démesurée : refusée', (() => { try { unpack(longue); return false; } catch { return true; } })());

// Mesures
const un = (v, a, w) => { const b = Buffer.alloc(8); b.writeUInt16BE(v, 0); b.writeUIntBE(a, 2, 3); b.writeIntBE(w, 5, 3); return b.toString('base64'); };
check('un point par phase', findProfile({ 1: 12345, 6: un(2304, 5208, 1200) }) === 'phase');
const inj = PROFILES.phase.read({ 1: 1, 6: un(2300, 4000, -900) });
check('puissance réinjectée : négative', inj.w === -900 && inj.v === 230 && inj.a === 4, inj);
check('points 17 à 20', findProfile({ 17: 5, 18: 5208, 19: 12000, 20: 2304 }) === 'simple');
check('mêmes numéros, autres unités : écarté, jamais une valeur fausse', findProfile({ 17: 5, 18: 5208, 19: 120000, 20: 23040 }) === null);
check('puissance impossible pour ce courant : écarté', findProfile({ 17: 5, 18: 1000, 19: 50000, 20: 2300 }) === null);
check('sans énergie cumulée : écarté à l\'ajout', findProfile({ 6: un(2304, 5208, 1200) }) === null);
check('points quelconques, vides ou de mauvais type', [{}, { 1: 'x', 6: 'AA==' }, { 6: null }, { 20: '2300', 18: true, 19: {} }].every((d) => findProfile(d) === null));

// Valeurs calculées, sans réseau
const lire = async (dps, profile) => { const c = new LocalKeyClient({ host: '127.0.0.1', key: 'x'.repeat(16), deviceId: 'x', profile }); c.points = async () => dps; return readStatus(await c.call('Shelly.GetStatus'), 1); };
let q = await lire({ 1: 10, 6: un(2300, 2000, 400) }, 'phase');
check('230 V, 2 A, 400 W : 460 VA, 0,87', q.phases[0].kva === 0.46 && q.phases[0].pf === 0.87 && q.va > 459 && q.va < 461, q);
q = await lire({ 1: 10, 6: un(2300, 4000, -900) }, 'phase');
check('puissance réinjectée : facteur positif', q.power === -900 && q.phases[0].kva === 0.92 && q.phases[0].pf === 0.98, q);
q = await lire({ 1: 10, 6: un(2300, 0, 0) }, 'phase');
check('sans courant : 0 VA, pas de facteur de puissance', q.phases[0].kva === 0 && q.phases[0].pf === null, q);
q = await lire({ 1: 10, 6: un(2300, 1000, 240) }, 'phase');
check('jamais au-dessus de 1', q.phases[0].pf === 1 && q.phases[0].kva === 0.24, q);
q = await lire({ 1: 10, 6: un(2300, 4000, 800), 32: 5000, 50: 85 }, 'phase');
check('facteur de puissance et fréquence envoyés par le compteur : gardés, pas calculés', q.phases[0].pf === 0.85 && q.phases[0].hz === 50 && q.extra.calculated.join() === 'kva', q);
check('autres compteurs : rien de calculé', !('calculated' in readStatus({ 'em1:0': { voltage: 230, current: 5, act_power: 900 } }, 1).extra) && readStatus({ 'em1:0': { voltage: 230, current: 5, act_power: 900 } }, 1).phases[0].kva === null);

q = await lire({ 17: 100, 18: 1000, 19: 2000, 20: 2300, 21: 1, 22: 500, 23: 10000, 24: 5000, 25: 1000, 26: 0 }, 'simple');
check('points envoyés par un KE6309W, valeurs inventées : 230 V, 1 A, 200 W, énergie à calculer', q.power === 200 && q.phases[0].v === 230 && q.phases[0].a === 1 && q.phases[0].kva === 0.23 && q.total === null && q.integrate && q.extra.inKwh === null, q);

// Trace d'un essai réel : coupée d'office, une ligne par minute, ni clé ni adresse
{ const lignes = [], log = console.log, c = new LocalKeyClient({ host: '192.0.2.9', key: 'clesecrete000001', deviceId: 'identifiant00001', profile: 'phase' });
  c.points = async () => ({ 1: 10, 6: un(2300, 4000, 900) }); console.log = (l) => lignes.push(l);
  await c.call('Shelly.GetStatus'); const sans = lignes.length;
  process.env.YAX_TRACE_COMPTEUR = '1'; await c.call('Shelly.GetStatus'); await c.call('Shelly.GetStatus'); delete process.env.YAX_TRACE_COMPTEUR; console.log = log;
  check('trace : coupée d\'office, une ligne par minute, sans secret', sans === 0 && lignes.length === 1 && /modèle phase : 1 = 10/.test(lignes[0]) && !/192\.0\.2\.9|clesecrete|identifiant/.test(lignes[0]), lignes); }

// Simulateur
const enfants = [], ID = 'bfsimulateur0000000001';
const sim = (port, args, env = {}) => enfants.push(spawn(process.execPath, ['tools/mock-compteur.js', String(port), '0123456789abcdef', ...args], { cwd: RACINE, stdio: 'ignore', env: { ...process.env, ...env } }));
const etat = (port, q = 'etat') => fetch(`http://127.0.0.1:${port + 1}/sim/${q}`).then((r) => r.json());
sim(8720, ['3.3', 'phase'], { MOCK_ANNONCE: '8739' }); sim(8722, ['3.4', 'simple']); sim(8724, ['3.5', 'suite-102']); sim(8726, ['3.3', 'inconnu']); sim(8728, ['3.3', 'phase'], { MOCK_ANCIEN: '1' });
for (const port of [8720, 8722, 8724, 8726, 8728]) for (let i = 0; i < 40; i++) { if (await etat(port).then(() => true, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
try {
  await Promise.all([[8720, '3.3', 'phase'], [8722, '3.4', 'simple'], [8724, '3.5', 'suite-102'], [8728, '3.3', 'phase']].map(async ([port, version, profile]) => {
    const o = { host: `127.0.0.1:${port}`, key: '0123456789abcdef', deviceId: ID }, nom = `${version}${port === 8728 ? ' ancien' : ''}`;
    const p = await probe(o);
    check(`${nom} : version et mesures trouvées seules`, p.version === version && p.profile === profile, p);
    await etat(port, 'kw?v=2.5');
    const c = new LocalKeyClient({ ...o, ...p }), r = readStatus(await c.call('Shelly.GetStatus'), 1);
    check(`${nom} : mesure de l'instant, pas la dernière envoyée`, r.power === 2500 && r.phases[0].v === 230.4 && r.ret === null, r);
    check(`${nom} : ${profile === 'simple' ? 'énergie envoyée par ajouts : pas de cumul, à calculer' : 'énergie cumulée'}`, profile === 'simple' ? r.total === null && r.integrate : r.total >= 123450 && !r.integrate, r);
    const f = r.phases[0];
    check(`${nom} : puissance apparente et facteur de puissance calculés, dits tels`, Math.abs(f.kva - Math.max(2.5, f.v * f.a / 1000)) <= 0.01 && f.pf > 0.9 && f.pf <= 1 && r.extra.totalKva === f.kva && r.extra.calculated.join() === (profile === 'simple' ? 'kva,pf,kwh' : 'kva,pf'), r);
    check(`${nom} : fréquence seulement si le compteur l'envoie`, f.hz === (profile === 'suite-102' ? 50.01 : null), r);
    check(`${nom} : aucune mesure triphasée inventée`, readStatus(await c.call('Shelly.GetStatus'), 3) === null);
    const non = await refus(c.call('Switch.Set', { id: 0, on: false }));
    check(`${nom} : aucune commande`, /seulement/.test(non.message) && (await etat(port)).commandes === 0, non.message);
    const avant = (await etat(port)).connexions, e = await refus(probe({ ...o, key: 'fedcba9876543210', version }));
    check(`${nom} : mauvaise clé, un seul essai, refus reconnu`, e.auth === true && /Clé locale refusée/.test(e.message) && (await etat(port)).connexions === avant + 1, e.message);
  }));
  let e = await refus(probe({ host: '127.0.0.1:8720', key: '0123456789abcdef', deviceId: 'autre0000000000000001', version: '3.3' }));
  check('autre identifiant : refusé', e.auth === true, e.message);
  e = await refus(probe({ host: '127.0.0.1:8726', key: '0123456789abcdef', deviceId: ID }));
  check('mesures inconnues : dites, avec les points reçus', e.unknown === true && /133 = 5001/.test(e.message), e.message);
  e = await refus(probe({ host: '127.0.0.1:8799', key: '0123456789abcdef', deviceId: ID }));
  check('adresse muette : pas prise pour un refus de clé', !e.auth && /connexion refusée/.test(e.message), e.message);
  const c = new LocalKeyClient({ host: '127.0.0.1:8720', key: '0123456789abcdef', deviceId: ID, version: '3.3', profile: 'phase' });
  await c.call('Shelly.GetStatus'); enfants[0].kill(); await new Promise((r) => enfants[0].once('exit', r));
  e = await refus(c.call('Shelly.GetStatus'));
  check('compteur éteint ensuite : injoignable, sans pause de 5 min', !e.auth, e.message);

  sim(8720, ['3.3', 'phase']); // le même, associé de nouveau : sa clé n'est plus celle de la plateforme
  c.key = Buffer.from('fedcba9876543210');
  for (let i = 0; i < 40; i++) { if (await etat(8720).then(() => true, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
  const suite = []; for (let i = 0; i < 3; i++) suite.push((await refus(c.call('Shelly.GetStatus'))).auth === true);
  check('clé changée en service : dite au troisième silence', suite.join() === 'false,false,true', suite);

  // Annonces
  sim(8730, ['3.5', 'phase'], { MOCK_ANNONCE: '8738' }); sim(8732, ['3.3', 'phase'], { MOCK_ANNONCE: '8739', MOCK_IP: '10.9.9.9' });
  const r = await discoverMeters({ ports: [8738, 8739], ms: 2500 });
  check('recherche : un appareil par identifiant, adresse de l\'expéditeur', r.items.length === 1 && r.items[0].address === '127.0.0.1' && r.items[0].deviceId === ID && r.items[0].supported, r);
  const k = require('node:crypto').createHash('md5').update('yGAdlopoPVldABfn').digest(), dire = (o) => pack55(0, 0x13, Buffer.concat([Buffer.alloc(4), ecb(k, Buffer.from(JSON.stringify(o)))]));
  check('annonce d\'une version ancienne : montrée, non prise en charge', readAnnounce(dire({ gwId: ID, version: '3.1' }), '192.0.2.1').supported === false);
  check('annonces fausses ignorées', [Buffer.alloc(0), Buffer.from('bonjour tout le monde'), dire({ gwId: '<b>x</b>', version: '3.3' }), dire({ gwId: ID }), dire({ gwId: ID, version: '<i>' })].every((m) => readAnnounce(m, '192.0.2.1') === null));
} finally { enfants.forEach((p) => p.kill()); }
process.exit(ko ? 1 : 0);
