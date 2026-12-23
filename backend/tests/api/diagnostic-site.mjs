// Diagnostic à la demande : réservé aux administrateurs, lecture seule, une exécution à la fois. Avec un module, une caméra et une
// centrale simulés : appareils joignables, module en pause après un refus de mot de passe (jamais interrogé), centrale injoignable.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { B, SIM, attendre, call, check, fin, login, sansSecret } from './outils.mjs';
import { siteLimite } from '../outils/site-limite.mjs';

const P = Number(new URL(B).port) + 5310; // module, relais compteur de demandes, caméra (HTTP, RTSP), centrale
const outil = (nom, ...args) => spawn(process.execPath, [fileURLToPath(new URL(`../../tools/${nom}`, import.meta.url)), ...args.map(String)], { env: { ...process.env, MOCK_HOST: '127.0.0.1' }, stdio: 'ignore' });
const jusqua = async (f, ms = 25000) => { for (const t = Date.now(); Date.now() - t < ms; await attendre(300)) { const v = await f().catch(() => null); if (v) return v; } return null; };
const sims = [outil('mock-shelly.js', P, '', 'lampe'), outil('mock-camera.js', P + 2, P + 3, 'admin', 'demo1234', 'onvif')];
const centrale = outil('mock-alarm.js', P + 4, 'admin', 'demo1234', 0);
sims.push(centrale);
// Devant le module simulé : compte les demandes, et répond comme un module protégé par un mot de passe inconnu quand on le lui dit
let refuse = false, demandes = 0;
const relais = http.createServer((req, res) => {
  demandes += 1;
  if (refuse) { res.writeHead(401, { 'WWW-Authenticate': 'Digest qop="auth", realm="module-essai", nonce="1", algorithm=SHA-256' }); return res.end(); }
  http.get({ host: '127.0.0.1', port: P, path: req.url }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }).on('error', () => { res.writeHead(502); res.end(); });
});
await new Promise((r) => { relais.listen(P + 1, '127.0.0.1', r); });

const A = await login('admin'), G = await login('manager'), O = await login('operator');
const lancer = async (corps = {}) => call(A, 'POST', '/diagnostic', corps);
const trouver = (r, id) => r.body.checks.find((c) => c.id === id);
let module = null, camera = null, alarme = null, annexe = null, limite = null;
try {
  // ---------- Droits ----------
  for (const M of ['GET', 'POST']) {
    const corps = M === 'POST' ? {} : undefined;
    check(`${M} /diagnostic : 401 sans session, 403 pour un gestionnaire et un opérateur`, (await call(null, M, '/diagnostic', corps)).status === 401
      && (await call(G, M, '/diagnostic', corps)).status === 403 && (await call(O, M, '/diagnostic', corps)).status === 403);
  }
  check('autre origine : 403', (await call(A, 'POST', '/diagnostic', {}, { origine: 'http://ailleurs.exemple' })).status === 403);
  check('site inconnu, corps qui n\'est pas un objet : 400', (await lancer({ site: 'ailleurs' })).status === 400 && (await lancer([1])).status === 400);
  check('autre méthode : 404', (await call(A, 'DELETE', '/diagnostic')).status === 404);

  // ---------- Appareils joignables ----------
  await jusqua(async () => (await fetch(`http://127.0.0.1:${P}/shelly`)).ok && (await fetch(`http://127.0.0.1:${P + 4}/simulateur/etat`)).ok);
  let r = await call(A, 'POST', '/devices', { host: `127.0.0.1:${P + 1}`, name: 'Module essai diagnostic', type: 'light' });
  module = r.body?.id;
  check('module simulé ajouté', r.status === 201 && module, r.text);
  r = await call(A, 'POST', '/cameras', { host: `127.0.0.1:${P + 2}`, rtspPort: P + 3, username: 'admin', password: 'demo1234', name: 'Caméra essai diagnostic' });
  camera = r.body?.id;
  check('caméra simulée ajoutée', r.status === 201 && camera, r.text);
  r = await call(A, 'POST', '/alarms', { host: `127.0.0.1:${P + 4}`, username: 'admin', password: 'demo1234', name: 'Centrale essai diagnostic', code: '4821' });
  alarme = r.body?.id;
  check('centrale simulée ajoutée', r.status === 201 && alarme, r.text);
  await jusqua(async () => (await call(A, 'GET', `/alarms/${alarme}`)).body.online === true);
  const avant = (await call(A, 'GET', '/devices')).body.map((d) => `${d.id}:${d.status?.output}`).join();
  r = await lancer();
  const groupes = [...new Set(r.body.checks?.map((c) => c.group))];
  check('diagnostic : forme du contrat', r.status === 200 && r.body.at > 0 && r.body.by && r.body.site === 'principal' && r.body.checks.every((c) => Object.keys(c).join() === 'id,group,groupLabel,name,status,text,deviceId'), r.text);
  check('groupes présents, dans l\'ordre', groupes.join() === ['passerelle', 'compteurs', 'equipements', 'capteurs', 'cameras', 'alarme', 'acces'].filter((g) => groupes.includes(g)).join() && ['passerelle', 'equipements', 'cameras', 'alarme'].every((g) => groupes.includes(g)), groupes);
  check('nombres par état exacts', ['ok', 'warn', 'bad'].every((s) => r.body.counts[s] === r.body.checks.filter((c) => c.status === s).length), r.body.counts);
  check('équipement joignable, avec son signal', /^Joignable, signal -\d+ dBm/.test(trouver(r, `dev:${module}`)?.text), trouver(r, `dev:${module}`));
  check('caméra jointe sans identifiants', trouver(r, `cam:${camera}`)?.status === 'ok', trouver(r, `cam:${camera}`));
  check('centrale : partitions et zones', /^Joignable, 2 partitions, \d+ zones/.test(trouver(r, `alarm:${alarme}`)?.text), trouver(r, `alarm:${alarme}`));
  check('ni secret, ni adresse, ni marque', sansSecret(r) && !/\d{1,3}(\.\d{1,3}){3}/.test(r.text) && !/shelly|hikvision|dahua/i.test(r.text), r.text);
  check('aucun relais commandé', (await call(A, 'GET', '/devices')).body.map((d) => `${d.id}:${d.status?.output}`).join() === avant);
  const lu = await call(A, 'GET', '/diagnostic'), sup = await call(A, 'GET', '/diagnostic?vue=supervision');
  check('dernier résultat gardé', lu.status === 200 && lu.text === r.text, lu.text);
  check('vue de la supervision : sans auteur', sup.status === 200 && !('by' in sup.body) && sup.body.at === r.body.at, sup.text);
  const ligne = (await call(A, 'GET', '/events?limit=30')).body.find((e) => e.text === 'Diagnostic de la plateforme');
  check('journal : genre privé, auteur, nombres', ligne?.kind === 'admin' && ligne.by && /\d+ contrôles : /.test(ligne.detail), ligne);

  // ---------- Une seule exécution à la fois ----------
  await fetch(`${SIM.lampe}/sim/slow?ms=2500`);
  const premier = lancer();
  await attendre(400);
  const second = await lancer();
  check('deuxième demande pendant la première : 409', second.status === 409 && /déjà en cours/.test(second.body.error), second.text);
  check('la première se termine', (await premier).status === 200);
  await fetch(`${SIM.lampe}/sim/slow?ms=0`);

  // ---------- Module en pause après un refus, centrale injoignable ----------
  refuse = true;
  await jusqua(async () => (await call(A, 'GET', `/devices/${module}`)).body.online === false);
  centrale.kill();
  await jusqua(async () => (await call(A, 'GET', `/alarms/${alarme}`)).body.online === false, 40000);
  demandes = 0;
  r = await lancer();
  check('module en pause après un refus : dit tel, en défaut', trouver(r, `dev:${module}`)?.status === 'bad' && /^En pause après un refus, non interrogé/.test(trouver(r, `dev:${module}`).text), trouver(r, `dev:${module}`));
  check('aucune demande envoyée à ce module', demandes === 0, `${demandes} demande(s)`);
  check('centrale injoignable : en défaut, sans adresse', trouver(r, `alarm:${alarme}`)?.status === 'bad' && /^Injoignable : /.test(trouver(r, `alarm:${alarme}`).text) && !/127\.0\.0\.1/.test(r.text), trouver(r, `alarm:${alarme}`));

  // ---------- Plusieurs sites ----------
  r = await call(A, 'POST', '/local-sites', { name: 'Annexe diagnostic', hours: 'same' });
  annexe = r.body?.sites?.find((s) => s.name === 'Annexe diagnostic')?.id || r.body?.id;
  r = await lancer({ site: annexe });
  check('un site sans appareil : la passerelle seule', r.status === 200 && r.body.site === annexe && r.body.checks.every((c) => c.group === 'passerelle'), r.text);
  r = await lancer({ site: 'principal' });
  check('premier site : ses appareils', r.body.site === 'principal' && trouver(r, 'dev:lampe-hall')?.status === 'ok', r.text);
  r = await lancer();
  check('sans site, avec plusieurs sites : toute la passerelle', r.body.site === null && trouver(r, `dev:${module}`), r.text);
  limite = await siteLimite(A, {});
  check('compte limité par site : 403', (await call(limite.cookie, 'POST', '/diagnostic', {})).status === 403 && (await call(limite.cookie, 'GET', '/diagnostic')).status === 403);
} finally {
  await fetch(`${SIM.lampe}/sim/slow?ms=0`).catch(() => {});
  if (limite) await limite.retirer();
  if (annexe) await call(A, 'DELETE', `/local-sites/${annexe}`);
  if (module) await call(A, 'DELETE', `/devices/${module}`);
  if (camera) await call(A, 'DELETE', `/cameras/${camera}`);
  if (alarme) await call(A, 'DELETE', `/alarms/${alarme}`, { code: '4821' });
  for (const s of sims) s.kill();
  relais.closeAllConnections(); relais.close();
}
const reste = (await call(A, 'GET', '/config')).body, eq = (await call(A, 'GET', '/devices')).body, al = (await call(A, 'GET', '/alarms')).body;
check('banc remis en l\'état', !eq.some((d) => d.id === module) && !JSON.stringify(al).includes('Centrale essai') && !JSON.stringify(reste).includes('Annexe diagnostic'));
fin();
