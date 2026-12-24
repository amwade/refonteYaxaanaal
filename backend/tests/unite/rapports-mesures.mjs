// Rapports du lot 2, sans réseau : rapport mensuel du compteur général (PDF, classeur) et rapport de l'export des mesures.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const { Meters } = require('../../modules/energie/service/compteurs.js');
const compteur = require('../../modules/energie/service/rapport-compteur.js');
const mesures = require('../../modules/energie/service/rapport-mesures.js');
const { buildWorkbook } = require('../../core/xlsx.js');

let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) ok++; else ko++; console.log(`${cond ? 'OK ' : 'ÉCHEC'} ${nom}${cond ? '' : ` ${JSON.stringify(detail)}`}`); };
function pdfText(buf) {
  const out = [];
  for (const m of buf.toString('latin1').matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
    let d; try { d = zlib.inflateSync(Buffer.from(m[1], 'latin1')); } catch { continue; }
    for (const h of d.toString('latin1').matchAll(/<([0-9a-f]+)> Tj/g)) out.push(Buffer.from(h[1], 'hex').toString('latin1'));
  }
  return out.join('\n');
}
function unzip(buf) {
  const files = {}; let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const method = buf.readUInt16LE(p + 8), csize = buf.readUInt32LE(p + 18), nlen = buf.readUInt16LE(p + 26), elen = buf.readUInt16LE(p + 28);
    const name = buf.toString('utf8', p + 30, p + 30 + nlen), body = buf.subarray(p + 30 + nlen + elen, p + 30 + nlen + elen + csize);
    files[name] = method === 8 ? zlib.inflateRawSync(body) : body; p += 30 + nlen + elen + csize;
  }
  return files;
}
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}\b/;
const site = { name: 'Hôtel de la Corniche', address: 'Route de la Corniche, Dakar', phone: '+221 33 800 11 22', logo: null, hours: 'tous les jours 00:00–24:00', plan: '', price: '', counts: { devices: 12, cameras: 8, alarms: 1, terminals: 2 } };

// ---------- Compteur général ----------
const now = new Date(2026, 11, 20, 10, 0).getTime();
const dir = mkdtempSync(join(tmpdir(), 'yax-cg-'));
const cfg = { id: 'cg', name: 'Compteur général', contract: { subscribedKw: 20, peakPrice: 184, offPrice: 112, fixedPerKw: 4000 } };
const meters = new Meters({ config: { meters: [cfg] }, save() {}, dataDir: dir, client: () => ({ call() {} }) });
const live = meters.get('cg');
const add = (from, to, kw) => { for (let t = from; t < to; t += 600000) { const peak = new Date(t).getHours() >= 19 && new Date(t).getHours() < 23; live.windows.push({ ts: t, avgW: kw * 1000, maxW: kw * 1100, wh: kw * 1000 / 6, peakWh: peak ? kw * 1000 / 6 : 0, span: 600000 }); } };
for (let d = 1; d <= 19; d++) add(new Date(2026, 11, d).getTime(), new Date(2026, 11, d + 1).getTime(), d === 7 ? 22 : 9 + (d % 3));
for (let d = 1; d <= 30; d++) add(new Date(2026, 10, d).getTime(), new Date(2026, 10, d + 1).getTime(), 8 + (d % 2));
const d = compteur.collect(meters, 'cg', '2026-12', now);
check('jours du mois : 20 jours jusqu\'à aujourd\'hui, dépassement le 7', d.days.length === 20 && d.days[6].exceed > 0 && d.days[0].exceed === 0, d.days.slice(5, 8));
check('journée : énergie et pointe sommées', d.days[1].kwh > 0 && d.days[1].peakKwh > 0 && Math.abs(d.days[1].kwh - d.days[1].peakKwh - d.days[1].offKwh) < 0.02, d.days[1]);
check('jour en cours sans mesure : non mesuré', d.days.at(-1).measured === false, d.days.at(-1));
const txt = compteur.interpret(d, now).join('\n');
check('interprétation : énergie et part en pointe', /Énergie du mois : [\d\s  ]+ kWh, dont [\d\s  ]+ kWh en heures de pointe \(19 h à 23 h\), soit \d+ %/.test(txt), txt);
check('interprétation : puissance maximale face à la souscrite', /Puissance maximale.*22 kW.*110 % des 20 kW souscrits/.test(txt), txt);
check('interprétation : dépassements chiffrés', /dépassée sur \d+ tranches? de 10 min, répartie?s? sur 1 jour/.test(txt), txt);
check('interprétation : mois en cours, comparaison refusée avec la raison', /Comparaison avec le mois précédent impossible/.test(txt), txt);
check('interprétation : montant estimé', /Montant estimé : [\d\s  ]+ FCFA/.test(txt), txt);
check('interprétation : aucune adresse IP', !IP.test(txt));
const dc = compteur.collect(meters, 'cg', '2026-11', now);
const tc = compteur.interpret(dc, now).join('\n');
check('mois terminé : comparaison avec le précédent absent (aucune mesure d\'octobre)', /impossible/.test(tc), tc);
const pdf = compteur.buildPdf(d, site, now), pt = pdfText(pdf);
check('PDF compteur : en-tête du site, titre, repères', pt.includes('Hôtel de la Corniche') && pt.includes('Route de la Corniche, Dakar') && pt.includes('Compteur général · décembre 2026') && pt.includes('8 caméras') && pt.includes('2 terminaux'), pt.slice(0, 150));
check('PDF compteur : courbes, tableau et interprétation', ['Énergie par jour', 'Puissance maximale par jour', 'Détail par jour', 'Interprétation', 'Puissance souscrite'].every((x) => pt.includes(x)));
check('PDF compteur : pagination et fin de fichier', /Page 1 sur \d/.test(pt) && pdf.toString('latin1').trimEnd().endsWith('%%EOF'));
const xl = unzip(buildWorkbook(compteur.sheets(d, site, now)));
const names = xl['xl/workbook.xml'].toString();
check('classeur compteur : Synthèse, Bilan, Par jour', ['Synthèse', 'Bilan', 'Par jour'].every((n) => names.includes(`name="${n}"`)));
check('classeur compteur : deux graphiques liés à « Par jour »', Object.keys(xl).filter((n) => /charts\/chart\d+\.xml$/.test(n)).length === 2 && /Par jour'!\$E\$/.test(xl['xl/charts/chart2.xml'].toString()) && xl['xl/charts/chart2.xml'].toString().includes('<c:lineChart>'));
// détail par phase : trois lignes et une courbe en triphasé, une ligne en monophasé, rien sans historique par phase
check('sans détail par phase enregistré : ni section ni feuille', !/Mesures (par|de la) phase/.test(pt) && !names.includes('name="Par phase"'));
const parPhase = (phases) => {
  const m = new Meters({ config: { meters: [{ ...cfg, id: `p${phases}`, phases }] }, save() {}, dataDir: dir, client: () => ({ call() {} }) }), l = m.get(`p${phases}`);
  const ph = phases === 1 ? [[9, 230, 39.1]] : [[5, 231, 21.6], [3, 229, 13.1], [1, null, 4.3]];
  for (let t = new Date(2026, 11, 1).getTime(); t < now; t += 600000) l.windows.push({ ts: t, avgW: 9000, maxW: 9900, wh: 1500, peakWh: 0, span: 600000, ph });
  return compteur.collect(m, `p${phases}`, '2026-12', now);
};
const tri = parPhase(3), mono = parPhase(1), ptt = pdfText(compteur.buildPdf(tri, site, now)), ptmo = pdfText(compteur.buildPdf(mono, site, now));
const feuille = (x) => { const z = unzip(buildWorkbook(compteur.sheets(x, site, now))); return z['xl/workbook.xml'].toString(); };
check('triphasé : une ligne par phase, moyenne et maximum, tension absente laissée vide', tri.phases.rows.length === 3 && tri.phases.rows[0].name === 'L1' && Math.abs(tri.phases.rows[0].avgKw - 5) < 0.01 && tri.phases.rows[2].vMin === null, tri.phases.rows);
check('triphasé : PDF avec le tableau et la courbe des trois phases', ptt.includes('Mesures par phase') && ptt.includes('Puissance moyenne de chaque phase') && ['L1', 'L2', 'L3'].every((x) => ptt.split('\n').includes(x)));
check('triphasé : phase la plus chargée dans l\'interprétation', /Phase la plus chargée : L1/.test(compteur.interpret(tri, now).join('\n')));
check('monophasé : une seule phase, sans courbe ni comparaison entre phases', mono.phases.rows.length === 1 && ptmo.includes('Mesures de la phase') && !ptmo.includes('Puissance moyenne de chaque phase') && !/Phase la plus chargée|entre phases/.test(ptmo), mono.phases.rows);
check('classeur : feuille « Par phase » dans les deux cas', feuille(tri).includes('name="Par phase"') && feuille(mono).includes('name="Par phase"'));
const long = pdfText(compteur.buildPdf(tri, { ...site, name: 'Centre de formation professionnelle et technique de la région exemple' }, now));
check('pied de page : nom de site trop long coupé, nom du rapport gardé', /technique de la r[^\n]*\x85 · Compteur général décembre 2026/.test(long), long.split('\n').filter((x) => /Compteur général déc/.test(x)).slice(0, 1));
// sans abonnement ni mesure
const vide = new Meters({ config: { meters: [{ id: 'v', name: 'Vide' }] }, save() {}, dataDir: mkdtempSync(join(tmpdir(), 'yax-cg-')), client: () => ({ call() {} }) });
const dv = compteur.collect(vide, 'v', '2026-12', now);
check('compteur sans mesure : le rapport le dit', /Aucune mesure du compteur/.test(compteur.interpret(dv, now)[0]));
check('compteur sans mesure : PDF et classeur générés', compteur.buildPdf(dv, site, now).length > 1000 && buildWorkbook(compteur.sheets(dv, site, now)).length > 1000);

// ---------- Export des mesures ----------
const t0 = new Date(2026, 11, 1).getTime(), H = 3600000;
const rowsFor = (kw, n, offShare) => Array.from({ length: n }, (_, i) => ({ start: t0 + i * 24 * H, end: t0 + (i + 1) * 24 * H, energyWh: kw * 24 * (i === 5 ? 3 : 1), offWh: kw * 24 * offShare, avgPower: kw, maxPower: kw * (i === 5 ? 4 : 1.5), voltage: 230, current: 1, tempC: null, onMin: 600, buckets: 288, partial: false }));
const p = { ids: ['clim', 'lampe'], from: t0, to: t0 + 10 * 24 * H, step: 'day', stepLabel: 'jour', slot: { kind: 'all', label: 'toute la journée' }, unit: 'kWh' };
const per = [{ name: 'Climatiseur', type: 'Climatiseur', room: 'Salle 1', tariff: 100, rows: rowsFor(1500, 10, 0.2) }, { name: 'Lampe', type: 'Éclairage', room: 'Couloir', tariff: 100, rows: rowsFor(40, 10, 0.1) }];
const a = mesures.analyse(p, per, { bucketMin: 5, now: t0 + 11 * 24 * H });
const tm = mesures.interpret(p, a, 'FCFA').join('\n');
check('mesures : énergie totale, équipements et montant', /Énergie du 1er décembre 2026 au 10 décembre 2026 : [\d\s  ,]+ kWh \([\d\s  ]+ FCFA\) pour 2 équipements, pas de jour/.test(tm), tm);
check('mesures : équipement le plus consommateur', /Climatiseur est l'équipement le plus consommateur.*9\d %/.test(tm), tm);
check('mesures : hors horaires chiffré', /Hors horaires d'ouverture : [\d\s  ,]+ kWh, \d+,\d % de l'énergie\. Le plus concerné : Climatiseur/.test(tm), tm);
check('mesures : jour le plus fort (le 6) et puissance maximale', /le 6 décembre 2026/.test(tm) && /Puissance maximale relevée : 6[\s  ]?000 W sur Climatiseur/.test(tm), tm);
check('mesures : couverture suffisante', /au moins 80 %/.test(tm), tm);
const peu = mesures.interpret(p, mesures.analyse(p, [{ ...per[0], rows: per[0].rows.map((r) => ({ ...r, buckets: 100 })) }], { bucketMin: 5, now: t0 + 11 * 24 * H }), 'FCFA').join('\n');
check('mesures : tranches manquantes signalées', /Mesures incomplètes.*Climatiseur \d+ %/.test(peu), peu);
check('mesures : regroupement des barres au-delà de 62 points', mesures.groupSeries(Array.from({ length: 200 }, (_, i) => ({ start: i, end: i + 1, wh: 1, offWh: 0, maxW: i }))).length <= 62 && mesures.groupSeries(a.series).length === 10);
const pm = mesures.buildPdf({ p, per, site, cur: 'FCFA', bucketMin: 5, now: t0 + 11 * 24 * H });
const ptm = pdfText(pm);
check('PDF mesures : en-tête, période, plage', ptm.includes('Hôtel de la Corniche') && ptm.includes('Mesures électriques') && ptm.includes('toute la journée'), ptm.slice(0, 160));
check('PDF mesures : courbes, répartition, détail', ['Énergie par jour', 'Puissance maximale par créneau', 'Répartition par équipement', 'Détail par équipement'].every((x) => ptm.includes(x)));
check('PDF mesures : aucune adresse IP', !IP.test(ptm));
const ws = unzip(buildWorkbook([mesures.cover({ p, per, site, cur: 'FCFA', bucketMin: 5, now: t0 + 11 * 24 * H, dataSheet: { name: 'Comparatif', cat: 0, energy: 4, off: null } }),
  { name: 'Comparatif', columns: [{ header: 'Début', type: 'date' }, { header: 'Fin', type: 'date' }, { header: 'Climatiseur', type: 'n3' }, { header: 'Lampe', type: 'n3' }, { header: 'Total', type: 'n3' }], rows: a.series.map((s) => [s.start, s.end, 1, 2, 3]) }]));
check('classeur mesures : synthèse avec un graphique lié à « Comparatif »', /Comparatif'!\$E\$/.test(ws['xl/charts/chart1.xml'].toString()) && ws['xl/worksheets/sheet1.xml'].toString().includes('Hôtel de la Corniche'));
// pas de graphique si le tableau est trop gros : géré par l'appelant (dataSheet null)
check('synthèse sans graphique : classeur valide', unzip(buildWorkbook([mesures.cover({ p, per, site, cur: 'FCFA', bucketMin: 5, now: t0 + 11 * 24 * H, dataSheet: null })]))['xl/worksheets/sheet1.xml'] !== undefined);
if (process.env.YAX_PDF_SORTIE) { const fs = await import('node:fs'); fs.writeFileSync(`${process.env.YAX_PDF_SORTIE}-compteur.pdf`, pdf); fs.writeFileSync(`${process.env.YAX_PDF_SORTIE}-mesures.pdf`, pm); }
console.log(`\n${ok} sur ${ok + ko}`);
process.exit(ko ? 1 : 0);
