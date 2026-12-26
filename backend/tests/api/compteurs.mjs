// Compteur général : ajout sur le réseau et par Internet, rôles, abonnement, alertes, supervision sans adresse, retrait.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SIM, B, login, call, check, attendre, sansSecret, sansIp, fin } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const dossier = mkdtempSync(join(tmpdir(), 'yax-compteur-'));
const enfants = [];
const sim = (port, env = {}) => { const p = spawn(process.execPath, ['tools/mock-shelly.js', String(port), '', '3em'], { cwd: RACINE, env: { ...process.env, ...env }, stdio: 'ignore' }); enfants.push(p); return p; };
const arreter = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill(); });
async function jusqua(fn, ms = 15000) {
  const fin_ = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > fin_) return null; await attendre(300); }
}

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
const ids = [];
const alertes = async () => (await call(admin, 'GET', '/alerts')).body.filter((a) => ids.includes(a.deviceId));
try {
  sim(8294);
  await attendre(800);
  const body = { name: 'Compteur essai', host: '127.0.0.1:8294' };
  let r = await call(null, 'POST', '/meters', body);
  check('sans session : ajout refusé (401)', r.status === 401, r.status);
  r = await call(gest, 'POST', '/meters', body);
  check('gestionnaire : ajout refusé (403)', r.status === 403, r.status);
  r = await call(admin, 'POST', '/meters', body, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);
  r = await call(admin, 'POST', '/meters', { name: 'x' });
  check('adresse requise (400)', r.status === 400, r.text);
  r = await call(admin, 'POST', '/meters', { host: SIM.lampe.replace('http://', '') });
  check('module d\'un équipement refusé (409)', r.status === 409, r.text);

  r = await call(admin, 'POST', '/meters', body);
  const id = r.body?.id; ids.push(id);
  check('compteur ajouté, puissance lue', r.status === 201 && r.body.powerKw === 30 && r.body.phases.length === 3, r.text);
  check('réponse sans mot de passe', sansSecret(r), r.text);
  const f0 = r.body.phases[0], ex = r.body.extra;
  check('par phase : kVA, facteur de puissance, fréquence', f0.kva > 0 && f0.pf === 0.92 && f0.hz === 50.01, f0);
  check('neutre, fréquence, kVA total, énergies, déséquilibre', ex && ex.neutralA > 0 && ex.hz === 50.01 && ex.totalKva > 30 && ex.inKwh != null && ex.outKwh === 0 && ex.imbalancePct >= 1 && ex.imbalancePct <= 10, ex);
  let v = (await call(admin, 'GET', '/meters')).body.find((x) => x.id === id);
  check('vue : maximum des 7 jours, tension et facteur de puissance minimaux, seuils non réglés = null', v.week && v.extra.vMin === 228.4 && v.extra.pfMin === 0.92 && v.extra.pfLow === null && v.extra.imbalanceHigh === null, v);
  r = await call(admin, 'POST', `/meters/${id}/contract`, { pfMin: 0.95, imbalanceMaxPct: 5 });
  check('seuils réglés : facteur de puissance et déséquilibre', r.status === 200 && r.body.contract.pfMin === 0.95 && r.body.contract.imbalanceMaxPct === 5, r.text);
  v = (await call(admin, 'GET', '/meters')).body.find((x) => x.id === id);
  check('facteur faible et déséquilibre élevé signalés', v.extra.pfLow === true && v.extra.imbalanceHigh === true, v.extra);
  r = await call(admin, 'POST', `/meters/${id}/contract`, { pfMin: 0.2 });
  check('facteur de puissance minimal hors plage : 400', r.status === 400, r.text);
  r = await call(admin, 'POST', `/meters/${id}/contract`, { pfMin: null, imbalanceMaxPct: null });
  check('seuils retirés', r.status === 200 && r.body.contract.pfMin === null, r.text);
  r = await call(null, 'GET', `/meters/${id}/curve?hours=24&vue=supervision`);
  check('courbe : lecture libre, points par tranche de 10 min', r.status === 200 && r.body.hours === 24 && Array.isArray(r.body.points) && sansIp(r) && sansSecret(r), r.text.slice(0, 200));
  check('courbe : chaque point a son détail par phase, ou null', r.body.points.length > 0 && r.body.points.every((x) => x.phases === null || (x.phases.length === 3 && ['kw', 'v', 'a'].every((k) => k in x.phases[0]))), r.body.points.at(-1));
  r = await call(null, 'GET', `/meters/${id}/profile?days=30`);
  check('profil par heure : 24 heures', r.status === 200 && r.body.hours.length === 24, r.text.slice(0, 200));
  r = await call(null, 'GET', `/meters/${id}/export.csv`);
  check('CSV sans session : 401', r.status === 401, r.status);
  r = await call(oper, 'GET', `/meters/${id}/export.csv`);
  check('CSV opérateur : 403', r.status === 403, r.status);
  r = await call(gest, 'GET', `/meters/${id}/export.csv?from=${Date.now() - 86400000}&to=${Date.now()}`);
  check('CSV gestionnaire : en-tête français et séparateur « ; »', r.status === 200 && /Début de la tranche;Puissance moyenne \(kW\)/.test(r.text) && r.text.includes(';Puissance L1 (kW);Tension L1 (V);Courant L1 (A);Puissance L2 (kW)'), r.text.slice(0, 120));
  r = await call(gest, 'GET', `/meters/${id}/export.csv?from=0&to=${Date.now()}`);
  check('CSV : période de plus de 400 jours refusée', r.status === 400, r.status);
  // Données au pas demandé. Un banc neuf n'a pas encore de tranche fermée : fichier, ou refus qui dit pourquoi
  const periode = `from=${Date.now() - 86400000}&to=${Date.now()}`, servi = (x) => x.status === 200 || (x.status === 409 && /mesure/.test(x.body?.error || ''));
  for (const [nom, sess, attendu] of [['sans session', null, 401], ['opérateur', oper, 403]]) { r = await call(sess, 'GET', `/meters/${id}/export.xlsx?${periode}&step=15`); check(`Excel des données ${nom} : ${attendu}`, r.status === attendu, r.status); }
  for (const pas of ['5', '15', '60', '1d', '120', '3d']) { r = await call(gest, 'GET', `/meters/${id}/export.csv?${periode}&step=${pas}`); check(`CSV au pas « ${pas} » : accepté`, servi(r), r.text.slice(0, 160)); }
  for (const pas of ['7', '2000', '40d', 'abc']) { r = await call(gest, 'GET', `/meters/${id}/export.csv?${periode}&step=${pas}`); check(`pas « ${pas} » refusé (400)`, r.status === 400 && /multiple de 5 minutes/.test(r.body.error), r.text.slice(0, 160)); }
  r = await call(gest, 'GET', `/meters/${id}/export.xlsx?${periode}&step=60`);
  check('Excel des données : accepté', servi(r), r.status);
  r = await call(gest, 'GET', `/meters/${id}/report.xlsx?step=15`);
  check('classeur du mois avec sa feuille au pas demandé', r.status === 200 && r.text.startsWith('PK') && r.text.includes('xl/worksheets/sheet5.xml'), r.status);
  r = await call(gest, 'GET', '/meters');
  check('gestionnaire : depuis quand les mesures existent', r.body.every((x) => 'since' in x && 'fineSince' in x), r.text.slice(0, 200));
  r = await call(null, 'GET', '/meters');
  check('supervision : sans ces dates', r.body.every((x) => !('since' in x) && !('fineSince' in x)), r.text.slice(0, 200));
  r = await call(admin, 'POST', '/meters', { host: '127.0.0.1:8295' });
  check('un seul compteur général par site (409)', r.status === 409 && /déjà un compteur/.test(r.body.error), r.text);
  r = await call(admin, 'POST', '/devices', { host: '127.0.0.1:8294', name: 'x', type: 'other' });
  check('pas ajoutable comme équipement, avec la marche à suivre', r.status === 422 && /Compteur général/.test(r.body.error), r.text);
  r = await call(admin, 'GET', '/devices');
  check('le compteur n\'est pas un équipement', !r.body.some((d) => d.name === 'Compteur essai'));

  r = await call(oper, 'POST', `/meters/${id}/contract`, { subscribedKw: 25 });
  check('opérateur : abonnement refusé (403)', r.status === 403, r.status);
  r = await call(gest, 'POST', `/meters/${id}/contract`, { subscribedKw: -1 });
  check('valeur invalide (400)', r.status === 400, r.text);
  r = await call(gest, 'POST', `/meters/${id}/contract`, { subscribedKw: 25, peakPrice: 184.65, offPrice: 111.91, fixedPerKw: 4000 });
  check('gestionnaire : abonnement enregistré', r.status === 200 && r.body.contract.subscribedKw === 25 && r.body.pct === 120, r.text);
  let a = await alertes();
  check('dépassement : alerte rouge', a[0]?.level === 'critical' && /dépassée/.test(a[0].title), a);
  await call(gest, 'POST', `/meters/${id}/contract`, { subscribedKw: 32 });
  r = await call(admin, 'GET', '/meters');
  check('mois : prime fixe d\'après la souscription', r.body[0].month.fixedCost === 128000 && r.body[0].month.cost >= 128000, r.body[0].month);
  await call(gest, 'POST', `/meters/${id}/contract`, { subscribedKw: 200 });
  check('loin du seuil : plus d\'alerte', (await alertes()).length === 0);

  r = await call(null, 'GET', '/meters?vue=supervision');
  check('supervision : valeurs sans adresse ni boîtier', r.status === 200 && r.body[0].powerKw === 30 && !('host' in r.body[0]) && sansIp(r) && sansSecret(r), r.text);

  await arreter(enfants[0]);
  a = await jusqua(async () => { const x = await alertes(); return x.length ? x : null; });
  check('module éteint : alerte « injoignable »', a?.[0]?.title === 'Compteur essai injoignable', a);
  r = await call(null, 'GET', '/meters');
  check('supervision : hors ligne, sans détail d\'erreur', r.body[0].state === 'offline' && r.body[0].powerKw === null && r.body[0].lastError === null && sansIp(r), r.text);

  r = await call(gest, 'DELETE', `/meters/${id}`);
  check('gestionnaire : retrait refusé (403)', r.status === 403, r.status);
  r = await call(admin, 'DELETE', `/meters/${id}`);
  check('retrait', r.status === 200 && (await call(admin, 'GET', '/meters')).body.length === 0, r.text);

  // Par Internet : le module ouvre lui-même la liaison
  r = await call(admin, 'POST', '/meters', { internet: true, name: 'Compteur distant' });
  const id2 = r.body?.id; ids.push(id2);
  check('ajout par Internet : adresse de raccordement rendue, en attente', r.status === 201 && /^wss:\/\/.+\/m\//.test(r.body.linkUrl) && r.body.state === 'waiting', r.text);
  const url = r.body.linkUrl, ca = join(dossier, 'ca.crt');
  writeFileSync(ca, Buffer.from(await (await fetch(`${B}/certificat/yaxaanaal-autorite.crt`)).arrayBuffer())); // DER
  r = await call(admin, 'GET', '/meters');
  check('l\'adresse n\'est plus rendue ensuite', !r.text.includes('wss://') && sansSecret(r), r.text);
  check('en attente : pas d\'alerte', (await alertes()).length === 0);
  sim(8295, { MOCK_LIEN: url, MOCK_LIEN_CA: ca, MOCK_KW: '12.5' });
  r = await jusqua(async () => { const x = await call(admin, 'GET', '/meters'); return x.body[0].powerKw === 12.5 ? x : null; });
  check('par Internet : puissance lue', Boolean(r) && r.body[0].internet === true, r?.text);
  r = await call(admin, 'POST', `/meters/${id2}/link`);
  check('nouvelle adresse de raccordement', r.status === 200 && r.body.linkUrl && r.body.linkUrl !== url, r.text);
  r = await call(admin, 'DELETE', `/meters/${id2}`);
  check('retrait du compteur par Internet', r.status === 200, r.text);
} finally {
  for (const id of ids) if (id) await call(admin, 'DELETE', `/meters/${id}`).catch(() => {});
  for (const p of enfants) await arreter(p);
  rmSync(dossier, { recursive: true, force: true });
}
fin();
