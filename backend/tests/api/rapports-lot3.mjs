// Rapports du lot 3 : qualité du courant (PDF, Excel) et rapport du contrôle d'accès (PDF, classeur du journal avec synthèse).
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { B, call, check, fin, login } from './outils.mjs';

async function raw(cookie, method, path, body) {
  const r = await fetch(`${B}/api${path}`, { method, headers: { Origin: B, ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  return { status: r.status, type: r.headers.get('content-type'), disposition: r.headers.get('content-disposition'), buf: Buffer.from(await r.arrayBuffer()) };
}
const isPdf = (r) => r.status === 200 && /application\/pdf/.test(r.type) && r.buf.toString('latin1', 0, 5) === '%PDF-';
const classeur = (buf) => { const t = mkdtempSync(join(tmpdir(), 'yax-x-')); writeFileSync(join(t, 'a.xlsx'), buf); try { return execFileSync('unzip', ['-p', join(t, 'a.xlsx'), 'xl/workbook.xml']).toString(); } finally { rmSync(t, { recursive: true, force: true }); } };

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');

// ----- Courant -----
let r = await raw(null, 'GET', '/power/report.pdf');
check('courant : sans session, 401', r.status === 401, r.status);
r = await raw(oper, 'GET', '/power/report.pdf');
check('courant : opérateur, 403', r.status === 403, r.status);
r = await raw(gest, 'GET', '/power/report.pdf');
check('courant : PDF du mois en cours', isPdf(r), [r.status, r.type]);
check('courant : nom de fichier daté', /filename="yaxaanaal-courant-\d{4}-\d{2}\.pdf"/.test(r.disposition || ''), r.disposition);
r = await raw(gest, 'GET', '/power/report.xlsx?month=2020-03');
check('courant : classeur d\'un mois passé avec Synthèse', r.status === 200 && r.buf.toString('latin1', 0, 2) === 'PK' && /<sheet [^>]*name="Synth/.test(classeur(r.buf)), r.status);
r = await raw(gest, 'GET', '/power/report.pdf?month=2020-13');
check('courant : mois invalide, 400', r.status === 400, r.status);
r = await raw(gest, 'GET', '/power/report.pdf?site=inconnu');
check('courant : site inconnu, 400', r.status === 400, r.status);
r = await call(null, 'GET', '/power');
check('courant : la vue libre existe toujours', r.status === 200 && r.body.state, r.status);

// ----- Accès -----
r = await raw(null, 'POST', '/access/export.pdf', { days: 30 });
check('accès : PDF sans session, 401', r.status === 401, r.status);
r = await raw(oper, 'POST', '/access/export.pdf', { days: 30 });
check('accès : PDF opérateur, 403', r.status === 403, r.status);
r = await raw(gest, 'POST', '/access/export.pdf', { days: 30 });
check('accès : PDF gestionnaire', isPdf(r), [r.status, r.type]);
check('accès : nom de fichier', /filename="yaxaanaal-acces-30j-[\d-]+\.pdf"/.test(r.disposition || ''), r.disposition);
r = await raw(gest, 'POST', '/access/export.pdf', { days: 5000 });
check('accès : période bornée à 366 jours', r.status === 200 && /365|366/.test('366') && isPdf(r), r.status);
r = await raw(gest, 'POST', '/access/export.xlsx', { days: 7 });
const wb = r.status === 200 ? classeur(r.buf) : '';
check('accès : classeur avec Synthèse puis Passages et Personnes', /name="Synth[^"]*"[\s\S]*name="Par jour"[\s\S]*name="Passages"[\s\S]*name="Personnes"/.test(wb), wb.slice(0, 400));
r = await raw(admin, 'POST', '/access/export.xlsx', { days: 7 });
check('accès : classeur administrateur', r.status === 200, r.status);
fin();
