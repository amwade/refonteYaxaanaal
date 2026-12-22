// Pointage sur le banc : passage d'un terminal simulé → arrivée ; droits, correction, horaires d'un service, export, retrait.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { B, login, call, check, attendre, sansSecret, sansIp, fin } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const SIM = 'http://127.0.0.1:8596';
const sim = spawn(process.execPath, ['tools/mock-access.js', 'hikvision', '8596', 'admin', 'demo1234'], { cwd: RACINE, stdio: 'ignore' });
const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
const d = new Date(), jour = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let terminal = null;
const personne = '990001';
try {
  await attendre(800);
  let r = await call(admin, 'POST', '/access/terminals', { brand: 'auto', host: '127.0.0.1:8596', username: 'admin', password: 'demo1234', name: 'Porte pointage' });
  terminal = r.body?.id;
  check('terminal simulé ajouté', r.status === 201, r.text);
  r = await call(gest, 'POST', '/access/users', { id: personne, name: 'Essai Pointage', department: 'Scolarité', card: '990001990001', doors: 'all' });
  check('personne ajoutée', r.status === 201, r.text);

  for (const [nom, cookie, code] of [['sans session', null, 401], ['opérateur', oper, 403]]) {
    r = await call(cookie, 'GET', `/access/attendance?date=${jour}`);
    check(`${nom} : pointage refusé (${code})`, r.status === code, r.status);
    r = await call(cookie, 'POST', '/access/attendance/fix', { userId: personne, date: jour, reason: 'conge' });
    check(`${nom} : correction refusée (${code})`, r.status === code, r.status);
  }
  r = await call(gest, 'POST', '/access/attendance/fix', { userId: personne, date: jour, reason: 'conge' }, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);
  r = await call(gest, 'GET', '/access/attendance?date=2026-13-01');
  check('date invalide (400)', r.status === 400, r.status);

  // Passage sur le terminal : il devient l'arrivée du jour
  let arrivee = '';
  await attendre(6000); // envoi de la personne au terminal
  await fetch(`${SIM}/simulateur/action`, { method: 'POST', body: JSON.stringify({ action: 'card', user: personne }) });
  for (let i = 0; i < 30 && !arrivee; i++) {
    await attendre(500);
    r = await call(gest, 'GET', `/access/attendance?date=${jour}`);
    arrivee = r.body?.rows?.find((x) => x.id === personne)?.arrival || '';
  }
  check('passage relevé : arrivée notée', /^\d\d:\d\d$/.test(arrivee), r.text.slice(0, 300));
  check('réponse sans secret ni adresse', sansSecret(r) && sansIp(r), r.text.slice(0, 300));

  r = await call(gest, 'POST', '/access/attendance/fix', { userId: personne, date: jour, departure: '23:59', reason: 'oubli', note: 'essai' });
  check('correction enregistrée', r.status === 200 && r.body?.departure === '23:59' && r.body.corrected, r.text);
  r = await call(gest, 'POST', '/access/attendance/settings', { tolerance: 15, service: 'Scolarité', week: Array(7).fill([['00:00', '00:01']]) });
  check('horaires d\'un service et tolérance', r.status === 200 && r.body?.tolerance === 15 && r.body.services.length === 1, r.text);
  r = await call(gest, 'GET', `/access/attendance?date=${jour}`);
  const l = r.body?.rows?.find((x) => x.id === personne);
  check('ligne calculée sur les horaires du service', l?.expected === '00:00–00:01', l);
  r = await call(gest, 'GET', `/access/attendance/month?ym=${jour.slice(0, 7)}`);
  check('mois : une ligne par personne', r.status === 200 && r.body.people.find((x) => x.id === personne)?.present === 1, r.text.slice(0, 300));
  const x = await fetch(`${B}/api/access/attendance/export.xlsx`, { method: 'POST', headers: { Origin: B, Cookie: gest, 'Content-Type': 'application/json' }, body: JSON.stringify({ ym: jour.slice(0, 7) }) });
  const octets = Buffer.from(await x.arrayBuffer());
  check('export Excel du mois', x.status === 200 && octets.subarray(0, 2).toString() === 'PK' && /pointage/.test(x.headers.get('content-disposition')), x.status);
  r = await call(null, 'GET', '/access?vue=supervision');
  check('supervision : rien du pointage ni des noms', !r.text.includes('Essai Pointage') && !/attendance|pointage\b.*arrival/i.test(r.text), r.text.slice(0, 200));
  r = await call(admin, 'GET', '/events');
  const journal = (r.body?.events || r.body || []).map((e) => e.text).join('\n');
  check('journal : correction et horaires', /Pointage corrigé/.test(journal) && /Horaires de pointage/.test(journal), journal.slice(0, 300));

  await call(gest, 'POST', '/access/attendance/settings', { tolerance: 10, service: 'Scolarité', week: null });
  // Supervision sans session : chiffres du jour seulement (ni nom, ni matricule, ni heure individuelle)
  r = await call(null, 'GET', '/access/attendance-today');
  check('pointage du jour sans session : chiffres seulement', r.status === 200 && r.body.date === jour && r.body.totals && typeof r.body.totals.present === 'number' && !('rows' in r.body), r.text.slice(0, 300));
  check('pointage du jour sans session : aucun nom, matricule, service ni adresse', !/Essai Pointage|990001|Scolarité/.test(r.text) && sansIp(r), r.text.slice(0, 300));
  r = await call(oper, 'GET', '/access/attendance-today');
  check('pointage du jour : même réponse pour un opérateur', r.status === 200 && !('rows' in r.body));
  r = await call(oper, 'GET', `/access/attendance?date=${jour}`);
  check('tableau nominatif : toujours réservé au gestionnaire (403 pour un opérateur)', r.status === 403, r.status);
  r = await call(null, 'GET', `/access/attendance?date=${jour}`);
  check('tableau nominatif : 401 sans session', r.status === 401, r.status);
  r = await call(gest, 'DELETE', `/access/users/${personne}`);
  r = await call(gest, 'GET', `/access/attendance?date=${jour}`);
  check('personne supprimée : plus de pointage', r.status === 200 && !r.body.rows.some((v) => v.id === personne), r.text.slice(0, 300));
} finally {
  await call(gest, 'DELETE', `/access/users/${personne}`);
  if (terminal) await call(admin, 'DELETE', `/access/terminals/${terminal}`);
  sim.kill();
}
fin();
