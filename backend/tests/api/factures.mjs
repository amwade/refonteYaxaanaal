// Factures Senelec : rôles, validation, comparaison sur un compteur simulé, retrait, journal, rien de sensible.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { login, call, check, attendre, sansSecret, sansIp, fin } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const sim = spawn(process.execPath, ['tools/mock-shelly.js', '8298', '', '3em'], { cwd: RACINE, stdio: 'ignore' });
const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
let id = null;
try {
  await attendre(800);
  let r = await call(admin, 'POST', '/meters', { name: 'Compteur factures', host: '127.0.0.1:8298' });
  id = r.body?.id;
  check('compteur ajouté', r.status === 201 && id, r.text);
  const B = { from: '2026-01-01', to: '2026-01-31', kwh: 1000, total: 150000 };
  r = await call(null, 'GET', `/meters/${id}/invoices`);
  check('sans session : 401', r.status === 401, r.status);
  r = await call(oper, 'GET', `/meters/${id}/invoices`);
  check('opérateur : lecture refusée (403)', r.status === 403, r.status);
  r = await call(oper, 'POST', `/meters/${id}/invoices`, B);
  check('opérateur : saisie refusée (403)', r.status === 403, r.status);
  r = await call(gest, 'POST', `/meters/${id}/invoices`, B, { origine: 'http://ailleurs.exemple' });
  check('autre origine refusée (403)', r.status === 403, r.status);
  r = await call(gest, 'GET', '/meters/inconnu/invoices');
  check('compteur inconnu : 404', r.status === 404, r.status);
  for (const [nom, b] of [['sans dates', { kwh: 5 }], ['fin avant début', { from: '2026-02-01', to: '2026-01-01', kwh: 5 }], ['sans chiffre', { from: '2026-01-01', to: '2026-01-31' }], ['énergie négative', { ...B, kwh: -1 }]]) {
    r = await call(gest, 'POST', `/meters/${id}/invoices`, b);
    check(`${nom} : 400`, r.status === 400, r.text);
  }
  r = await call(gest, 'POST', `/meters/${id}/invoices`, B);
  check('gestionnaire : facture saisie, liste rendue', r.status === 201 && r.body.length === 1 && r.body[0].from === '2026-01-01' && r.body[0].id, r.text);
  const fid = r.body[0].id;
  check('compteur sans historique : comparaison impossible avec sa raison', r.body[0].cmp.verdict === 'impossible' && r.body[0].cmp.notes.length > 0 && r.body[0].cmp.lines.length === 0, r.text);
  check('réponse sans IP ni secret, sans auteur', sansIp(r) && sansSecret(r) && !/addedBy|meter"/.test(r.text), r.text);
  r = await call(admin, 'POST', `/meters/${id}/invoices`, { ...B, from: '2099-01-01', to: '2099-01-31' });
  check('période future : impossible, pas pas refusée', r.status === 201 && r.body.some((x) => x.cmp.notes.some((n) => /pas terminée/.test(n))), r.text);
  r = await call(gest, 'GET', `/meters/${id}/invoices`);
  check('lecture par le gestionnaire : 2 factures', r.status === 200 && r.body.length === 2, r.text);
  r = await call(gest, 'GET', '/events?limit=50');
  check('journal : saisie notée avec son auteur', r.status === 200 && JSON.stringify(r.body).includes('facture Senelec'), r.text.slice(0, 200));
  r = await call(oper, 'DELETE', `/meters/${id}/invoices/${fid}`);
  check('opérateur : retrait refusé (403)', r.status === 403, r.status);
  r = await call(gest, 'DELETE', `/meters/${id}/invoices/inconnue`);
  check('retrait d\'une facture inconnue : 404', r.status === 404, r.status);
  r = await call(gest, 'DELETE', `/meters/${id}/invoices/${fid}`);
  check('retrait', r.status === 200 && r.body.length === 1, r.text);
  r = await call(admin, 'DELETE', `/meters/${id}`);
  id = null;
  check('retrait du compteur', r.status === 200, r.text);
} finally {
  if (id) await call(admin, 'DELETE', `/meters/${id}`).catch(() => {});
  sim.kill();
}
fin();
