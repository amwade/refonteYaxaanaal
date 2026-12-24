// Production solaire : une source par site, droits, mesure exigée, jamais comptée comme une consommation, autoconsommation, réglages, comptes
// limités par site, alerte, liaison par Internet, retrait.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { B, login, call, check, sansSecret, sansIp, fin } from './outils.mjs';
import { simuler, arreterTout, jusqua, adresse } from '../outils/simulateurs.mjs';

const dossier = mkdtempSync(join(tmpdir(), 'yax-solaire-'));
const admin = await login('admin'), gest = await login('manager');
const T = { username: `solaire.${Math.random().toString(36).slice(2, 8)}`, name: 'Compte limité', password: 'motdepasse-limite-1' };
const vu = async (site = 'principal', qui = admin) => (await call(qui, 'GET', `/solar?site=${site}`)).body;
let compteur = null, siteB = null;
try {
  const pv = await simuler(8410, 'em1', { MOCK_KW: '2.4' }), reseau = await simuler(8411, 'em1', { MOCK_KW: '-0.5' });
  const pm = await simuler(8412, 'pm', { MOCK_KW: '0.8' }); await simuler(8413, 'relais');
  let r = await call(null, 'GET', '/solar');
  check('sans source : { configured: false }', r.status === 200 && r.text === '{"configured":false}', r.text);
  const corps = { site: 'principal', name: 'Panneaux du toit', host: adresse(8410), phases: 1, peakKwp: 3 };
  r = await call(null, 'POST', '/solar', corps);
  check('sans session : 401', r.status === 401, r.status);
  r = await call(gest, 'POST', '/solar', corps);
  check('gestionnaire : 403', r.status === 403, r.status);
  r = await call(admin, 'POST', '/solar', corps, { origine: 'http://ailleurs.exemple' });
  check('autre origine : 403', r.status === 403, r.status);
  for (const [nom, plus] of [['phases absentes', { phases: undefined }], ['phases invalides', { phases: 2 }], ['puissance crête invalide', { peakKwp: -2 }], ['site inconnu', { site: 'nulle-part' }], ['adresse absente', { host: '' }]]) {
    r = await call(admin, 'POST', '/solar', { ...corps, ...plus });
    check(`${nom} : 400`, r.status === 400, r.text);
  }
  r = await call(admin, 'POST', '/solar', { ...corps, host: adresse(8413) });
  check('module sans mesure : 422', r.status === 422, r.text);
  r = await call(admin, 'POST', '/solar', { ...corps, host: adresse(8449) });
  check('module injoignable : 502', r.status === 502, r.text);
  check('rien n\'est enregistré après un refus', (await vu()).configured === false);
  r = await call(null, 'GET', '/solar?site=nulle-part');
  check('lecture d\'un site inconnu : 400', r.status === 400, r.status);
  r = await call(admin, 'POST', '/solar/principal/settings', { name: 'x' });
  check('réglage sans source : 404', r.status === 404, r.text);

  const equip = (await call(admin, 'GET', '/devices')).body.length, jour = (await call(admin, 'GET', '/energy/today')).body.wh;
  r = await call(admin, 'POST', '/solar', corps);
  const id = r.body?.id;
  check('source ajoutée', r.status === 201 && r.body.configured && r.body.powerKw === 2.4 && r.body.peakKwp === 3 && r.body.phaseCount === 1 && r.body.battery === null && sansSecret(r), r.text);
  check('vue complète : marque, modèle, liaison', r.body.brand === 'Shelly' && r.body.modelLabel === 'Pro EM' && r.body.protocol === 'HTTP' && r.body.host === adresse(8410), r.text);
  r = await call(null, 'GET', '/solar');
  check('vue réduite : ni adresse, ni marque, ni erreur', r.body.powerKw === 2.4 && !['host', 'via', 'boxName', 'internet', 'lastError', 'brand', 'modelLabel', 'protocol'].some((k) => k in r.body) && sansIp(r) && !/shelly/i.test(r.text), r.text);
  check('réinjection non mesurée : null', r.body.selfUse === null && r.body.injectedKwh === null, r.text);
  r = await call(admin, 'POST', '/solar', { ...corps, host: adresse(8412) });
  check('une seule source par site : 409', r.status === 409, r.text);
  r = await call(admin, 'POST', '/meters', { host: adresse(8410), phases: 1 });
  check('module solaire refusé comme compteur général : 409', r.status === 409, r.text);

  // Production du jour, jamais une consommation
  await pv.sim('meter?addKwh=5');
  let v = await jusqua(async () => { const x = await vu(); return x.todayKwh >= 5 ? x : null; }, 8000);
  check('production du jour et du mois', v && v.todayKwh < 5.2 && v.monthKwh >= 5, v);
  check('jamais un équipement ni une consommation', (await call(admin, 'GET', '/devices')).body.length === equip && (await call(admin, 'GET', '/energy/today')).body.wh - jour < 1000 && (await call(admin, 'GET', '/meters')).body.length === 0);

  // Autoconsommation avec un compteur général qui mesure la réinjection
  r = await call(admin, 'POST', '/meters', { host: adresse(8411), phases: 1, name: 'Compteur essai' });
  compteur = r.body?.id;
  check('réinjection : puissance négative au compteur général', r.status === 201 && r.body.powerKw === -0.5, r.text);
  await reseau.sim('meter?addRetKwh=1');
  v = await jusqua(async () => { const x = await vu(); return x.injectedKwh >= 1 ? x : null; }, 8000);
  check('énergie réinjectée et autoconsommation', v && v.injectedKwh < 1.1 && Math.abs(v.selfUse.kwh - (v.todayKwh - v.injectedKwh)) < 0.03 && v.selfUse.pct > 70 && v.selfUse.pct < 85, v);

  // Réglages
  r = await call(gest, 'POST', '/solar/principal/settings', { name: 'x' });
  check('réglages, gestionnaire : 403', r.status === 403, r.status);
  r = await call(admin, 'POST', '/solar/nulle-part/settings', { name: 'x' });
  check('réglages, site inconnu : 404', r.status === 404, r.status);
  r = await call(admin, 'POST', '/solar/principal/settings', { name: 'Toit', peakKwp: '4,5' });
  check('nom et puissance crête', r.status === 200 && r.body.name === 'Toit' && r.body.peakKwp === 4.5, r.text);
  r = await call(admin, 'POST', '/solar/principal/settings', { peakKwp: '' });
  check('puissance crête retirée', r.status === 200 && r.body.peakKwp === null, r.text);
  r = await call(admin, 'POST', '/solar/principal/settings', { phases: 3, name: 'Autre' });
  check('triphasé impossible : 422, rien n\'est changé', r.status === 422 && (await vu()).name === 'Toit' && (await vu()).phaseCount === 1, r.text);
  r = await call(admin, 'POST', '/solar/principal/settings', { host: adresse(8411) });
  check('adresse du compteur général : 409', r.status === 409, r.text);
  r = await call(admin, 'POST', '/solar/principal/settings', { host: adresse(8412) });
  check('nouvelle adresse', r.status === 200 && r.body.powerKw === 0.8 && r.body.modelLabel === 'PM Mini Gen3', r.text);
  r = await call(admin, 'POST', '/devices', { host: adresse(8412), name: 'x', type: 'other' });
  check('module solaire refusé comme équipement : 409', r.status === 409 && /compteur/.test(r.body.error), r.text);

  // Sites et comptes limités
  siteB = (await call(admin, 'POST', '/local-sites', { name: 'Annexe solaire', hours: 'same' })).body.added;
  check('second site : pas de source', (await vu(siteB)).configured === false);
  await call(admin, 'POST', '/auth/accounts', { ...T, role: 'manager' });
  await call(admin, 'POST', `/auth/accounts/${T.username}/sites`, { sites: [`local:${siteB}`] });
  const L = (await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B }, body: JSON.stringify({ username: T.username, password: T.password }) })).headers.get('set-cookie')?.split(';')[0];
  r = await call(L, 'GET', '/solar');
  check('compte limité : son site d\'office', r.status === 200 && r.body.configured === false, r.text);
  r = await call(L, 'GET', '/solar?site=principal');
  check('compte limité : autre site refusé (403)', r.status === 403, r.status);
  r = await call(L, 'POST', `/solar/${siteB}/settings`, { name: 'x' });
  check('compte limité : aucune écriture (403)', r.status === 403, r.status);
  r = await call(admin, 'POST', `/local-sites/${siteB}/attach`, { ids: [id] });
  check('rattachée au second site', r.status === 200 && (await vu(siteB)).configured && !(await vu()).configured, r.text);
  r = await call(L, 'GET', '/solar');
  check('compte limité : voit la source de son site', r.body.configured === true, r.text);
  r = await call(admin, 'DELETE', `/local-sites/${siteB}`);
  check('site non vide : retrait refusé (409)', r.status === 409, r.text);

  // Alerte
  await pm.arreter();
  const a = await jusqua(async () => (await call(admin, 'GET', '/alerts')).body.find((x) => x.deviceId === id), 15000);
  check('module éteint : alerte « injoignable »', /Toit injoignable/.test(a?.title || '') && a.siteId === siteB, a);
  r = await call(null, 'GET', `/solar?site=${siteB}`);
  check('hors ligne : pas de puissance, production gardée', r.body.state === 'offline' && r.body.powerKw === null && r.body.todayKwh >= 5 && sansIp(r), r.text);

  r = await call(gest, 'DELETE', `/solar/${siteB}`);
  check('retrait, gestionnaire : 403', r.status === 403, r.status);
  r = await call(admin, 'DELETE', `/solar/${siteB}`);
  check('retrait', r.status === 200 && (await vu(siteB)).configured === false, r.text);
  r = await call(admin, 'DELETE', `/solar/${siteB}`);
  check('déjà retirée : 404', r.status === 404, r.status);

  // Par Internet
  r = await call(admin, 'POST', '/solar', { site: siteB, internet: true, phases: 1 });
  check('par Internet : adresse de raccordement, en attente', r.status === 201 && /^wss:/.test(r.body.linkUrl) && r.body.linkCode && r.body.state === 'waiting' && r.body.name === 'Production solaire' && r.body.internet === true && r.body.host === null, r.text);
  const ca = join(dossier, 'ca.crt');
  writeFileSync(ca, Buffer.from(await (await fetch(`${B}/certificat/yaxaanaal-autorite.crt`)).arrayBuffer()));
  await simuler(8414, 'em1', { MOCK_LIEN: r.body.linkUrl, MOCK_LIEN_CA: ca, MOCK_KW: '1.1' });
  v = await jusqua(async () => { const x = await vu(siteB); return x.powerKw === 1.1 && x.modelLabel ? x : null; });
  check('raccordée : puissance lue, liaison nommée', v?.protocol === 'WebSocket par Internet', v);
  r = await call(admin, 'GET', `/solar?site=${siteB}`);
  check('l\'adresse de raccordement n\'est plus rendue', !/wss:/.test(r.text) && sansSecret(r), r.text);
  r = await call(admin, 'POST', `/solar/${siteB}/settings`, { host: adresse(8410) });
  check('adresse d\'une source par Internet : 409', r.status === 409, r.text);
} finally {
  for (const s of ['principal', siteB].filter(Boolean)) await call(admin, 'DELETE', `/solar/${s}`);
  if (compteur) await call(admin, 'DELETE', `/meters/${compteur}`);
  await call(admin, 'DELETE', `/auth/accounts/${T.username}`);
  if (siteB) check('site d\'essai retiré', (await call(admin, 'DELETE', `/local-sites/${siteB}`)).status === 200);
  await arreterTout();
  rmSync(dossier, { recursive: true, force: true });
}
fin();
