// Pointage : arrivée et départ d'après les passages, retards, absences, jours fériés, horaires par service, corrections.
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { Attendance } = require('../../modules/acces/service/pointage.js');
const { Calendar, checkWeek } = require('../../modules/energie/service/calendrier.js');
let ok = 0, ko = 0;
const check = (nom, cond, detail = '') => { if (cond) { ok++; console.log(`OK  ${nom}`); } else { ko++; console.log(`ÉCHEC ${nom} ${JSON.stringify(detail)?.slice(0, 300)}`); } };
const dossier = mkdtempSync(join(tmpdir(), 'yax-pointage-'));
mkdirSync(join(dossier, 'acces'));

const bureau = [['08:00', '12:00'], ['14:00', '17:00']];
const config = { calendar: { week: [[], bureau, bureau, bureau, bureau, bureau, []], holidays: [{ date: '2026-12-09', name: 'Férié d\'essai' }], periods: [] } };
const cal = new Calendar(config);
const debut = new Date(2026, 11, 1).getTime();
const users = [
  { id: '1', name: 'Awa', department: 'Administration', status: 'active', createdAt: debut },
  { id: '2', name: 'Bara', department: 'Gardiennage', status: 'active', createdAt: debut },
  { id: '3', name: 'Coumba', department: '', status: 'suspended', createdAt: debut }
];
const make = () => new Attendance({ config, save: () => {}, dataDir: dossier, calendar: () => cal, siteOf: () => 'principal', users: () => users, checkWeek });
const at = make();
const t = (day, h, m = 0) => new Date(2026, 11, day, h, m).getTime();
const passe = (id, day, h, m, extra = {}) => at.record({ kind: 'access', granted: true, userId: id, terminal: 'porte', ts: t(day, h, m), ...extra });
const maintenant = t(14, 10, 0); // lundi 14 décembre, 10 h
const ligne = (day, id) => at.day(`2026-12-${String(day).padStart(2, '0')}`, maintenant).rows.find((r) => r.id === id);

passe('1', 7, 17, 5); passe('1', 7, 7, 55); passe('1', 7, 12, 3); // ordre quelconque
let l = ligne(7, '1');
check('arrivée = premier passage, départ = dernier', l.arrival === '07:55' && l.departure === '17:05' && l.state === 'present' && l.minutes === 550, l);
passe('1', 8, 8, 10);
check('dans la tolérance de 10 min : pas en retard', ligne(8, '1').state === 'present' && ligne(8, '1').late === 0);
check('un seul passage un jour fini : départ non pointé', ligne(8, '1').missingOut === true && ligne(8, '1').departure === '', ligne(8, '1'));
passe('1', 10, 8, 25); passe('1', 10, 15, 0);
l = ligne(10, '1');
check('retard compté depuis l\'ouverture, départ anticipé mesuré', l.state === 'late' && l.late === 25 && l.early === 120, l);
check('jour sans passage : absent', ligne(11, '1').state === 'absent');
check('jour férié : repos, pas d\'absence', ligne(9, '1').state === 'rest' && at.day('2026-12-09', maintenant).holiday === 'Férié d\'essai');
check('dimanche : repos', ligne(13, '1').state === 'rest');
passe('1', 12, 9, 0);
check('passage un jour fermé : hors jour de travail, sans retard', ligne(12, '1').state === 'extra' && ligne(12, '1').late === 0);
passe('1', 14, 8, 0); passe('1', 14, 9, 30);
check('aujourd\'hui avant la fermeture : pas encore de départ', ligne(14, '1').departure === '' && !ligne(14, '1').missingOut && ligne(14, '1').state === 'present', ligne(14, '1'));
check('aujourd\'hui sans passage après l\'ouverture : absent', ligne(14, '2').state === 'absent');
check('avant l\'heure : attendu', at.day('2026-12-14', t(14, 7, 0)).rows.find((r) => r.id === '2').state === 'expected');
check('passage refusé ou porte : ignoré', (passe('2', 7, 8, 0, { granted: false }), passe('2', 7, 8, 0, { kind: 'door' }), ligne(7, '2').state === 'absent'));
check('personne suspendue sans passage : absente de la liste', !ligne(7, '3'));

// Horaires propres à un service
at.setSettings({ service: 'gardiennage', week: [[], [['06:00', '14:00']], [['06:00', '14:00']], [['06:00', '14:00']], [['06:00', '14:00']], [['06:00', '14:00']], [['06:00', '14:00']]] });
passe('2', 12, 6, 30); passe('2', 12, 14, 0);
l = ligne(12, '2');
check('horaires du service : samedi travaillé, retard sur 06:00', l.state === 'late' && l.late === 30 && l.expected === '06:00–14:00', l);
check('horaires du service : férié chômé', ligne(9, '2').state === 'rest');
at.setSettings({ tolerance: 45 });
check('tolérance réglable', ligne(12, '2').late === 0 && ligne(10, '1').late === 0);
at.setSettings({ tolerance: 10 });
for (const [nom, body] of [['tolérance hors bornes', { tolerance: 500 }], ['plage de nuit refusée', { service: 'x', week: Array(7).fill([['22:00', '06:00']]) }]]) {
  let refus = false;
  try { at.setSettings(body); } catch (e) { refus = e.status === 400; }
  check(nom, refus);
}

// Corrections
const awa = users[0];
at.fix(awa, { date: '2026-12-11', reason: 'mission', note: 'Thiès' }, 'Essai', maintenant);
check('absence justifiée', ligne(11, '1').state === 'excused' && ligne(11, '1').reasonLabel === 'Mission');
at.fix(awa, { date: '2026-12-08', departure: '17:00', reason: 'oubli' }, 'Essai', maintenant);
check('départ oublié ajouté', ligne(8, '1').departure === '17:00' && !ligne(8, '1').missingOut && ligne(8, '1').corrected);
for (const [nom, body] of [['date future refusée', { date: '2026-12-20', reason: 'conge' }], ['motif obligatoire', { date: '2026-12-07', departure: '18:00' }],
  ['départ avant l\'arrivée refusé', { date: '2026-12-07', departure: '05:00', reason: 'autre' }]]) {
  let refus = false;
  try { at.fix(awa, body, 'Essai', maintenant); } catch (e) { refus = e.status === 400; }
  check(nom, refus);
}
const mois = at.month('2026-12', maintenant), a = mois.people.find((p) => p.id === '1');
// jours de travail d'Awa du 1er au 14 : 1-4, 7, 8, 10, 11, 14 = 9 ; absences : 1 à 4
check('mois : jours, absences, justifiées, retards', a.workDays === 9 && a.absent === 4 && a.excused === 1 && a.late === 1 && a.lateMinutes === 25 && a.early === 1, a);
check('classeur du mois', at.workbook('2026-12', maintenant).subarray(0, 2).toString() === 'PK');
at.flush();
check('gardé et relu', make().day('2026-12-07', maintenant).rows.find((r) => r.id === '1').arrival === '07:55');
at.forget('1');
check('personne supprimée : ses passages et corrections effacés', ligne(7, '1').arrival === '' && !ligne(11, '1').corrected);
at.flush();
rmSync(dossier, { recursive: true, force: true });
console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
