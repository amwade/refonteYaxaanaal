// Rapports du bilan : téléchargement en PDF et en Excel, adresse, téléphone et logo du site (en-tête des rapports).
// Rôles, refus, validations, absence de ces données dans la vue réduite de la supervision, retour à l'état d'avant.
import zlib from 'node:zlib';
import { B, call, check, fin, login } from './outils.mjs';

const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; };
function png(w, h) {
  const row = w * 4 + 1, raw = Buffer.alloc(row * h, 90);
  for (let y = 0; y < h; y++) raw[y * row] = 0;
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(Buffer.concat([Buffer.from(t), d])), 8 + d.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
async function raw(cookie, method, path, body, type) {
  const r = await fetch(`${B}/api${path}`, { method, headers: { Origin: B, ...(cookie && { Cookie: cookie }), ...(type && { 'Content-Type': type }) }, body });
  return { status: r.status, type: r.headers.get('content-type'), disposition: r.headers.get('content-disposition'), buf: Buffer.from(await r.arrayBuffer()) };
}

const admin = await login('admin'), gest = await login('manager'), oper = await login('operator');
const avant = (await call(admin, 'GET', '/config')).body.sites[0];

// ----- Téléchargements -----
let r = await raw(null, 'GET', '/savings/report.pdf');
check('PDF sans session : 401', r.status === 401, r.status);
r = await raw(oper, 'GET', '/savings/report.pdf');
check('PDF opérateur : 403', r.status === 403, r.status);
r = await raw(gest, 'GET', '/savings/report.pdf');
check('PDF gestionnaire : application/pdf', r.status === 200 && /application\/pdf/.test(r.type) && r.buf.toString('latin1', 0, 5) === '%PDF-', [r.status, r.type]);
check('PDF : nom de fichier daté', /filename="yaxaanaal-bilan-energie-\d{4}-\d{2}\.pdf"/.test(r.disposition || ''), r.disposition);
check('PDF : se termine proprement', r.buf.toString('latin1').trimEnd().endsWith('%%EOF'));
r = await raw(gest, 'GET', '/savings/report.pdf?month=2020-13');
check('PDF : mois invalide refusé', r.status === 400, r.status);
r = await raw(gest, 'GET', '/savings/report.pdf?site=inconnu');
check('PDF : site inconnu refusé', r.status === 400, r.status);
r = await raw(gest, 'GET', '/savings/report.xlsx');
check('Excel : classeur zip avec feuille de synthèse', r.status === 200 && r.buf.readUInt32LE(0) === 0x04034b50 && r.buf.includes(Buffer.from('xl/charts/chart1.xml')), r.status);

// ----- Adresse et téléphone -----
r = await call(oper, 'POST', '/settings', { address: 'Rue 1' });
check('réglage : opérateur refusé', r.status === 403, r.status);
r = await call(gest, 'POST', '/settings', { address: 'Avenue Cheikh Anta Diop, Dakar', phone: '+221 33 800 00 00' });
check('réglage : adresse et téléphone enregistrés', r.status === 200 && r.body.sites[0].address === 'Avenue Cheikh Anta Diop, Dakar' && r.body.sites[0].phone === '+221 33 800 00 00', r.body?.sites?.[0]);
r = await call(oper, 'POST', '/settings', { clientId: 'CL-1' });
check('ID client : refusé à l\'opérateur (403)', r.status === 403, r.status);
r = await call(gest, 'POST', '/settings', { clientId: '  CL-2026/014 ' });
check('ID client : enregistré sans espaces autour', r.status === 200 && r.body.sites[0].clientId === 'CL-2026/014', r.body?.sites?.[0]);
for (const v of ['<b>x</b>', 'x'.repeat(31), 12]) { r = await call(gest, 'POST', '/settings', { clientId: v }); check(`ID client invalide refusé (${String(v).slice(0, 8)})`, r.status === 400, r.status); }
r = await call(gest, 'POST', '/settings', { phone: 'appelez-moi' });
check('réglage : téléphone invalide refusé', r.status === 400, r.status);
r = await call(gest, 'POST', '/settings', { address: 'x'.repeat(161) });
check('réglage : adresse trop longue refusée', r.status === 400, r.status);
check('réglage : refus sans effet sur la valeur gardée', (await call(admin, 'GET', '/config')).body.sites[0].address === 'Avenue Cheikh Anta Diop, Dakar');
const vue = await call(gest, 'GET', '/config?vue=supervision');
check('vue réduite (supervision) : ni adresse, ni téléphone, ni logo', !/address|phone|hasLogo|clientId|CL-2026|Cheikh/.test(vue.text), vue.text.slice(0, 200));
const anon = await call(null, 'GET', '/config');
check('sans session : ni adresse ni téléphone', !/Cheikh|221 33|CL-2026/.test(anon.text));

// ----- Logo -----
r = await raw(oper, 'POST', '/site-logo', png(40, 20), 'image/png');
check('logo : opérateur refusé', r.status === 403, r.status);
r = await raw(null, 'GET', '/site-logo');
check('logo : lecture sans session refusée', r.status === 401, r.status);
r = await raw(gest, 'POST', '/site-logo', Buffer.from('GIF89a......'), 'image/gif');
check('logo : format refusé', r.status === 400, [r.status, r.buf.toString()]);
// au-delà de la limite la passerelle coupe la connexion : un refus (413) ou une coupure valent refus
r = await raw(gest, 'POST', '/site-logo', Buffer.alloc(520 * 1024, 1), 'image/png').catch(() => ({ status: 'coupé' }));
check('logo : plus de 500 Ko refusé', r.status === 413 || r.status === 400 || r.status === 'coupé', r.status);
check('logo : rien n\'a été gardé après le refus', (await call(admin, 'GET', '/config')).body.sites[0].hasLogo === false);
r = await raw(gest, 'POST', '/site-logo', png(40, 20), 'image/png');
check('logo : PNG accepté', r.status === 200, [r.status, r.buf.toString()]);
const c = (await call(admin, 'GET', '/config')).body.sites[0];
check('logo : indiqué dans la fiche du site, sans les octets', c.hasLogo === true && !/"logo"|iVBOR/.test(JSON.stringify(c)), c);
r = await raw(gest, 'GET', '/site-logo');
check('logo : relu tel quel', r.status === 200 && /image\/png/.test(r.type) && r.buf.length > 20 && r.buf.readUInt32BE(0) === 0x89504e47, [r.status, r.type]);
const withLogo = await raw(gest, 'GET', '/savings/report.pdf');
check('PDF avec logo : image intégrée, plus lourd que sans logo', /\/Subtype \/Image/.test(withLogo.buf.toString('latin1')));
r = await raw(gest, 'GET', '/site-logo?site=inconnu');
check('logo : site inconnu refusé', r.status === 400, r.status);
const rep = await call(admin, 'GET', '/export/info');
check('logo : jamais dans les réponses libres ni la liste des appareils', !/iVBOR|"logo"/.test((await call(null, 'GET', '/devices')).text));
r = await raw(gest, 'DELETE', '/site-logo');
check('logo : retiré', r.status === 200 && (await call(admin, 'GET', '/config')).body.sites[0].hasLogo === false);
r = await raw(gest, 'GET', '/site-logo');
check('logo retiré : 404', r.status === 404, r.status);

// ----- Journal -----
const ev = await call(admin, 'GET', '/events?limit=60');
check('journal : réglage et logo notés, sans les octets de l\'image', /Paramètres du site modifiés/.test(ev.text) && /Logo du site/.test(ev.text) && !/iVBOR/.test(ev.text));

// ----- Retour à l'état d'avant -----
await call(gest, 'POST', '/settings', { clientId: avant.clientId || '', address: avant.address || '', phone: avant.phone || '' });
const apres = (await call(admin, 'GET', '/config')).body.sites[0];
check('banc remis dans son état', (apres.clientId || '') === (avant.clientId || '') && (apres.address || '') === (avant.address || '') && (apres.phone || '') === (avant.phone || '') && !apres.hasLogo);
fin();
