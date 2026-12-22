// Rapports du lot 2 : export des mesures en PDF, rapport mensuel du compteur général (PDF et Excel), Synthèse du classeur.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { B, call, check, attendre, fin, login } from './outils.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
async function raw(cookie, path) {
  const r = await fetch(`${B}/api${path}`, { headers: { ...(cookie && { Cookie: cookie }) } });
  return { status: r.status, type: r.headers.get('content-type'), disposition: r.headers.get('content-disposition'), buf: Buffer.from(await r.arrayBuffer()) };
}
const arreter = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill(); });

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
let sim, id;
try {
  const devs = (await call(admin, 'GET', '/devices')).body;
  const ids = devs.slice(0, 2).map((d) => d.id).join(',');
  const q = `?devices=${ids}&step=day&slot=all`;

  let r = await raw(null, `/export.pdf${q}`);
  check('export PDF sans session : 401', r.status === 401, r.status);
  r = await raw(oper, `/export.pdf${q}`);
  check('export PDF opérateur : 403', r.status === 403, r.status);
  r = await raw(gest, `/export.pdf${q}`);
  check('export PDF gestionnaire : application/pdf', r.status === 200 && /application\/pdf/.test(r.type) && r.buf.toString('latin1', 0, 5) === '%PDF-', [r.status, r.type]);
  check('export PDF : nom de fichier', /filename="[^"]+\.pdf"/.test(r.disposition || ''), r.disposition);
  r = await raw(gest, '/export.pdf?devices=inconnu&step=day');
  check('export PDF : équipement inconnu refusé', r.status === 400, r.status);
  r = await raw(gest, `/export.pdf?devices=${ids}&step=7`);
  check('export PDF : pas invalide refusé', r.status === 400, r.status);
  r = await raw(gest, `/export.xlsx${q}`);
  check('export Excel : toujours servi', r.status === 200 && /spreadsheet/.test(r.type) && r.buf.toString('latin1', 0, 2) === 'PK', [r.status, r.type]);
  const tmp = mkdtempSync(join(tmpdir(), 'yax-xlsx-'));
  writeFileSync(join(tmp, 'a.xlsx'), r.buf);
  const wb = execFileSync('unzip', ['-p', join(tmp, 'a.xlsx'), 'xl/workbook.xml']).toString();
  rmSync(tmp, { recursive: true, force: true });
  check('export Excel : feuille Synthèse en premier', /<sheet [^>]*name="Synth/.test(wb), wb.slice(0, 300));

  sim = spawn(process.execPath, ['tools/mock-shelly.js', '8294', '', '3em'], { cwd: RACINE, stdio: 'ignore' });
  await attendre(800);
  r = await call(admin, 'POST', '/meters', { name: 'Compteur rapport', host: '127.0.0.1:8294' });
  id = r.body?.id;
  check('compteur ajouté', r.status === 201 && id, r.text);

  r = await raw(null, `/meters/${id}/report.pdf`);
  check('rapport compteur sans session : 401', r.status === 401, r.status);
  r = await raw(oper, `/meters/${id}/report.pdf`);
  check('rapport compteur opérateur : 403', r.status === 403, r.status);
  r = await raw(gest, `/meters/${id}/report.pdf`);
  check('rapport compteur PDF : application/pdf', r.status === 200 && /application\/pdf/.test(r.type) && r.buf.toString('latin1', 0, 5) === '%PDF-', [r.status, r.type]);
  check('rapport compteur : nom de fichier daté', /filename="yaxaanaal-compteur-[a-z0-9-]+-\d{4}-\d{2}\.pdf"/.test(r.disposition || ''), r.disposition);
  r = await raw(gest, `/meters/${id}/report.xlsx?month=2020-01`);
  check('rapport compteur Excel d\'un mois passé', r.status === 200 && r.buf.toString('latin1', 0, 2) === 'PK', r.status);
  r = await raw(gest, `/meters/${id}/report.pdf?month=2020-13`);
  check('mois invalide : 400', r.status === 400, r.status);
  r = await raw(gest, '/meters/inconnu/report.pdf');
  check('compteur inconnu : 404', r.status === 404, r.status);
} finally {
  if (id) await call(admin, 'DELETE', `/meters/${id}`).catch(() => {});
  if (sim) await arreter(sim);
}
fin();
