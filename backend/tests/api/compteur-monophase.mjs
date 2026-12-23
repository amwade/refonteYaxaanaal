// Compteur monophasé : choix à l'ajout, mesure exigée (422), changement ensuite, marque et liaison en vue complète seulement, liaison par
// Internet, abonnement, délestage, facture et rapports.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { B, login, call, check, sansSecret, sansIp, fin } from './outils.mjs';
import { simuler, arreterTout, jusqua, adresse } from '../outils/simulateurs.mjs';

const dossier = mkdtempSync(join(tmpdir(), 'yax-mono-'));
const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
const ids = [];
const liste = async (qui = admin) => (await call(qui, 'GET', '/meters'));
const vu = async (id) => (await liste()).body.find((m) => m.id === id);
try {
  const em1 = await simuler(8410, 'em1', { MOCK_KW: '2.4' }), pm = await simuler(8411, 'pm', { MOCK_KW: '1.5' });
  await simuler(8412, '3em', { MOCK_KW: '9' }); await simuler(8413, 'relais');
  const corps = { name: 'Compteur essai', host: adresse(8410), phases: 1 };
  let r = await call(null, 'POST', '/meters', corps);
  check('sans session : 401', r.status === 401, r.status);
  r = await call(gest, 'POST', '/meters', corps);
  check('gestionnaire : 403', r.status === 403, r.status);
  r = await call(admin, 'POST', '/meters', corps, { origine: 'http://ailleurs.exemple' });
  check('autre origine : 403', r.status === 403, r.status);
  for (const phases of [2, null, 'x', true]) {
    r = await call(admin, 'POST', '/meters', { ...corps, phases });
    check(`phases ${JSON.stringify(phases)} : 400`, r.status === 400 && /phases/.test(r.body.error), r.text);
  }
  r = await call(admin, 'POST', '/meters', { host: adresse(8410) });
  check('sans choix, un module monophasé est refusé (422), jamais basculé d\'office', r.status === 422 && /triphasé/.test(r.body.error), r.text);
  r = await call(admin, 'POST', '/meters', { host: adresse(8413), phases: 1 });
  check('relais sans mesure : 422', r.status === 422 && /monophasé/.test(r.body.error), r.text);
  check('rien n\'est enregistré après un refus', (await liste()).body.length === 0);

  r = await call(admin, 'POST', '/meters', corps);
  const id = r.body?.id; ids.push(id);
  check('compteur monophasé ajouté', r.status === 201 && r.body.phaseCount === 1 && r.body.phases.length === 1 && r.body.powerKw === 2.4 && sansSecret(r), r.text);
  check('déséquilibre et neutre absents', r.body.extra?.imbalancePct === null && r.body.extra.neutralA === null, r.body.extra);
  check('vue complète : marque, modèle, liaison', r.body.brand === 'Shelly' && r.body.modelLabel === 'Pro EM' && r.body.protocol === 'HTTP', r.body);
  r = await call(null, 'GET', '/meters');
  check('vue réduite : phases, sans marque, modèle, liaison ni adresse', r.body[0].phaseCount === 1 && !['brand', 'modelLabel', 'protocol', 'host', 'via'].some((k) => k in r.body[0]) && !/shelly/i.test(r.text) && sansIp(r), r.text);
  r = await call(admin, 'GET', '/meters?vue=supervision');
  check('supervision avec session : réduite aussi', !('brand' in r.body[0]), r.text);

  r = await call(gest, 'POST', `/meters/${id}/settings`, { phases: 3 });
  check('gestionnaire : réglage refusé (403)', r.status === 403, r.status);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { phases: 2 });
  check('réglage invalide : 400', r.status === 400, r.text);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { phases: 3, name: 'Autre nom' });
  let v = await vu(id);
  check('passage en triphasé impossible : 422, rien n\'est changé', r.status === 422 && v.phaseCount === 1 && v.name === 'Compteur essai' && v.online, v);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { host: adresse(8412) });
  check('module triphasé en monophasé : première phase, total du module', r.status === 200 && r.body.phaseCount === 1 && r.body.phases.length === 1 && r.body.powerKw === 9 && r.body.modelLabel === 'Pro 3EM', r.text);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { phases: 3 });
  check('puis choix triphasé', r.status === 200 && r.body.phaseCount === 3 && r.body.phases.length === 3 && r.body.extra.neutralA > 0, r.text);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { phases: 1, host: adresse(8411) });
  check('module de mesure simple (pm1), les deux réglages à la fois', r.status === 200 && r.body.phaseCount === 1 && r.body.powerKw === 1.5 && r.body.modelLabel === 'PM Mini Gen3', r.text);
  r = await call(admin, 'POST', `/meters/${id}/settings`, { host: adresse(8410) });
  check('retour au compteur monophasé', r.status === 200 && r.body.powerKw === 2.4, r.text);

  // Énergie : d'après le compteur cumulé du module
  const avant = (await vu(id)).today.kwh;
  await em1.sim('meter?addKwh=3');
  v = await jusqua(async () => { const x = await vu(id); return x.today.kwh >= avant + 3 ? x : null; }, 8000);
  check('énergie du jour d\'après em1data', v && v.today.kwh < avant + 3.2, v?.today);

  // Abonnement, alerte, délestage, facture, rapports : comme en triphasé
  r = await call(gest, 'POST', `/meters/${id}/contract`, { subscribedKw: 2, peakPrice: 200, offPrice: 100 });
  // Moyenne d'une minute : elle contient encore les puissances des modules essayés juste avant
  check('abonnement : part de la souscription', r.status === 200 && r.body.contract.subscribedKw === 2 && r.body.pct > 100, r.text);
  const a = (await call(admin, 'GET', '/alerts')).body.filter((x) => x.deviceId === id);
  check('alerte de dépassement', a[0]?.level === 'critical' && /dépassée/.test(a[0].title), a);
  r = await call(gest, 'GET', `/meters/${id}/shed`);
  check('délestage disponible', r.status === 200 && r.body.mode === 'sim', r.text);
  r = await call(gest, 'POST', `/meters/${id}/invoices`, { from: '2026-01-01', to: '2026-01-31', kwh: 100, total: 15000 });
  check('facture acceptée', r.status === 201, r.text);
  for (const f of ['report.pdf', 'report.xlsx', 'export.csv']) {
    const x = await fetch(`${B}/api/meters/${id}/${f}`, { headers: { Cookie: gest } });
    check(`${f} servi`, x.status === 200 && (await x.arrayBuffer()).byteLength > 100, x.status);
  }
  r = await call(oper, 'GET', `/meters/${id}/shed`);
  check('opérateur : 403', r.status === 403, r.status);
  r = await call(admin, 'GET', '/events');
  check('journal : monophasé noté', r.body.some((e) => e.deviceId === id && /monophasé/.test(e.detail || '')), r.body.filter((e) => e.deviceId === id));

  await pm.arreter();
  r = await call(admin, 'POST', `/meters/${id}/settings`, { host: adresse(8411) });
  check('module injoignable : 502, rien n\'est changé', r.status === 502 && (await vu(id)).powerKw === 2.4, r.text);
  r = await call(admin, 'DELETE', `/meters/${id}`);
  check('retrait', r.status === 200 && (await liste()).body.length === 0, r.text);

  // Par Internet : le choix est gardé avant le raccordement
  r = await call(admin, 'POST', '/meters', { internet: true, name: 'Compteur distant', phases: 1 });
  const id2 = r.body?.id; ids.push(id2);
  check('par Internet : en attente, monophasé, modèle inconnu', r.status === 201 && r.body.state === 'waiting' && r.body.phaseCount === 1 && r.body.modelLabel === null && r.body.protocol === 'WebSocket par Internet', r.text);
  const url = r.body.linkUrl, ca = join(dossier, 'ca.crt');
  writeFileSync(ca, Buffer.from(await (await fetch(`${B}/certificat/yaxaanaal-autorite.crt`)).arrayBuffer()));
  r = await call(admin, 'POST', `/meters/${id2}/settings`, { phases: 3 });
  check('en attente : nombre de phases modifiable', r.status === 200 && r.body.phaseCount === 3, r.text);
  await call(admin, 'POST', `/meters/${id2}/settings`, { phases: 1 });
  await simuler(8414, 'em1', { MOCK_LIEN: url, MOCK_LIEN_CA: ca, MOCK_KW: '3.3' });
  v = await jusqua(async () => { const x = await vu(id2); return x.powerKw === 3.3 && x.modelLabel ? x : null; });
  check('raccordé : puissance et modèle lus', v?.modelLabel === 'Pro EM' && v.phases.length === 1, v);
  r = await call(admin, 'POST', `/meters/${id2}/settings`, { phases: 3 });
  check('raccordé : mesure absente refusée (422)', r.status === 422 && (await vu(id2)).phaseCount === 1, r.text);
} finally {
  for (const id of ids) if (id) await call(admin, 'DELETE', `/meters/${id}`).catch(() => {});
  await arreterTout();
  rmSync(dossier, { recursive: true, force: true });
}
check('banc remis en l\'état', (await liste()).body.length === 0);
fin();
