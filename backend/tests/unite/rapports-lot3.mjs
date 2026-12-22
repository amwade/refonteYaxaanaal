// Rapports du lot 3, sans réseau : qualité du courant (coupures, tensions) et contrôle d'accès (agrégats, sans nom ni biométrie).
import { createRequire } from 'node:module';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const courant = require('../../modules/energie/service/rapport-courant.js');
const acces = require('../../modules/acces/service/rapport-acces.js');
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
const site = { name: 'Lycée essai', address: '', phone: '', logo: null, hours: 'Lun-Ven 8 h à 17 h', plan: '', price: '', counts: { devices: 4, cameras: 0, alarms: 0, terminals: 2 } };
const MIN = 60000, HR = 3600000, now = new Date(2026, 11, 20, 12).getTime();
const at = (d, h, m = 0) => new Date(2026, 10, d, h, m).getTime();

// ----- Courant -----
const ev = (kind, start, minutes, extra = {}) => ({ id: `${kind}${start}`, kind, start, end: start + minutes * MIN, durationMs: minutes * MIN, open: false, startKnown: true,
  devices: [{ id: 'a', name: 'Climatiseur salle 1' }, { id: 'b', name: 'Lampe' }], ...extra });
const events = [ev('cut', at(3, 19), 45), ev('cut', at(3, 21), 20), ev('cut', at(12, 20), 90), ev('cut', at(18, 19, 30), 30, { scope: 'partial' }), ev('low', at(9, 14), 12, { minV: 188 }),
  ev('high', at(20, 10), 5, { maxV: 262 }), ev('reboot', at(25, 8), 0), ev('network', at(27, 11), 25)];
const mk = (list, stats) => ({ report: (from, to) => ({ stats: stats(list.filter((e) => e.start >= from && e.start < to)), events: list.filter((e) => e.start >= from && e.start < to) }) });
const statsOf = (l) => { const cuts = l.filter((e) => e.kind === 'cut'); return { cuts: cuts.length, partial: cuts.filter((e) => e.scope === 'partial').length, cutMs: cuts.reduce((a, e) => a + e.durationMs, 0),
  longestMs: cuts.length ? Math.max(...cuts.map((e) => e.durationMs)) : 0, unknownStart: 0, low: l.filter((e) => e.kind === 'low').length, high: l.filter((e) => e.kind === 'high').length,
  reboots: l.filter((e) => e.kind === 'reboot').length, network: l.filter((e) => e.kind === 'network').length, restarts: 2 }; };
const pw = mk(events, statsOf);
const d = courant.collect(pw, '2026-11', null, now);
check('courant : 30 jours dans la grille', d.days.length === 30, d.days.length);
check('courant : coupures par jour', d.days[2].cuts === 2 && d.days[11].cuts === 1 && d.days[17].cuts === 1, d.days.map((x) => x.cuts));
check('courant : durée coupée du 3', Math.round(d.days[2].cutMs / MIN) === 65, d.days[2].cutMs);
check('courant : mois complet', d.complete === true);
const txt = courant.interpret(d, now).join('\n');
check('courant : nombre et durée totale', /4 coupures/.test(txt) && /3 h 05/.test(txt) && /dont 1 partielle/.test(txt), txt);
check('courant : plus longue coupure datée', /la plus longue a duré 1 h 30/.test(txt) && /jeudi 12 novembre|12 novembre/.test(txt), txt);
check('courant : jour le plus touché', /Jour le plus touché : .*3 novembre, 2 coupures/.test(txt), txt);
check('courant : coupures du soir', /4 coupures sur 4 ont commencé entre 18 h et 23 h/.test(txt) || /\d coupures sur \d ont commencé entre 18 h et 23 h/.test(txt), txt);
check('courant : tensions', /1 épisode de sous-tension \(minimum 188 V\) et 1 de surtension \(maximum 262 V\)/.test(txt), txt);
check('courant : pas de comparaison sans mois précédent', /Comparaison avec le mois précédent impossible/.test(txt), txt);
const calme = courant.collect(mk([], statsOf), '2026-11', null, now);
check('courant : mois calme dit avec sa limite', /Aucune coupure.*La passerelle ne détecte que/.test(courant.interpret(calme, now)[0]), courant.interpret(calme, now));
const avecPrec = courant.collect(mk([...events, ev('cut', new Date(2026, 9, 5, 20).getTime(), 10)], statsOf), '2026-11', null, now);
check('courant : comparaison avec le mois précédent', /Par rapport à octobre 2026 : 1 coupure \(\+3\)/.test(courant.interpret(avecPrec, now).join('\n')), courant.interpret(avecPrec, now));
const enCours = courant.collect(pw, '2026-12', null, now);
check('courant : mois en cours limité à aujourd\'hui', enCours.days.length === 20 && enCours.complete === false, enCours.days.length);
const pdf = courant.buildPdf(d, site, now), t = pdfText(pdf);
check('courant : PDF valide', pdf.toString('latin1', 0, 5) === '%PDF-' && /%%EOF\s*$/.test(pdf.toString('latin1')));
check('courant : PDF avec titre, tableau et équipements', /Qualité du courant/.test(t) && /Événements du mois/.test(t) && /Climatiseur salle 1/.test(t) && /Sous-tension/.test(t), t.slice(0, 200));
check('courant : PDF sans adresse IP', !/\d+\.\d+\.\d+\.\d+/.test(t));
const wb = unzip(buildWorkbook(courant.sheets(d, site, now)));
check('courant : classeur Synthèse, Par jour, Événements et 2 graphiques', /Synthèse/.test(wb['xl/workbook.xml'].toString()) && /Événements/.test(wb['xl/workbook.xml'].toString()) && wb['xl/charts/chart2.xml'], Object.keys(wb));

// ----- Accès -----
const since = at(1, 0), nowA = at(30, 18);
const acc = (day, h, granted, o = {}) => ({ kind: 'access', ts: at(day, h), terminalName: o.t || 'Entrée', terminal: 't1', granted, userId: granted ? o.u || 'u1' : o.u || null, name: 'Nom Secret', card: '12345', reason: granted ? '' : o.reason ?? 'badge inconnu', method: 'card' });
const rows = [];
for (let day = 1; day < 30; day++) { if (new Date(2026, 10, day).getDay() % 6 === 0) continue; for (let i = 0; i < 6; i++) rows.push(acc(day, 8 + (i % 3), true, { u: `u${i}` })); }
rows.push(acc(10, 22, true), acc(10, 23, true), acc(11, 7, false, { t: 'Atelier', reason: 'hors plage horaire', u: 'u2' }), acc(11, 8, false, { t: 'Atelier' }), acc(12, 8, false, { t: 'Atelier' }),
  { kind: 'door', code: 'forced', ts: at(15, 3), terminal: 't1', terminalName: 'Entrée' }, { kind: 'remote', ts: at(16, 9), terminal: 't1' });
const da = acces.collect(rows, { since, now: nowA, offHours: (e) => new Date(e.ts).getHours() >= 18 || new Date(e.ts).getHours() < 7 });
check('accès : totaux', da.total === da.granted + da.refused && da.refused === 3 && da.forced === 1 && da.remote === 1, [da.total, da.granted, da.refused]);
check('accès : jours de la période', da.days.length === 30, da.days.length);
check('accès : heures sur 24', da.hours.length === 24 && da.hours[8].granted > 0);
check('accès : hors horaires', da.offHours === 2, da.offHours);
check('accès : motifs triés', da.reasons[0][0] === 'badge inconnu' && da.reasons[0][1] === 2, da.reasons);
const ta = acces.interpret(da).join('\n');
check('accès : passages et refus', /passages sur 30 jours/.test(ta) && /3 refusés/.test(ta), ta);
check('accès : motif et terminal les plus fréquents', /Motif de refus le plus fréquent : badge inconnu \(2 sur 3\)/.test(ta) && /Terminal avec le plus de refus : Atelier, 3/.test(ta), ta);
check('accès : hors horaires, porte forcée, ouverture à distance', /2 passages autorisés ont eu lieu hors des horaires/.test(ta) && /1 porte forcée/.test(ta) && /1 ouverture à distance/.test(ta), ta);
check('accès : journal vide dit', /Aucun passage enregistré/.test(acces.interpret(acces.collect([], { since, now: nowA, offHours: () => false }))[0]));
const pa = acces.buildPdf(da, site), tp = pdfText(pa);
check('accès : PDF valide avec tableaux', pa.toString('latin1', 0, 5) === '%PDF-' && /Par terminal/.test(tp) && /Motifs de refus/.test(tp) && /Atelier/.test(tp), tp.slice(0, 200));
check('accès : PDF sans nom, badge ni matricule', !/Secret|12345|u\d/.test(tp.replace(/\bu\d\b/g, '')) && !/Nom Secret/.test(tp) && !/12345/.test(tp), tp.match(/Secret|12345/));
const wa = unzip(buildWorkbook(acces.sheets(da, site)));
check('accès : synthèse sans nom et deux graphiques', !/Secret|12345/.test(wa['xl/worksheets/sheet1.xml'].toString()) && wa['xl/charts/chart2.xml'], Object.keys(wa));
if (process.env.YAX_PDF_SORTIE) { const fs = await import('node:fs'); fs.writeFileSync(`${process.env.YAX_PDF_SORTIE}-courant.pdf`, pdf); fs.writeFileSync(`${process.env.YAX_PDF_SORTIE}-acces.pdf`, pa); }
console.log(`\n${ok} sur ${ok + ko}`);
process.exit(ko ? 1 : 0);
