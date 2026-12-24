// Rapports du bilan mensuel (PDF, synthèse Excel, interprétation), sans réseau : structure du PDF, texte lu dans les pages,
// image du logo, graphiques natifs du classeur, règles d'interprétation (comparaison, trous de mesure, objectif).
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const { Economies } = require('../../modules/energie/service/economies.js');
const { Pdf, textWidth, wrap, loadImage } = require('../../core/pdf.js');
const rapport = require('../../modules/energie/service/rapport-bilan.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };

// ---------- Fichiers lus sans bibliothèque ----------
// Texte des pages d'un PDF : flux décompressés, chaînes hexadécimales des Tj décodées en WinAnsi
function pdfText(buf, brut = false) {
  const s = buf.toString('latin1'), out = [];
  for (const m of s.matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
    let data = Buffer.from(m[1], 'latin1');
    try { data = zlib.inflateSync(data); } catch { continue; }
    const t = data.toString('latin1');
    if (brut) { if (/ cm \//.test(t)) out.push(t); continue; }
    for (const h of t.matchAll(/<([0-9a-f]+)> Tj/g)) out.push(Buffer.from(h[1], 'hex').toString('latin1'));
  }
  return out.join('\n');
}
// Entrées d'un zip (noms et contenu), pour le classeur
function unzip(buf) {
  const files = {};
  let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const method = buf.readUInt16LE(p + 8), csize = buf.readUInt32LE(p + 18), nlen = buf.readUInt16LE(p + 26), elen = buf.readUInt16LE(p + 28);
    const name = buf.toString('utf8', p + 30, p + 30 + nlen), body = buf.subarray(p + 30 + nlen + elen, p + 30 + nlen + elen + csize);
    files[name] = method === 8 ? zlib.inflateRawSync(body) : body;
    p += 30 + nlen + elen + csize;
  }
  return files;
}
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; };
function png(w, h, type, bytesPerPixel) { // PNG non entrelacé, filtre 0
  const raw = Buffer.alloc((w * bytesPerPixel + 1) * h, 120);
  for (let y = 0; y < h; y++) raw[y * (w * bytesPerPixel + 1)] = 0;
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(Buffer.concat([Buffer.from(t), d])), 8 + d.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = type;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- core/pdf.js ----------
check('largeur : « Wi » plus étroit que « WW »', textWidth('Wi', 10) < textWidth('WW', 10));
check('lettre accentuée : largeur de la lettre de base', textWidth('é', 10) === textWidth('e', 10) && textWidth('É', 10) === textWidth('E', 10));
check('gras plus large que le normal', textWidth('Consommation', 10, true) > textWidth('Consommation', 10));
const lines = wrap('Un texte assez long pour passer à la ligne dans une colonne étroite', 10, false, 120);
check('retour à la ligne : chaque ligne tient dans la largeur', lines.length > 2 && lines.every((l) => textWidth(l, 10) <= 120), lines);
check('mot trop long coupé', wrap('A'.repeat(80), 10, false, 100).every((l) => textWidth(l, 10) <= 100));
const rgba = loadImage(png(4, 4, 6, 4)), gris = loadImage(png(4, 4, 0, 1)), rgb = loadImage(png(4, 4, 2, 3));
check('PNG RGBA : couleur et transparence séparées', rgba.kind === 'raw' && rgba.alpha && rgba.width === 4, rgba.kind);
check('PNG gris et RVB lus tels quels', gris.cs === 'DeviceGray' && rgb.cs === 'DeviceRGB' && rgb.colors === 3);
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 20, 0, 30, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
check('JPEG : dimensions lues', loadImage(jpg).width === 30 && loadImage(jpg).height === 20);
let refus = '';
try { loadImage(Buffer.from('GIF89a')); } catch (e) { refus = e.message; }
check('autre format refusé', /JPEG ou PNG/.test(refus), refus);
const d = new Pdf({ title: 'Titre é' });
const pg = d.addPage();
pg.text(50, 50, 'Éléments « é à ç » 12\u202f345 kWh', { bold: true });
pg.image(rgba, 50, 80, 40, 40);
const buf = d.build({ footer: (p, n, t) => p.text(10, 10, `Page ${n} sur ${t}`) });
check('PDF : en-tête, xref et fin', buf.toString('latin1', 0, 8) === '%PDF-1.4' && buf.toString('latin1').trimEnd().endsWith('%%EOF') && /startxref\n\d+\n%%EOF/.test(buf.toString('latin1')));
const txt = pdfText(buf);
check('PDF : texte accentué relu', txt.includes('Éléments « é à ç » 12\u00a0345 kWh') && txt.includes('Page 1 sur 1'), txt);
check('PDF : image RGBA avec masque de transparence', /\/SMask \d+ 0 R/.test(buf.toString('latin1')));
const offsets = [...buf.toString('latin1').matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
check('PDF : chaque entrée de xref pointe sur « N 0 obj »', offsets.length > 3 && offsets.every((o, i) => buf.toString('latin1', o, o + 12).startsWith(`${i + 1} 0 obj`)), offsets.slice(0, 3));

// ---------- Bilan : jours fabriqués ----------
const now = new Date(2026, 11, 16, 9, 0).getTime();
const key = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const jour = (wh, offWh) => ({ wh, offWh, onMin: 120, n: 288 });
const devices = new Map([
  ['clim', { cfg: { id: 'clim', name: 'Climatiseur salle 1', type: 'ac', room: 'Salle 1' } }],
  ['lampe', { cfg: { id: 'lampe', name: 'Lampe couloir', type: 'light', room: 'Couloir' } }]
]);
const identity = (site) => ({ name: 'Lycée Ibrahima Sarr', clientId: 'CL-0042', address: 'Rue 10, Dakar', phone: '+221 33 800 00 00', logo: { type: 'png', data: png(40, 20, 6, 4).toString('base64') },
  hours: 'lun.–ven. 08:00–17:00', plan: 'Domestique, tranche 2', price: '117 FCFA par kWh', counts: { devices: 2, cameras: 3, alarms: 1, terminals: 0 }, site });
const mk = (opts = {}) => new Economies({ config: { currency: 'FCFA', tariffPerKwh: 100 }, file: join(mkdtempSync(join(tmpdir(), 'yax-rap-')), 'eco.json'), store: { history: () => [] },
  devices: () => devices, isOffHours: () => false, identity, ...opts });
const e = mk({ powerReport: () => ({ stats: { cuts: 2, partial: 1, cutMs: 5400000, unknownStart: 0, low: 1, high: 0 }, events: [] }) });
for (let d = 1; d <= 30; d++) e.state.days[key(2026, 11, d)] = { clim: jour(d === 10 ? 9000 : 4000, 600), lampe: jour(300, 0) };
for (let d = 1; d <= 15; d++) e.state.days[key(2026, 12, d)] = { clim: jour(d === 8 ? 12000 : 3500, 700), lampe: jour(300, 100) };
e.state.targets['2026-12'] = { principal: 100 };
const m = e.month('2026-12', now);
const cmp = rapport.compare(m, e.prevDays('2026-12', now, null), now);
check('comparaison à jours égaux (15 premiers jours)', cmp && cmp.n === 15 && cmp.pct < 0, cmp);
const texte = rapport.interpret(m, { prevDays: e.prevDays('2026-12', now, null), pw: { stats: { cuts: 2, partial: 1, cutMs: 5400000, unknownStart: 0, low: 1, high: 0 } }, meters: [], now }).join('\n');
check('interprétation : consommation chiffrée et jours mesurés', /Consommation de décembre 2026 : [\d\s,\u202f\u00a0]+ kWh.*mesures sur 15 des 15 jours écoulés/.test(texte), texte);
check('interprétation : comparaison en baisse sur les mêmes 15 jours', /même[s]? 15 jours : consommation en baisse/.test(texte), texte);
check('interprétation : jour le plus consommateur = le 8', /Jour le plus consommateur : .*8 décembre/.test(texte), texte);
check('interprétation : hors horaires et équipement le plus concerné', /Hors horaires d'ouverture.*Climatiseur salle 1/.test(texte), texte);
check('interprétation : courant', /2 coupures de courant.*1 épisode de sous-tension/.test(texte), texte);
check('interprétation : objectif suivi', /Objectif du mois/.test(texte), texte);
check('interprétation : aucune adresse IP', !/\d+\.\d+\.\d+\.\d+/.test(texte));

// Mesures incomplètes : pas de comparaison, jours sans mesure signalés
const e2 = mk();
for (let d = 1; d <= 30; d++) e2.state.days[key(2026, 11, d)] = d % 2 ? { clim: jour(4000, 0) } : {};
for (let d = 1; d <= 15; d++) e2.state.days[key(2026, 12, d)] = { clim: jour(3500, 0) };
const m2 = e2.month('2026-12', now);
const t2 = rapport.interpret(m2, { prevDays: e2.prevDays('2026-12', now, null), now }).join('\n');
check('mois précédent à moitié mesuré : comparaison refusée avec la raison', /Comparaison avec le mois précédent impossible/.test(t2) && !/en (baisse|hausse)/.test(t2), t2);
const e3 = mk();
check('aucune mesure : le dit, sans chiffre inventé', /Aucune mesure/.test(rapport.interpret(e3.month('2026-12', now), { prevDays: [], now })[0]));

// PDF du bilan
const pdf = e.pdf('2026-12', now);
const pt = pdfText(pdf);
check('PDF du bilan : nom du site, adresse et téléphone', pt.includes('Lycée Ibrahima Sarr') && pt.includes('Rue 10, Dakar') && pt.includes('+221 33 800 00 00'));
check('PDF du bilan : titre, période et repères', pt.includes('Bilan énergie · décembre 2026') && /du 1er au 16 décembre 2026 \(mois en cours\)/.test(pt) && pt.includes('Domestique, tranche 2') && pt.includes('3 caméras') && pt.includes('1 centrale'));
check('PDF du bilan : terminaux à zéro non affichés', !pt.includes("Terminaux d'accès"));
check('PDF du bilan : interprétation, courbes et détail', pt.includes('Interprétation') && pt.includes('Consommation par jour') && pt.includes('Consommation cumulée du mois') && pt.includes('Détail par équipement') && pt.includes('Courant électrique'), pt.slice(0, 200));
check('PDF du bilan : ID client', pt.includes('ID client : CL-0042'));
{ // place des images : « w 0 0 h x y cm » de la première page
  const poses = [...pdfText(pdf, true).matchAll(/([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm/g)].map((x) => x.slice(1).map(Number)).sort((a, b) => a[2] - b[2]);
  check('PDF du bilan : logo du client contre la marge gauche, logo Yaxaanaal contre la marge droite', poses.length === 2 && poses[0][2] === 42 && Math.abs(poses[1][2] + poses[1][0] - (595.28 - 42)) < 0.2, poses);
}
check('PDF du bilan : pied de page avec pagination', /Page 1 sur \d/.test(pt));
check('PDF du bilan : aucune adresse IP', !/\d+\.\d+\.\d+\.\d+/.test(pt));

// Classeur : synthèse en premier, graphiques natifs
const xl = unzip(e.workbook('2026-12', now));
const ct = xl['[Content_Types].xml'].toString();
const sheet1 = xl['xl/worksheets/sheet1.xml'].toString();
check('classeur : synthèse en première feuille avec le nom centré', /name="Synthèse"/.test(xl['xl/workbook.xml'].toString()) && sheet1.includes('Lycée Ibrahima Sarr') && /<mergeCell ref="A2:H2"\/>/.test(sheet1));
const charts = Object.keys(xl).filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n));
check('classeur : graphiques natifs (jour, cumul, équipements)', charts.length === 3 && charts.every((n) => ct.includes(`/${n}`)), charts);
const c1 = xl['xl/charts/chart1.xml'].toString();
check('graphique : données liées à la feuille « Par jour » avec valeurs en cache', /Par jour'!\$B\$\d+:\$B\$\d+/.test(c1) && /<c:pt idx="0"><c:v>/.test(c1) && c1.includes('<c:barChart>'));
check('graphique : courbe cumulée du mois précédent', xl['xl/charts/chart2.xml'].toString().includes('<c:lineChart>') && xl['xl/charts/chart2.xml'].toString().includes('Cumul du mois précédent'));
check('classeur : logo, dessin et liens', Boolean(xl['xl/media/image1.png']) && Boolean(xl['xl/media/image2.png']) && Boolean(xl['xl/drawings/drawing1.xml']) && /drawing1\.xml/.test(xl['xl/worksheets/_rels/sheet1.xml.rels'].toString()) && sheet1.includes('<drawing r:id="rId1"/>'));
check('classeur : feuilles de données gardées', ['Bilan', 'Équipements', 'Par jour', 'Méthode'].every((n) => xl['xl/workbook.xml'].toString().includes(`name="${n}"`)));
check('classeur : cumul ajouté à « Par jour »', xl['xl/worksheets/sheet4.xml'] && /Cumul du mois \(kWh\)/.test(Object.values(xl).map((b) => b.toString('latin1')).join('')));
const xmlOk = Object.entries(xl).filter(([n]) => n.endsWith('.xml') || n.endsWith('.rels')).every(([, b]) => { const s = b.toString(); return (s.match(/<[a-zA-Z]/g) || []).length > 0 && !/undefined|NaN|\[object/.test(s); });
check('classeur : aucun « undefined », « NaN » ni objet dans les XML', xmlOk);

// Message envoyé : classeur et PDF
const msg = e.reportMessage('2026-12', now);
check('bilan envoyé : classeur et PDF joints', msg.file.name.endsWith('.xlsx') && msg.extra?.length === 1 && msg.extra[0].name === 'yaxaanaal-bilan-energie-2026-12.pdf' && msg.extra[0].buffer.toString('latin1', 0, 5) === '%PDF-');
// Envoi par Telegram : un message, puis le classeur, puis le PDF (faux serveur Telegram local)
const http = await import('node:http');
const appels = [];
const faux = http.createServer((rq, rs) => {
  const parts = [];
  rq.on('data', (c) => parts.push(c));
  rq.on('end', () => { appels.push({ url: rq.url, body: Buffer.concat(parts).toString('latin1') }); rs.setHeader('Content-Type', 'application/json'); rs.end(JSON.stringify({ ok: true, result: {} })); });
});
await new Promise((r) => faux.listen(0, '127.0.0.1', r));
process.env.YAX_TELEGRAM_API = `http://127.0.0.1:${faux.address().port}`;
const { Notifier } = require('../../modules/alertes/service/notifications.js');
await Notifier.prototype.deliverReport.call({ cfg: { telegram: { token: '123456:' + 'a'.repeat(35) } }, save() {} }, { channel: 'telegram', to: '42' }, msg);
faux.close();
const docs = appels.filter((x) => x.url.endsWith('/sendDocument'));
check('Telegram : un message puis deux documents (classeur et PDF)', appels[0].url.endsWith('/sendMessage') && docs.length === 2, appels.map((x) => x.url));
check('Telegram : noms des fichiers joints', docs[0].body.includes('filename="yaxaanaal-bilan-energie-2026-12.xlsx"') && docs[1].body.includes('filename="yaxaanaal-bilan-energie-2026-12.pdf"') && docs[1].body.includes('%PDF-'));
if (process.env.YAX_PDF_SORTIE) { (await import('node:fs')).writeFileSync(process.env.YAX_PDF_SORTIE, pdf); (await import('node:fs')).writeFileSync(`${process.env.YAX_PDF_SORTIE}.xlsx`, e.workbook('2026-12', now)); }
console.log(`\n${ok} sur ${ok + ko}`);
process.exit(ko ? 1 : 0);
